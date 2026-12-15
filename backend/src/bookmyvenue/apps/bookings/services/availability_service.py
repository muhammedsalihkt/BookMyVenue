from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.cache import cache
from django.utils import timezone

from apps.bookings.exceptions import (
    BookingHoldExists,
    BookingPolicyViolation,
    BufferTimeViolation,
    InvalidBookingTime,
    SlotAlreadyBooked,
    VenueBlocked,
    VenueClosed,
)
from apps.bookings.models import BookingUnit
from apps.venues.models import VenueBlockedPeriod, VenueUnit


def get_venue_timezone(venue) -> ZoneInfo:
    tz_name = getattr(venue, "timezone", None) or "Asia/Kolkata"
    try:
        return ZoneInfo(tz_name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("Asia/Kolkata")


def to_venue_local(dt: datetime, venue) -> datetime:
    tz = get_venue_timezone(venue)
    if timezone.is_naive(dt):
        dt = timezone.make_aware(dt, tz)
    return dt.astimezone(tz)


def lock_venue_unit(venue_unit_id):
    """
    Lock VenueUnit row without outer joins (PostgreSQL rejects FOR UPDATE on nullable outer joins),
    then load related venue/pricing/booking_policy rows.
    """
    VenueUnit.objects.select_for_update().only("id").get(pk=venue_unit_id)
    return VenueUnit.objects.select_related("venue", "pricing", "booking_policy").get(
        pk=venue_unit_id
    )


class AvailabilityService:

    @staticmethod
    def validate_venue_unit(venue_unit):
        if not venue_unit.is_active:
            raise BookingPolicyViolation(detail="Venue unit is inactive.")

        if venue_unit.status != "ACTIVE":
            raise BookingPolicyViolation(detail="Venue unit is unavailable.")

        if not venue_unit.venue.is_active:
            raise BookingPolicyViolation(detail="Venue is inactive.")

        if venue_unit.venue.status != "APPROVED":
            raise BookingPolicyViolation(detail="Venue is not approved.")

        if not hasattr(venue_unit, "pricing"):
            raise BookingPolicyViolation(detail="Venue unit pricing is not configured.")

    @staticmethod
    def validate_operating_hours(venue_unit, start_datetime, end_datetime):
        local_start = to_venue_local(start_datetime, venue_unit.venue)
        local_end = to_venue_local(end_datetime, venue_unit.venue)

        operating_hour = venue_unit.operating_hours.filter(
            day_of_week=local_start.weekday()
        ).first()

        if operating_hour is None or operating_hour.is_closed:
            raise VenueClosed()

        if local_start.time() < operating_hour.opening_time:
            raise VenueClosed(detail="Selected start time is before venue opening time.")

        midnight = time(0, 0)
        if operating_hour.closing_time == midnight:
            # Allow ending on the same day or cleanly at 00:00 of the next day.
            next_midnight = datetime.combine(
                local_start.date() + timedelta(days=1),
                midnight,
                tzinfo=local_start.tzinfo,
            )
            if local_end > next_midnight:
                raise VenueClosed(detail="Selected end time exceeds closing midnight.")
        else:
            if local_end.date() != local_start.date() or local_end.time() > operating_hour.closing_time:
                raise VenueClosed(detail="Selected end time is after venue closing time.")

    @staticmethod
    def validate_booking_policy(venue_unit, start_datetime, end_datetime):
        try:
            policy = venue_unit.booking_policy
        except Exception:
            raise BookingPolicyViolation(detail="Venue unit booking policy is not configured.")

        local_start = to_venue_local(start_datetime, venue_unit.venue)
        local_end = to_venue_local(end_datetime, venue_unit.venue)
        tz = get_venue_timezone(venue_unit.venue)
        today_local = timezone.now().astimezone(tz).date()

        booking_date = local_start.date()
        max_date = today_local + timedelta(days=policy.advance_booking_days)
        if booking_date > max_date:
            raise BookingPolicyViolation(detail="Advance booking limit exceeded.")

        if policy.booking_mode == "HOURLY":
            duration_minutes = (local_end - local_start).total_seconds() / 60
            if (
                policy.minimum_duration_minutes
                and duration_minutes < policy.minimum_duration_minutes
            ):
                raise BookingPolicyViolation(
                    detail=f"Minimum booking duration is {policy.minimum_duration_minutes} minutes."
                )
            if (
                policy.maximum_duration_minutes
                and duration_minutes > policy.maximum_duration_minutes
            ):
                raise BookingPolicyViolation(
                    detail=f"Maximum booking duration is {policy.maximum_duration_minutes} minutes."
                )
        elif policy.booking_mode == "FIXED_SLOT":
            if local_start.date() != local_end.date():
                raise BookingPolicyViolation(
                    detail="Fixed slot bookings must start and end on the same day."
                )
            valid_slot_exists = venue_unit.fixed_slots.filter(
                start_time=local_start.time(),
                end_time=local_end.time(),
                is_active=True,
            ).exists()
            if not valid_slot_exists:
                raise BookingPolicyViolation(
                    detail="Invalid times selected. Must match an available predefined slot."
                )

    @staticmethod
    def validate_blocked_period(venue_unit, start_datetime, end_datetime):
        blocked = VenueBlockedPeriod.objects.filter(
            venue_unit=venue_unit,
            start_datetime__lt=end_datetime,
            end_datetime__gt=start_datetime,
        ).exists()
        if blocked:
            raise VenueBlocked()

    @staticmethod
    def validate_booking_hold(
        venue_unit,
        start_datetime,
        end_datetime,
        exclude_hold_id=None,
        exclude_customer_id=None,
    ):
        cache_key = f"venue_unit_{venue_unit.id}_holds"
        active_holds = cache.get(cache_key, [])
        now_ts = timezone.now().timestamp()

        policy = getattr(venue_unit, "booking_policy", None)
        is_full_day = policy and policy.booking_mode == "FULL_DAY"
        buffer_secs = 0 if is_full_day or not policy else policy.buffer_minutes * 60
        req_start_ts = start_datetime.timestamp()
        req_end_ts = end_datetime.timestamp()

        for hold in active_holds:
            if hold["expires_at"] > now_ts:
                if exclude_hold_id and hold["id"] == str(exclude_hold_id):
                    continue
                if exclude_customer_id and str(hold.get("customer_id")) == str(exclude_customer_id):
                    continue
                if (
                    req_start_ts < hold["end_datetime"] + buffer_secs
                    and req_end_ts > hold["start_datetime"] - buffer_secs
                ):
                    raise BookingHoldExists(detail="Someone is currently booking this slot.")

    @staticmethod
    def validate_existing_booking(
        venue_unit,
        start_datetime,
        end_datetime,
        exclude_booking_id=None,
    ):
        qs = BookingUnit.objects.filter(
            venue_unit=venue_unit,
            booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
            start_datetime__lt=end_datetime,
            end_datetime__gt=start_datetime,
        )
        if exclude_booking_id:
            qs = qs.exclude(booking_id=exclude_booking_id)

        if qs.exists():
            raise SlotAlreadyBooked()

    @staticmethod
    def validate_buffer(
        venue_unit,
        start_datetime,
        end_datetime,
        exclude_booking_id=None,
    ):
        policy = venue_unit.booking_policy
        if policy.booking_mode == "FULL_DAY":
            return
        buffer_td = timedelta(minutes=policy.buffer_minutes)
        if buffer_td <= timedelta(0):
            return

        qs = BookingUnit.objects.filter(
            venue_unit=venue_unit,
            booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
            start_datetime__lt=end_datetime + buffer_td,
            end_datetime__gt=start_datetime - buffer_td,
        )
        if exclude_booking_id:
            qs = qs.exclude(booking_id=exclude_booking_id)

        if qs.exists():
            raise BufferTimeViolation(
                detail="The selected time slot, including required buffer cleaning times, overlaps with an existing booking."
            )

    @classmethod
    def check_availability(
        cls,
        venue_unit,
        start_datetime,
        end_datetime,
        exclude_hold_id=None,
        exclude_booking_id=None,
        exclude_customer_id=None,
    ):
        tz = get_venue_timezone(venue_unit.venue)
        if timezone.is_naive(start_datetime):
            start_datetime = timezone.make_aware(start_datetime, tz)
        if timezone.is_naive(end_datetime):
            end_datetime = timezone.make_aware(end_datetime, tz)

        if start_datetime >= end_datetime:
            raise InvalidBookingTime(detail="End time must be after start time.")
        if start_datetime < timezone.now():
            raise InvalidBookingTime(detail="Cannot book a slot in the past.")

        cls.validate_venue_unit(venue_unit)
        cls.validate_operating_hours(venue_unit, start_datetime, end_datetime)
        cls.validate_booking_policy(venue_unit, start_datetime, end_datetime)
        cls.validate_blocked_period(venue_unit, start_datetime, end_datetime)
        cls.validate_booking_hold(
            venue_unit,
            start_datetime,
            end_datetime,
            exclude_hold_id=exclude_hold_id,
            exclude_customer_id=exclude_customer_id,
        )
        cls.validate_existing_booking(
            venue_unit, start_datetime, end_datetime, exclude_booking_id=exclude_booking_id
        )
        cls.validate_buffer(
            venue_unit, start_datetime, end_datetime, exclude_booking_id=exclude_booking_id
        )

        return True
