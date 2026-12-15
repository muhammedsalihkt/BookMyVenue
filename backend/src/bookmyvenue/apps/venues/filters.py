import datetime
import math
from zoneinfo import ZoneInfo

from django.db.models import (
    Case,
    Count,
    Exists,
    ExpressionWrapper,
    F,
    FloatField,
    IntegerField,
    Max,
    OuterRef,
    Q,
    Subquery,
    Sum,
    Value,
    When,
)
from django.db.models.functions import (
    ASin,
    Coalesce,
    Cos,
    ExtractHour,
    ExtractMinute,
    Greatest,
    Least,
    Power,
    Radians,
    Sin,
    Sqrt,
)
from django.utils import timezone
from django_filters import rest_framework as filters

from apps.bookings.models import BookingUnit

from .models import Venue, VenueBlockedPeriod, VenueFixedSlot, VenueUnit


DEFAULT_VENUE_TZ = ZoneInfo("Asia/Kolkata")


class VenueFilter(filters.FilterSet):
    # 1. Global Search Bar (Matches your React UI)
    search = filters.CharFilter(method="filter_global_search")

    # 2. Location
    city = filters.CharFilter(field_name="city", lookup_expr="icontains")

    # 3. Category/Type
    categories_name = filters.UUIDFilter(field_name="categories__id")

    # 4. Rating
    min_rating = filters.NumberFilter(field_name="average_rating", lookup_expr="gte")

    # 5. Price Range (Notice distinct=True to prevent duplicate venues)
    min_price = filters.NumberFilter(
        field_name="units__pricing__base_price", lookup_expr="gte", distinct=True
    )
    max_price = filters.NumberFilter(
        field_name="units__pricing__base_price", lookup_expr="lte", distinct=True
    )

    # 6. Capacity
    min_capacity = filters.NumberFilter(method="filter_capacity")

    # 7. Availability (Dates)
    available_date = filters.DateFilter(method="filter_availability")

    lat = filters.NumberFilter(method="filter_nearby")
    lng = filters.NumberFilter(method="filter_nearby")
    radius = filters.NumberFilter(method="filter_nearby")

    class Meta:
        model = Venue
        fields = ["city", "categories", "is_featured"]

    def filter_nearby(self, queryset, name, value):
        raw_lat = self.data.get("lat")
        raw_lng = self.data.get("lng")
        raw_radius = self.data.get("radius")

        if not (raw_lat and raw_lng and raw_radius):
            return queryset
        if name != "radius":
            return queryset

        try:
            lat = float(raw_lat)
            lng = float(raw_lng)
            radius = float(raw_radius)
        except (TypeError, ValueError):
            return queryset.none()

        if radius <= 0 or not (-90.0 <= lat <= 90.0) or not (-180.0 <= lng <= 180.0):
            return queryset.none()

        lat_delta = radius / 111.0
        cos_lat = max(abs(math.cos(math.radians(lat))), 1e-6)
        lon_delta = radius / (111.0 * cos_lat)

        queryset = queryset.filter(
            latitude__gte=lat - lat_delta,
            latitude__lte=lat + lat_delta,
            longitude__gte=lng - lon_delta,
            longitude__lte=lng + lon_delta,
        )

        dlat = Radians(F("latitude") - lat)
        dlon = Radians(F("longitude") - lng)
        a = Power(Sin(dlat / 2), 2) + Cos(Radians(lat)) * Cos(Radians(F("latitude"))) * Power(
            Sin(dlon / 2), 2
        )
        clamped_a = Greatest(Value(0.0), Least(Value(1.0), a))
        c = 2 * ASin(Sqrt(clamped_a))
        distance_expr = 6371 * c

        return (
            queryset.annotate(
                distance=ExpressionWrapper(distance_expr, output_field=FloatField())
            )
            .filter(distance__lte=radius)
            .order_by("distance")
        )

    def filter_global_search(self, queryset, name, value):
        """Searches Venue Name, City, and Address at the same time."""
        return queryset.filter(
            Q(name__icontains=value)
            | Q(city__icontains=value)
            | Q(address_line_1__icontains=value)
        ).distinct()

    def filter_capacity(self, queryset, name, value):
        """Finds venues that have AT LEAST ONE unit that can hold the requested capacity."""
        return queryset.filter(units__capacity__gte=value).distinct()

    def filter_availability(self, queryset, name, value):
        target_date = value
        now_local = timezone.now().astimezone(DEFAULT_VENUE_TZ)
        today = now_local.date()
        current_time = now_local.time()
        now_mins = current_time.hour * 60 + current_time.minute

        if target_date < today:
            return queryset.none()

        day_start = datetime.datetime.combine(target_date, datetime.time.min, tzinfo=DEFAULT_VENUE_TZ)
        day_end = day_start + datetime.timedelta(days=1)

        good_units = VenueUnit.objects.filter(is_active=True, status="ACTIVE")

        good_units = good_units.filter(
            operating_hours__day_of_week=target_date.weekday(),
            operating_hours__is_closed=False,
        ).annotate(
            open_mins=ExpressionWrapper(
                ExtractHour("operating_hours__opening_time") * 60
                + ExtractMinute("operating_hours__opening_time"),
                output_field=IntegerField(),
            ),
            close_mins=ExpressionWrapper(
                Case(
                    When(operating_hours__closing_time=datetime.time(0, 0), then=Value(1440)),
                    default=ExtractHour("operating_hours__closing_time") * 60
                    + ExtractMinute("operating_hours__closing_time"),
                ),
                output_field=IntegerField(),
            ),
        )

        # Exclude units closing within 30 minutes today (using integer minutes avoids 23:30+ midnight wrap)
        if target_date == today:
            good_units = good_units.exclude(close_mins__lte=now_mins + 30)

        # Exclude FULL_DAY units with any booking overlapping [day_start, day_end)
        full_day_bookings = BookingUnit.objects.filter(
            venue_unit=OuterRef("pk"),
            start_datetime__lt=day_end,
            end_datetime__gt=day_start,
            booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
        )
        good_units = good_units.exclude(
            Exists(full_day_bookings),
            booking_policy__booking_mode="FULL_DAY",
        )

        # Exclude units with any blocked period overlapping [day_start, day_end)
        blocked = VenueBlockedPeriod.objects.filter(
            venue_unit=OuterRef("pk"),
            start_datetime__lt=day_end,
            end_datetime__gt=day_start,
        )
        good_units = good_units.exclude(Exists(blocked))

        # Exclude FIXED_SLOT units with 0 valid slots or all remaining slots booked
        slot_filter = Q(venue_unit=OuterRef("pk"), is_active=True)
        if target_date == today:
            slot_filter &= Q(start_time__gt=current_time)

        slots_count_sq = (
            VenueFixedSlot.objects.filter(slot_filter)
            .values("venue_unit")
            .annotate(c=Count("id"))
            .values("c")
        )

        fixed_booking_filter = Q(
            venue_unit=OuterRef("pk"),
            start_datetime__lt=day_end,
            end_datetime__gt=now_local if target_date == today else day_start,
            booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
        )
        fixed_bookings_count_sq = (
            BookingUnit.objects.filter(fixed_booking_filter)
            .values("venue_unit")
            .annotate(c=Count("id"))
            .values("c")
        )

        good_units = good_units.annotate(
            total_slots=Coalesce(Subquery(slots_count_sq, output_field=IntegerField()), 0),
            todays_fixed_bookings=Coalesce(
                Subquery(fixed_bookings_count_sq, output_field=IntegerField()), 0
            ),
        ).exclude(
            Q(booking_policy__booking_mode="FIXED_SLOT")
            & (Q(total_slots=0) | Q(todays_fixed_bookings__gte=F("total_slots")))
        )

        # Exclude fully booked HOURLY units without double-counting elapsed time of active bookings
        future_start_bound = now_local if target_date == today else day_start
        future_hourly_bookings = BookingUnit.objects.filter(
            venue_unit=OuterRef("pk"),
            start_datetime__gte=future_start_bound,
            start_datetime__lt=day_end,
            booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
        )

        hourly_duration_sq = (
            future_hourly_bookings.values("venue_unit")
            .annotate(total_dur=Sum("duration_minutes"))
            .values("total_dur")
        )
        hourly_count_sq = (
            future_hourly_bookings.values("venue_unit")
            .annotate(b_count=Count("id"))
            .values("b_count")
        )

        in_progress_end_sq = (
            BookingUnit.objects.filter(
                venue_unit=OuterRef("pk"),
                start_datetime__lt=future_start_bound,
                end_datetime__gt=future_start_bound,
                end_datetime__lte=day_end,
                booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
            )
            .values("venue_unit")
            .annotate(max_end=Max("end_datetime"))
            .values("max_end")
        )

        # If a booking spans the entire day beyond day_end, exclude unit directly
        full_span_hourly = BookingUnit.objects.filter(
            venue_unit=OuterRef("pk"),
            start_datetime__lte=future_start_bound,
            end_datetime__gte=day_end,
            booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
        )
        good_units = good_units.exclude(
            Exists(full_span_hourly),
            booking_policy__booking_mode="HOURLY",
        )

        current_mins = now_mins if target_date == today else 0
        good_units = (
            good_units.annotate(
                booked_mins=Coalesce(Subquery(hourly_duration_sq, output_field=IntegerField()), 0),
                booking_count=Coalesce(Subquery(hourly_count_sq, output_field=IntegerField()), 0),
                buffer_mins=Coalesce(F("booking_policy__buffer_minutes"), 0),
                min_dur=Case(
                    When(
                        booking_policy__minimum_duration_minutes__gt=0,
                        then=F("booking_policy__minimum_duration_minutes"),
                    ),
                    default=Value(30),
                    output_field=IntegerField(),
                ),
                in_progress_end=Subquery(in_progress_end_sq),
            )
            .annotate(
                in_progress_end_mins=Case(
                    When(
                        in_progress_end=day_end,
                        then=Value(1440) + F("buffer_mins"),
                    ),
                    When(
                        in_progress_end__isnull=False,
                        then=ExtractHour("in_progress_end", tzinfo=DEFAULT_VENUE_TZ) * 60
                        + ExtractMinute("in_progress_end", tzinfo=DEFAULT_VENUE_TZ)
                        + F("buffer_mins"),
                    ),
                    default=Value(0),
                    output_field=IntegerField(),
                ),
                current_mins=Value(current_mins, output_field=IntegerField()),
            )
            .annotate(
                effective_open_mins=Greatest(
                    F("open_mins"), F("current_mins"), F("in_progress_end_mins")
                )
            )
            .annotate(
                remaining_open_minutes=ExpressionWrapper(
                    F("close_mins") - F("effective_open_mins"),
                    output_field=IntegerField(),
                ),
                total_consumed_minutes=ExpressionWrapper(
                    F("booked_mins") + (F("booking_count") * F("buffer_mins") * 2),
                    output_field=IntegerField(),
                ),
            )
            .exclude(
                booking_policy__booking_mode="HOURLY",
                remaining_open_minutes__lt=F("total_consumed_minutes") + F("min_dur"),
            )
        )

        return queryset.filter(units__in=good_units).distinct()