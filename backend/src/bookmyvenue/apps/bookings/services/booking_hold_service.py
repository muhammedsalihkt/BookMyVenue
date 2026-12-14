import uuid
from datetime import datetime, timezone as dt_timezone

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from apps.bookings.exceptions import BookingHoldExists
from apps.venues.models import VenueUnit

from .availability_service import AvailabilityService, get_venue_timezone, lock_venue_unit


User = get_user_model()


class HoldDTO:
    """Mimics the Django Model so other services don't break."""

    def __init__(self, data):
        self.id = data["id"]
        self.start_datetime = datetime.fromtimestamp(data["start_datetime"], tz=dt_timezone.utc)
        self.end_datetime = datetime.fromtimestamp(data["end_datetime"], tz=dt_timezone.utc)
        self.expires_at = datetime.fromtimestamp(data["expires_at"], tz=dt_timezone.utc)
        self._customer_id = data["customer_id"]
        self._venue_unit_id = data["venue_unit_id"]

    @property
    def customer(self):
        return User.objects.get(id=self._customer_id)

    @property
    def venue_unit(self):
        return VenueUnit.objects.select_related("venue", "pricing", "booking_policy").get(
            id=self._venue_unit_id
        )


class BookingHoldService:
    HOLD_DURATION_SECONDS = 600  # 10 minutes

    @classmethod
    @transaction.atomic
    def create_hold(cls, customer, venue_unit, start_datetime, end_datetime):
        venue_unit = lock_venue_unit(venue_unit.pk)

        tz = get_venue_timezone(venue_unit.venue)
        if timezone.is_naive(start_datetime):
            start_datetime = timezone.make_aware(start_datetime, tz)
        if timezone.is_naive(end_datetime):
            end_datetime = timezone.make_aware(end_datetime, tz)

        AvailabilityService.check_availability(
            venue_unit=venue_unit,
            start_datetime=start_datetime,
            end_datetime=end_datetime,
        )

        cache_key = f"venue_unit_{venue_unit.id}_holds"
        active_holds = cache.get(cache_key, [])
        now_ts = timezone.now().timestamp()
        buffer_secs = venue_unit.booking_policy.buffer_minutes * 60
        req_start_ts = start_datetime.timestamp()
        req_end_ts = end_datetime.timestamp()

        valid_holds = []
        for hold in active_holds:
            if hold["expires_at"] < now_ts:
                continue

            valid_holds.append(hold)

            if (
                req_start_ts < hold["end_datetime"] + buffer_secs
                and req_end_ts > hold["start_datetime"] - buffer_secs
            ):
                raise BookingHoldExists(detail="Someone is currently booking this slot.")

        hold_id = str(uuid.uuid4())
        expires_at = now_ts + cls.HOLD_DURATION_SECONDS

        new_hold = {
            "id": hold_id,
            "customer_id": str(customer.id),
            "venue_unit_id": str(venue_unit.id),
            "start_datetime": req_start_ts,
            "end_datetime": req_end_ts,
            "expires_at": expires_at,
        }
        valid_holds.append(new_hold)

        cache.set(cache_key, valid_holds, timeout=cls.HOLD_DURATION_SECONDS)
        cache.set(f"hold_{hold_id}", new_hold, timeout=cls.HOLD_DURATION_SECONDS)

        return HoldDTO(new_hold)

    @staticmethod
    def get_hold(hold_id):
        data = cache.get(f"hold_{hold_id}")
        if data:
            return HoldDTO(data)
        return None

    @staticmethod
    def is_expired(booking_hold):
        return booking_hold.expires_at < timezone.now()

    @staticmethod
    def release_hold(booking_hold):
        hold_id = str(booking_hold.id)
        cache.delete(f"hold_{hold_id}")

        cache_key = f"venue_unit_{booking_hold._venue_unit_id}_holds"
        active_holds = cache.get(cache_key, [])
        remaining = [h for h in active_holds if str(h.get("id")) != hold_id]
        if remaining:
            now_ts = timezone.now().timestamp()
            max_ttl = max(int(max(h["expires_at"] - now_ts, 1)) for h in remaining)
            cache.set(cache_key, remaining, timeout=max_ttl)
        else:
            cache.delete(cache_key)

    @staticmethod
    def is_slot_held(venue_unit_id, check_datetime):
        """Check if a given datetime falls inside any active hold for a venue unit."""
        cache_key = f"venue_unit_{venue_unit_id}_holds"
        active_holds = cache.get(cache_key, [])
        now_ts = timezone.now().timestamp()
        check_ts = check_datetime.timestamp()

        for hold in active_holds:
            if hold["expires_at"] > now_ts:
                if hold["start_datetime"] <= check_ts < hold["end_datetime"]:
                    return True

        return False
