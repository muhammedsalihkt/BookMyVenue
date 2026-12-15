import random
import string

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from apps.bookings.exceptions import BookingHoldExists, BookingPolicyViolation
from apps.bookings.models import Booking, BookingStatusHistory, BookingUnit

from .availability_service import AvailabilityService, lock_venue_unit, to_venue_local
from .booking_hold_service import BookingHoldService
from .pricing import calculate_booking_pricing


ALLOWED_STATUS_TRANSITIONS = {
    "PENDING_PAYMENT": {"CONFIRMED", "CANCELLED", "FAILED"},
    "CONFIRMED": {"COMPLETED", "CANCELLED"},
    "COMPLETED": set(),
    "CANCELLED": set(),
    "REFUNDED": set(),
    "FAILED": set(),
}


class BookingService:

    @staticmethod
    def generate_booking_number():
        while True:
            booking_number = (
                "BMV"
                + timezone.now().strftime("%Y%m%d")
                + "".join(random.choices(string.digits, k=6))
            )
            if not Booking.objects.filter(booking_number=booking_number).exists():
                return booking_number

    @classmethod
    @transaction.atomic
    def create_booking(
        cls,
        *,
        customer,
        venue,
        booking_hold,
        customer_name,
        customer_email,
        customer_phone,
        special_request="",
        allow_expired_hold=False,
    ):
        if booking_hold is None:
            raise BookingHoldExists(detail="Booking hold not found.")

        if not allow_expired_hold and BookingHoldService.is_expired(booking_hold):
            raise BookingHoldExists(detail="Booking hold expired.")

        venue_unit = lock_venue_unit(booking_hold._venue_unit_id)

        AvailabilityService.check_availability(
            venue_unit=venue_unit,
            start_datetime=booking_hold.start_datetime,
            end_datetime=booking_hold.end_datetime,
            exclude_hold_id=booking_hold.id,
            exclude_customer_id=customer.id,
        )

        pricing_data = calculate_booking_pricing(
            venue_unit,
            booking_hold.start_datetime,
            booking_hold.end_datetime,
        )
        local_start = to_venue_local(booking_hold.start_datetime, venue)

        booking = Booking.objects.create(
            booking_number=cls.generate_booking_number(),
            customer=customer,
            venue=venue,
            booking_type=venue_unit.booking_policy.booking_mode,
            booking_date=local_start.date(),
            total_amount=pricing_data["total_amount"],
            advance_amount=pricing_data["advance_amount"],
            remaining_amount=pricing_data["remaining_amount"],
            customer_name=customer_name or customer.email,
            customer_email=customer_email,
            customer_phone=customer_phone or "",
            special_request=special_request,
            status="CONFIRMED",
        )

        BookingUnit.objects.create(
            booking=booking,
            venue_unit=venue_unit,
            start_datetime=booking_hold.start_datetime,
            end_datetime=booking_hold.end_datetime,
            duration_minutes=pricing_data["duration_minutes"],
            unit_price=pricing_data["base_price"],
            subtotal=pricing_data["base_price"],
        )

        BookingStatusHistory.objects.create(
            booking=booking,
            old_status="PENDING_PAYMENT",
            new_status="CONFIRMED",
            changed_by=customer,
            remarks="Booking confirmed.",
        )

        BookingHoldService.release_hold(booking_hold)
        BookingHoldService.release_customer_overlapping_holds(
            venue_unit.id,
            customer.id,
            booking_hold.start_datetime,
            booking_hold.end_datetime,
        )

        return booking

    @staticmethod
    @transaction.atomic
    def update_status(booking, new_status, changed_by, remarks=""):
        booking = Booking.objects.select_for_update().get(pk=booking.pk)
        old_status = booking.status

        if new_status == old_status:
            return booking

        allowed = ALLOWED_STATUS_TRANSITIONS.get(old_status, set())
        if new_status not in allowed:
            raise ValidationError(
                {"status": f"Cannot transition booking from {old_status} to {new_status}."}
            )

        booking.status = new_status
        update_fields = ["status", "updated_at"]
        if new_status == "CANCELLED":
            booking.cancelled_at = timezone.now()
            booking.cancellation_reason = remarks or booking.cancellation_reason
            update_fields.extend(["cancelled_at", "cancellation_reason"])

        booking.save(update_fields=update_fields)

        BookingStatusHistory.objects.create(
            booking=booking,
            old_status=old_status,
            new_status=new_status,
            changed_by=changed_by,
            remarks=remarks,
        )

        return booking

    @classmethod
    def complete_booking(cls, booking, user):
        return cls.update_status(
            booking=booking,
            new_status="COMPLETED",
            changed_by=user,
            remarks="Booking completed.",
        )

    @classmethod
    @transaction.atomic
    def cancel_booking(cls, booking, cancelled_by, reason):
        booking = Booking.objects.select_for_update().get(pk=booking.pk)
        if booking.status in ("CANCELLED", "REFUNDED", "COMPLETED", "FAILED"):
            raise BookingPolicyViolation(
                detail=f"Cannot cancel a booking with status '{booking.status}'."
            )

        return cls.update_status(
            booking=booking,
            new_status="CANCELLED",
            changed_by=cancelled_by,
            remarks=reason,
        )
