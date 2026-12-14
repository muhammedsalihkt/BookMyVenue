from decimal import Decimal
import uuid

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from apps.bookings.exceptions import (
    BookingHoldExists,
    BookingPolicyViolation,
    InvalidRefundAmount,
    PaymentAlreadyProcessed,
    PaymentAlreadyRefunded,
    PaymentNotFound,
    PaymentVerificationFailed,
    RazorpayOrderCreationFailed,
    RefundNotAllowed,
)
from apps.bookings.gateways import RazorpayClient
from apps.bookings.models import BookingStatusHistory, Payment, Refund

from .booking_hold_service import BookingHoldService
from .booking_service import BookingService
from .pricing import calculate_booking_pricing


class PaymentService:

    @classmethod
    @transaction.atomic
    def create_order(cls, *, booking_hold):
        if booking_hold is None:
            raise BookingHoldExists(detail="Booking hold not found.")

        if BookingHoldService.is_expired(booking_hold):
            raise BookingHoldExists(detail="Booking hold expired.")

        venue_unit = booking_hold.venue_unit
        pricing_data = calculate_booking_pricing(
            venue_unit,
            booking_hold.start_datetime,
            booking_hold.end_datetime,
        )
        payable_amount = pricing_data["advance_amount"]
        razorpay_amount = int(payable_amount * 100)
        if razorpay_amount < 100:
            raise BookingPolicyViolation(detail="Payable advance amount must be at least ₹1.00.")

        receipt = str(booking_hold.id)
        try:
            client = RazorpayClient.get_client()
            order = client.order.create(
                {
                    "amount": razorpay_amount,
                    "currency": "INR",
                    "receipt": receipt,
                    "payment_capture": 1,
                }
            )
        except Exception as exc:
            raise RazorpayOrderCreationFailed(detail=f"Failed to create Razorpay order: {exc}")

        payment = Payment.objects.create(
            booking=None,
            customer=booking_hold.customer,
            booking_hold_id=uuid.UUID(str(booking_hold.id)),
            razorpay_order_id=order["id"],
            amount=payable_amount,
            currency="INR",
            status="CREATED",
        )

        from django.conf import settings

        return {
            "payment_id": payment.id,
            "razorpay_order_id": order["id"],
            "amount": razorpay_amount,
            "currency": "INR",
            "key": settings.RAZORPAY_KEY_ID,
            "receipt": receipt,
        }

    @classmethod
    @transaction.atomic
    def verify_and_confirm(
        cls,
        *,
        user,
        payment_id,
        booking_hold,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
    ):
        if booking_hold is None:
            raise BookingHoldExists(detail="Booking hold not found.")

        if str(booking_hold._customer_id) != str(user.id):
            raise PermissionDenied(detail="You do not have permission to use this hold.")

        payment = (
            Payment.objects.select_for_update()
            .filter(id=payment_id)
            .first()
        )
        if payment is None:
            raise PaymentNotFound()

        # Verify payment belongs to the authenticated customer and matching hold/order
        if payment.customer_id and str(payment.customer_id) != str(user.id):
            raise PermissionDenied(detail="You do not have permission to verify this payment.")

        if payment.booking_hold_id and str(payment.booking_hold_id) != str(booking_hold.id):
            raise PaymentVerificationFailed(detail="Payment does not match this booking hold.")

        if payment.razorpay_order_id != razorpay_order_id:
            raise PaymentVerificationFailed(detail="Razorpay order ID mismatch.")

        # Idempotent return only for the verified owner's existing booking
        if payment.booking_id is not None:
            if str(payment.booking.customer_id) != str(user.id):
                raise PermissionDenied(detail="Payment is already linked to another booking.")
            return payment.booking

        if payment.status == "FAILED":
            raise PaymentVerificationFailed(detail="Payment previously failed verification.")

        if payment.status == "REFUNDED":
            raise PaymentAlreadyRefunded()

        if payment.status == "CREATED":
            client = RazorpayClient.get_client()
            params = {
                "razorpay_order_id": payment.razorpay_order_id,
                "razorpay_payment_id": razorpay_payment_id,
                "razorpay_signature": razorpay_signature,
            }
            try:
                client.utility.verify_payment_signature(params)
            except Exception:
                payment.status = "FAILED"
                payment.save(update_fields=["status", "updated_at"])
                raise PaymentVerificationFailed()

            payment.razorpay_payment_id = razorpay_payment_id
            payment.razorpay_signature = razorpay_signature
            payment.status = "SUCCESS"
            payment.paid_at = timezone.now()
            payment.save(
                update_fields=[
                    "razorpay_payment_id",
                    "razorpay_signature",
                    "status",
                    "paid_at",
                    "updated_at",
                ]
            )

        # Ensure paid amount matches current booking advance calculation
        expected = calculate_booking_pricing(
            booking_hold.venue_unit,
            booking_hold.start_datetime,
            booking_hold.end_datetime,
        )
        if payment.amount != expected["advance_amount"]:
            raise PaymentVerificationFailed(
                detail="Payment amount does not match the booking advance amount."
            )

        customer = booking_hold.customer
        booking = BookingService.create_booking(
            customer=customer,
            venue=booking_hold.venue_unit.venue,
            booking_hold=booking_hold,
            customer_name=customer.full_name or customer.email,
            customer_email=customer.email,
            customer_phone=customer.phone_number or "",
        )

        payment.booking = booking
        payment.save(update_fields=["booking", "updated_at"])

        return booking

    @classmethod
    def create_refund(
        cls,
        *,
        payment_id,
        refund_amount,
        reason,
        changed_by=None,
    ):
        with transaction.atomic():
            payment = (
                Payment.objects.select_for_update()
                .filter(id=payment_id)
                .first()
            )
            if payment is None:
                raise PaymentNotFound()

            if payment.booking_id is None:
                raise RefundNotAllowed(detail="Cannot refund a payment without a linked booking.")

            if payment.status != "SUCCESS":
                raise RefundNotAllowed(detail="Only successful payments can be refunded.")

            already_refunded = (
                Refund.objects.filter(payment=payment, status="SUCCESS").aggregate(
                    total=Sum("refund_amount")
                )["total"]
                or Decimal("0.00")
            )
            remaining_refundable = payment.amount - already_refunded
            if remaining_refundable <= Decimal("0.00"):
                raise PaymentAlreadyRefunded()

            refund_amount_dec = Decimal(str(refund_amount))
            if refund_amount_dec <= Decimal("0.00") or refund_amount_dec > remaining_refundable:
                raise InvalidRefundAmount()

            paise = int(refund_amount_dec * 100)
            if paise < 100:
                raise InvalidRefundAmount()

            razorpay_payment_id = payment.razorpay_payment_id

        # Execute external gateway call outside DB row lock
        try:
            client = RazorpayClient.get_client()
            rzp_refund = client.payment.refund(
                razorpay_payment_id,
                {
                    "amount": paise,
                    "speed": "normal",
                    "notes": {"reason": reason},
                },
            )
        except Exception as exc:
            raise RefundNotAllowed(detail=f"Razorpay refund failed: {exc}")

        with transaction.atomic():
            payment = Payment.objects.select_for_update().get(id=payment_id)
            refund_obj = Refund.objects.create(
                payment=payment,
                refund_amount=refund_amount_dec,
                reason=reason,
                razorpay_refund_id=rzp_refund["id"],
                status="SUCCESS",
            )

            new_total_refunded = (
                Refund.objects.filter(payment=payment, status="SUCCESS").aggregate(
                    total=Sum("refund_amount")
                )["total"]
                or Decimal("0.00")
            )
            if new_total_refunded >= payment.amount:
                payment.status = "REFUNDED"
                payment.save(update_fields=["status", "updated_at"])

                booking = payment.booking
                old_status = booking.status
                booking.status = "REFUNDED"
                booking.save(update_fields=["status", "updated_at"])

                BookingStatusHistory.objects.create(
                    booking=booking,
                    old_status=old_status,
                    new_status="REFUNDED",
                    changed_by=changed_by,
                    remarks=reason,
                )

        return refund_obj
