from decimal import Decimal
import logging
import uuid

from django.conf import settings
from django.core.cache import cache
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
import razorpay.errors
from rest_framework.exceptions import NotFound, PermissionDenied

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

from .availability_service import lock_venue_unit
from .booking_hold_service import BookingHoldService, HoldDTO
from .booking_service import BookingService
from .pricing import calculate_booking_pricing

logger = logging.getLogger(__name__)

PAYMENT_CONTEXT_TTL_SECONDS = 86400


class PaymentService:

    @staticmethod
    def _save_payment_context(payment_id, booking_hold):
        cache.set(
            f"payment_ctx_{payment_id}",
            {
                "id": str(booking_hold.id),
                "customer_id": str(booking_hold._customer_id),
                "venue_unit_id": str(booking_hold._venue_unit_id),
                "start_datetime": booking_hold.start_datetime.timestamp(),
                "end_datetime": booking_hold.end_datetime.timestamp(),
                "expires_at": booking_hold.expires_at.timestamp(),
            },
            timeout=PAYMENT_CONTEXT_TTL_SECONDS,
        )

    @classmethod
    @transaction.atomic
    def create_order(cls, *, booking_hold):
        if booking_hold is None:
            raise BookingHoldExists(detail="Booking hold not found.")

        if BookingHoldService.is_expired(booking_hold):
            raise BookingHoldExists(detail="Booking hold expired.")

        venue_unit = lock_venue_unit(booking_hold._venue_unit_id)
        pricing_data = calculate_booking_pricing(
            venue_unit,
            booking_hold.start_datetime,
            booking_hold.end_datetime,
        )
        payable_amount = pricing_data["advance_amount"]
        razorpay_amount = int(payable_amount * 100)
        if razorpay_amount < 100:
            raise BookingPolicyViolation(detail="Payable advance amount must be at least ₹1.00.")

        hold_uuid = uuid.UUID(str(booking_hold.id))
        receipt = str(booking_hold.id)

        if Payment.objects.filter(
            booking_hold_id=hold_uuid,
            status__in=["SUCCESS", "REFUNDED"],
        ).exists():
            raise PaymentAlreadyProcessed()

        existing_created = (
            Payment.objects.select_for_update()
            .filter(
                booking_hold_id=hold_uuid,
                customer_id=booking_hold._customer_id,
                status="CREATED",
            )
            .order_by("-created_at")
            .first()
        )
        if existing_created is not None:
            if existing_created.amount == payable_amount:
                cls._save_payment_context(existing_created.id, booking_hold)
                return {
                    "payment_id": existing_created.id,
                    "razorpay_order_id": existing_created.razorpay_order_id,
                    "amount": razorpay_amount,
                    "currency": existing_created.currency,
                    "key": settings.RAZORPAY_KEY_ID,
                    "receipt": receipt,
                }
            existing_created.status = "FAILED"
            existing_created.save(update_fields=["status", "updated_at"])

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
        except Exception:
            logger.exception("Failed to create Razorpay order for hold %s", booking_hold.id)
            raise RazorpayOrderCreationFailed(detail="Failed to create Razorpay order.")

        payment = Payment.objects.create(
            booking=None,
            customer=booking_hold.customer,
            booking_hold_id=hold_uuid,
            razorpay_order_id=order["id"],
            amount=payable_amount,
            currency="INR",
            status="CREATED",
        )
        cls._save_payment_context(payment.id, booking_hold)

        return {
            "payment_id": payment.id,
            "razorpay_order_id": order["id"],
            "amount": razorpay_amount,
            "currency": "INR",
            "key": settings.RAZORPAY_KEY_ID,
            "receipt": receipt,
        }

    @classmethod
    def verify_and_confirm(
        cls,
        *,
        user,
        payment_id,
        booking_hold,
        booking_hold_id=None,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
    ):
        hold_id_str = str(booking_hold.id) if booking_hold is not None else (
            str(booking_hold_id) if booking_hold_id is not None else None
        )
        allow_expired_hold = False

        if booking_hold is not None and str(booking_hold._customer_id) != str(user.id):
            raise PermissionDenied(detail="You do not have permission to use this hold.")

        # Step 1: Verify and persist Payment status independently so a subsequent
        # booking-creation conflict never rolls back a verified Razorpay capture.
        signature_failed = False
        with transaction.atomic():
            payment = (
                Payment.objects.select_for_update()
                .filter(id=payment_id)
                .first()
            )
            if payment is None:
                raise PaymentNotFound()

            if not payment.customer_id or str(payment.customer_id) != str(user.id):
                raise PermissionDenied(detail="You do not have permission to verify this payment.")

            if not payment.booking_hold_id or not hold_id_str or str(payment.booking_hold_id) != hold_id_str:
                raise PaymentVerificationFailed(detail="Payment does not match this booking hold.")

            if payment.razorpay_order_id != razorpay_order_id:
                raise PaymentVerificationFailed(detail="Razorpay order ID mismatch.")

            if payment.booking_id is not None:
                if str(payment.booking.customer_id) != str(user.id):
                    raise PermissionDenied(detail="Payment is already linked to another booking.")
                return payment.booking

            if booking_hold is None:
                ctx_data = cache.get(f"payment_ctx_{payment_id}")
                if not ctx_data:
                    raise NotFound(detail="Booking hold not found or has expired.")
                booking_hold = HoldDTO(ctx_data)
                if str(booking_hold._customer_id) != str(user.id):
                    raise PermissionDenied(detail="You do not have permission to use this hold.")
                allow_expired_hold = True

            if payment.status == "FAILED":
                raise PaymentVerificationFailed(detail="Payment previously failed verification.")

            if payment.status == "REFUNDED":
                raise PaymentAlreadyRefunded()

            if payment.status == "CREATED":
                try:
                    client = RazorpayClient.get_client()
                    params = {
                        "razorpay_order_id": payment.razorpay_order_id,
                        "razorpay_payment_id": razorpay_payment_id,
                        "razorpay_signature": razorpay_signature,
                    }
                    client.utility.verify_payment_signature(params)
                except razorpay.errors.SignatureVerificationError:
                    payment.status = "FAILED"
                    payment.save(update_fields=["status", "updated_at"])
                    signature_failed = True
                except Exception:
                    logger.exception(
                        "Unexpected error during Razorpay signature verification for payment %s",
                        payment_id,
                    )
                    raise PaymentVerificationFailed(
                        detail="Unable to verify payment signature right now."
                    )

                if not signature_failed:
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

        if signature_failed:
            raise PaymentVerificationFailed()

        # Step 2: Confirm booking and link payment in its own atomic block.
        with transaction.atomic():
            payment = (
                Payment.objects.select_for_update()
                .get(id=payment_id)
            )
            if payment.booking_id is not None:
                return payment.booking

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
                allow_expired_hold=allow_expired_hold,
            )

            payment.booking = booking
            payment.save(update_fields=["booking", "updated_at"])
            cache.delete(f"payment_ctx_{payment_id}")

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
                Refund.objects.filter(payment=payment, status__in=["PENDING", "SUCCESS"]).aggregate(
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
            # Reserve refund quota before releasing the DB row lock so concurrent calls cannot over-refund.
            refund_obj = Refund.objects.create(
                payment=payment,
                refund_amount=refund_amount_dec,
                reason=reason,
                status="PENDING",
            )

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
        except Exception:
            logger.exception("Razorpay refund failed for payment %s", payment_id)
            with transaction.atomic():
                Refund.objects.filter(pk=refund_obj.pk, status="PENDING").update(status="FAILED")
            raise RefundNotAllowed(detail="Razorpay refund failed.")

        with transaction.atomic():
            payment = Payment.objects.select_for_update().get(id=payment_id)
            refund_obj = Refund.objects.select_for_update().get(pk=refund_obj.pk)
            refund_obj.razorpay_refund_id = rzp_refund["id"]
            refund_obj.status = "SUCCESS"
            refund_obj.save(update_fields=["razorpay_refund_id", "status", "updated_at"])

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
