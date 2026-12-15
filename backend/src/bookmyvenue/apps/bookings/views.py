from datetime import datetime, time, timedelta
import uuid

from django.core.cache import cache
from django.db.models import Sum
from django.db.models.functions import Coalesce, TruncMonth
from django.shortcuts import get_object_or_404
from django.utils import timezone
import django_filters
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, generics, status
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsAdmin, IsOwner
from apps.venues.models import Venue, VenueBlockedPeriod, VenueUnit

from .models import Booking, BookingUnit, Payment, Refund
from .serializers import (
    AdminBookingSerializer,
    BookingCancelSerializer,
    BookingDetailSerializer,
    BookingHoldCreateSerializer,
    BookingListSerializer,
    BookingRescheduleSerializer,
    BookingStatusUpdateSerializer,
    CheckAvailabilitySerializer,
    CreatePaymentOrderSerializer,
    CreateRefundSerializer,
    OwnerBookingSerializer,
    PaymentSerializer,
    RefundSerializer,
    ReleaseBookingHoldSerializer,
    VerifyPaymentSerializer,
)
from .services.availability_service import (
    AvailabilityService,
    get_venue_timezone,
    to_venue_local,
)
from .services.booking_hold_service import BookingHoldService
from .services.booking_service import BookingService
from .services.payment_service import PaymentService


MAX_BULK_CALENDAR_DAYS = 120


def _get_active_bookable_unit(unit_id):
    try:
        unit_uuid = uuid.UUID(str(unit_id))
    except (ValueError, TypeError):
        raise ValidationError({"venue_unit": "Invalid venue unit UUID."})

    try:
        unit = VenueUnit.objects.select_related("venue", "booking_policy", "pricing").get(
            id=unit_uuid
        )
    except VenueUnit.DoesNotExist:
        raise NotFound("Unit not found.")

    if (
        not unit.is_active
        or unit.status != "ACTIVE"
        or not unit.venue.is_active
        or unit.venue.status != "APPROVED"
    ):
        raise NotFound("Unit not available.")

    if not hasattr(unit, "booking_policy"):
        raise ValidationError({"booking_policy": "Venue unit booking policy is not configured."})

    if not hasattr(unit, "pricing"):
        raise ValidationError({"pricing": "Venue unit pricing is not configured."})

    return unit


def _get_active_holds_for_unit(unit_id, tz):
    cache_key = f"venue_unit_{unit_id}_holds"
    active_holds = cache.get(cache_key, [])
    now_ts = timezone.now().timestamp()

    hold_ranges = []
    for hold in active_holds:
        if hold["expires_at"] < now_ts:
            continue
        hold_start = datetime.fromtimestamp(hold["start_datetime"], tz=tz)
        hold_end = datetime.fromtimestamp(hold["end_datetime"], tz=tz)
        hold_ranges.append((hold_start, hold_end))
    return hold_ranges


class BookingFilter(django_filters.FilterSet):
    start_date = django_filters.DateFilter(field_name="booking_date", lookup_expr="gte")
    end_date = django_filters.DateFilter(field_name="booking_date", lookup_expr="lte")

    venue = django_filters.UUIDFilter(field_name="venue__id")
    venue_unit = django_filters.UUIDFilter(field_name="booking_units__venue_unit__id")
    venue_name = django_filters.CharFilter(field_name="venue__name", lookup_expr="icontains")
    unit_name = django_filters.CharFilter(
        field_name="booking_units__venue_unit__name", lookup_expr="icontains"
    )

    class Meta:
        model = Booking
        fields = ["status", "venue", "venue_unit"]


class AvailabilityCalendarView(APIView):
    """
    Returns availability for a specific active/approved unit for a given date.
    Supports FULL_DAY, HOURLY, and FIXED_SLOT booking modes in the venue's timezone.
    """

    permission_classes = []

    def get(self, request):
        unit_id = request.query_params.get("venue_unit")
        target_date = request.query_params.get("date")

        if not unit_id or not target_date:
            return Response({"error": "Missing parameters"}, status=status.HTTP_400_BAD_REQUEST)

        unit = _get_active_bookable_unit(unit_id)
        policy = unit.booking_policy
        tz = get_venue_timezone(unit.venue)

        try:
            target_dt = datetime.strptime(target_date, "%Y-%m-%d").date()
        except ValueError:
            return Response(
                {"error": "Invalid date format. Expected YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now_local = timezone.now().astimezone(tz)
        today_local = now_local.date()
        max_date = today_local + timedelta(days=policy.advance_booking_days)

        if target_dt < today_local or target_dt > max_date:
            if policy.booking_mode == "FULL_DAY":
                return Response({"date": target_date, "available": False, "mode": "FULL_DAY"})
            return Response({"date": target_date, "slots": [], "mode": policy.booking_mode})

        day_of_week = target_dt.weekday()
        operating_hours = unit.operating_hours.filter(day_of_week=day_of_week).first()
        if not operating_hours or operating_hours.is_closed:
            if policy.booking_mode == "FULL_DAY":
                return Response({"date": target_date, "available": False, "mode": "FULL_DAY"})
            return Response(
                {
                    "date": target_date,
                    "slots": [],
                    "message": "Closed on this day",
                    "mode": policy.booking_mode,
                }
            )

        day_start = datetime.combine(target_dt, time.min, tzinfo=tz)
        day_end = day_start + timedelta(days=1)

        existing_bookings = BookingUnit.objects.filter(
            venue_unit=unit,
            start_datetime__lt=day_end,
            end_datetime__gt=day_start,
            booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
        )
        blocked_periods = VenueBlockedPeriod.objects.filter(
            venue_unit=unit,
            start_datetime__lt=day_end,
            end_datetime__gt=day_start,
        )
        hold_ranges = _get_active_holds_for_unit(unit.id, tz)
        buffer_td = timedelta(minutes=policy.buffer_minutes)

        if policy.booking_mode == "FULL_DAY":
            if target_dt == today_local and now_local.time() >= operating_hours.opening_time:
                return Response({"date": target_date, "available": False, "mode": "FULL_DAY"})
            is_booked = (
                existing_bookings.exists()
                or blocked_periods.exists()
                or any(h_start < day_end and h_end > day_start for h_start, h_end in hold_ranges)
            )
            return Response({"date": target_date, "available": not is_booked, "mode": "FULL_DAY"})

        blocked_ranges = [
            (to_venue_local(b.start_datetime, unit.venue) - buffer_td, to_venue_local(b.end_datetime, unit.venue) + buffer_td)
            for b in existing_bookings
        ]
        blocked_ranges.extend(
            (to_venue_local(bp.start_datetime, unit.venue), to_venue_local(bp.end_datetime, unit.venue))
            for bp in blocked_periods
        )
        blocked_ranges.extend(
            (h_start - buffer_td, h_end + buffer_td) for h_start, h_end in hold_ranges
        )

        slots = []
        if policy.booking_mode == "FIXED_SLOT":
            fixed_slots = unit.fixed_slots.filter(is_active=True)
            op_open = operating_hours.opening_time
            op_close = operating_hours.closing_time
            for f_slot in fixed_slots:
                if f_slot.start_time < op_open:
                    continue
                if op_close != time(0, 0) and f_slot.end_time > op_close:
                    continue
                slot_start = datetime.combine(target_dt, f_slot.start_time, tzinfo=tz)
                slot_end = datetime.combine(target_dt, f_slot.end_time, tzinfo=tz)
                is_past = target_dt == today_local and slot_start <= now_local
                is_booked = is_past or any(
                    b_start < slot_end and b_end > slot_start for b_start, b_end in blocked_ranges
                )
                slots.append(
                    {
                        "start": slot_start.strftime("%H:%M"),
                        "end": slot_end.strftime("%H:%M"),
                        "available": not is_booked,
                    }
                )
            return Response({"date": target_date, "slots": slots, "mode": "FIXED_SLOT"})

        if policy.booking_mode == "HOURLY":
            current_time = datetime.combine(target_dt, operating_hours.opening_time, tzinfo=tz)
            closing_time = datetime.combine(target_dt, operating_hours.closing_time, tzinfo=tz)
            if operating_hours.closing_time == time(0, 0):
                closing_time += timedelta(days=1)

            while current_time + timedelta(minutes=30) <= closing_time:
                slot_end = current_time + timedelta(minutes=30)
                is_past = target_dt == today_local and current_time <= now_local
                is_booked = is_past or any(
                    b_start < slot_end and b_end > current_time for b_start, b_end in blocked_ranges
                )
                slots.append(
                    {
                        "start": current_time.strftime("%H:%M"),
                        "end": slot_end.strftime("%H:%M"),
                        "available": not is_booked,
                    }
                )
                current_time = slot_end

            return Response({"date": target_date, "slots": slots, "mode": "HOURLY"})

        return Response({"date": target_date, "slots": [], "mode": policy.booking_mode})


class BulkAvailabilityCalendarView(APIView):
    """
    Returns a dictionary of available/booked statuses for a date range (max 120 days).
    Optimized for FULL_DAY calendar rendering.
    """

    permission_classes = []

    def get(self, request):
        unit_id = request.query_params.get("venue_unit")
        start_date_str = request.query_params.get("start_date")
        end_date_str = request.query_params.get("end_date")

        if not all([unit_id, start_date_str, end_date_str]):
            return Response({"error": "Missing parameters"}, status=status.HTTP_400_BAD_REQUEST)

        unit = _get_active_bookable_unit(unit_id)
        policy = unit.booking_policy
        tz = get_venue_timezone(unit.venue)

        try:
            start_dt = datetime.strptime(start_date_str, "%Y-%m-%d").date()
            end_dt = datetime.strptime(end_date_str, "%Y-%m-%d").date()
        except ValueError:
            return Response(
                {"error": "Invalid date format. Expected YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if start_dt > end_dt:
            return Response(
                {"error": "start_date must be on or before end_date."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (end_dt - start_dt).days > MAX_BULK_CALENDAR_DAYS:
            return Response(
                {"error": f"Date range cannot exceed {MAX_BULK_CALENDAR_DAYS} days."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        range_start = datetime.combine(start_dt, time.min, tzinfo=tz)
        range_end = datetime.combine(end_dt + timedelta(days=1), time.min, tzinfo=tz)

        existing_bookings = BookingUnit.objects.filter(
            venue_unit=unit,
            start_datetime__lt=range_end,
            end_datetime__gt=range_start,
            booking__status__in=["PENDING_PAYMENT", "CONFIRMED"],
        )
        blocked_periods = VenueBlockedPeriod.objects.filter(
            venue_unit=unit,
            start_datetime__lt=range_end,
            end_datetime__gt=range_start,
        )
        hold_ranges = _get_active_holds_for_unit(unit.id, tz)

        def _expand_dates(span_start, span_end):
            s_local = to_venue_local(span_start, unit.venue).date()
            e_local = (to_venue_local(span_end, unit.venue) - timedelta(microseconds=1)).date()
            dates = set()
            cur = max(start_dt, s_local)
            limit = min(end_dt, e_local)
            while cur <= limit:
                dates.add(cur)
                cur += timedelta(days=1)
            return dates

        unavailable_dates = set()
        for b in existing_bookings:
            unavailable_dates.update(_expand_dates(b.start_datetime, b.end_datetime))
        for bp in blocked_periods:
            unavailable_dates.update(_expand_dates(bp.start_datetime, bp.end_datetime))
        for h_start, h_end in hold_ranges:
            unavailable_dates.update(_expand_dates(h_start, h_end))

        now_local = timezone.now().astimezone(tz)
        today_local = now_local.date()
        current_time_local = now_local.time()
        max_date = today_local + timedelta(days=policy.advance_booking_days)
        operating_hours_map = {oh.day_of_week: oh for oh in unit.operating_hours.all()}

        availability_dict = {}
        current_dt = start_dt
        while current_dt <= end_dt:
            date_str = current_dt.strftime("%Y-%m-%d")
            if policy.booking_mode == "FULL_DAY":
                oh = operating_hours_map.get(current_dt.weekday())
                is_open_day = oh is not None and not oh.is_closed
                if current_dt == today_local:
                    is_not_past = is_open_day and current_time_local < oh.opening_time
                else:
                    is_not_past = current_dt > today_local

                is_available = (
                    is_open_day
                    and is_not_past
                    and current_dt <= max_date
                    and current_dt not in unavailable_dates
                )
                availability_dict[date_str] = "available" if is_available else "booked"
            current_dt += timedelta(days=1)

        return Response({"mode": policy.booking_mode, "statuses": availability_dict})


class CheckAvailabilityView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CheckAvailabilitySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            venue_unit = VenueUnit.objects.select_related(
                "venue", "pricing", "booking_policy"
            ).get(id=serializer.validated_data["venue_unit"])
        except VenueUnit.DoesNotExist:
            raise NotFound("Venue unit not found.")

        available = AvailabilityService.check_availability(
            venue_unit=venue_unit,
            start_datetime=serializer.validated_data["start_datetime"],
            end_datetime=serializer.validated_data["end_datetime"],
        )

        return Response({"available": available}, status=status.HTTP_200_OK)


class CreateBookingHoldView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = BookingHoldCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            venue_unit = VenueUnit.objects.select_related(
                "venue", "pricing", "booking_policy"
            ).get(id=serializer.validated_data["venue_unit"])
        except VenueUnit.DoesNotExist:
            raise NotFound("Venue unit not found.")

        booking_hold = BookingHoldService.create_hold(
            customer=request.user,
            venue_unit=venue_unit,
            start_datetime=serializer.validated_data["start_datetime"],
            end_datetime=serializer.validated_data["end_datetime"],
        )

        return Response(
            {
                "message": "Booking hold created successfully.",
                "booking_hold_id": booking_hold.id,
                "expires_at": booking_hold.expires_at,
            },
            status=status.HTTP_201_CREATED,
        )


class ReleaseBookingHoldView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ReleaseBookingHoldSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        hold_id = serializer.validated_data["booking_hold_id"]
        booking_hold = BookingHoldService.get_hold(hold_id)
        if not booking_hold:
            return Response(
                {"message": "Booking hold already released."},
                status=status.HTTP_200_OK,
            )

        if str(booking_hold._customer_id) != str(request.user.id):
            raise PermissionDenied(detail="You do not have permission to release this hold.")

        if Payment.objects.filter(booking_hold_id=hold_id, status="SUCCESS").exists():
            return Response(
                {"detail": "Cannot release a hold with a completed payment."},
                status=status.HTTP_409_CONFLICT,
            )

        BookingHoldService.release_hold(booking_hold)
        return Response(
            {"message": "Booking hold released."},
            status=status.HTTP_200_OK,
        )


class CreatePaymentOrderView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CreatePaymentOrderSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        hold_id = serializer.validated_data["booking_hold_id"]
        booking_hold = BookingHoldService.get_hold(hold_id)

        if not booking_hold:
            raise NotFound(detail="Booking hold not found or has expired.")

        if str(booking_hold._customer_id) != str(request.user.id):
            raise PermissionDenied(detail="You do not have permission to use this hold.")

        data = PaymentService.create_order(booking_hold=booking_hold)
        return Response(data, status=status.HTTP_201_CREATED)


class VerifyPaymentView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = VerifyPaymentSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        hold_id = serializer.validated_data["booking_hold_id"]
        booking_hold = BookingHoldService.get_hold(hold_id)

        booking = PaymentService.verify_and_confirm(
            user=request.user,
            payment_id=serializer.validated_data["payment_id"],
            booking_hold=booking_hold,
            booking_hold_id=hold_id,
            razorpay_order_id=serializer.validated_data["razorpay_order_id"],
            razorpay_payment_id=serializer.validated_data["razorpay_payment_id"],
            razorpay_signature=serializer.validated_data["razorpay_signature"],
        )

        response_serializer = BookingDetailSerializer(booking)
        return Response(response_serializer.data, status=status.HTTP_200_OK)


class MyBookingListView(generics.ListAPIView):
    serializer_class = BookingListSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            Booking.objects.filter(customer=self.request.user)
            .select_related("venue")
            .prefetch_related("venue__images", "booking_units__venue_unit")
            .order_by("-created_at")
        )


class BookingDetailView(generics.RetrieveAPIView):
    serializer_class = BookingDetailSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = "id"

    def get_queryset(self):
        return (
            Booking.objects.filter(customer=self.request.user)
            .select_related("venue", "customer")
            .prefetch_related(
                "booking_units__venue_unit",
                "payments__refunds",
                "status_history__changed_by",
                "notes__author",
                "venue__images",
                "venue__categories",
            )
        )


class CancelBookingView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = BookingCancelSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        booking = get_object_or_404(Booking, id=pk, customer=request.user)
        booking = BookingService.cancel_booking(
            booking=booking,
            cancelled_by=request.user,
            reason=serializer.validated_data["cancellation_reason"],
        )

        return Response(
            {
                "message": "Booking cancelled successfully.",
                "booking_id": booking.id,
                "status": booking.status,
            },
            status=status.HTTP_200_OK,
        )


class OwnerBookingListView(generics.ListAPIView):
    serializer_class = OwnerBookingSerializer
    permission_classes = [IsAuthenticated, IsOwner]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_class = BookingFilter
    search_fields = [
        "id",
        "customer_name",
        "booking_number",
        "customer_phone",
        "customer_email",
        "venue__name",
        "booking_units__venue_unit__name",
    ]

    def get_queryset(self):
        owner_profile = getattr(self.request.user, "owner_profile", None)
        if owner_profile is None:
            return Booking.objects.none()
        return (
            Booking.objects.filter(venue__owner=owner_profile)
            .select_related("customer", "venue")
            .prefetch_related(
                "booking_units__venue_unit",
                "venue__categories",
                "venue__images",
            )
            .distinct()
            .order_by("-created_at")
        )


class OwnerBookingDetailView(generics.RetrieveAPIView):
    serializer_class = BookingDetailSerializer
    permission_classes = [IsAuthenticated, IsOwner]
    lookup_field = "id"

    def get_queryset(self):
        owner_profile = getattr(self.request.user, "owner_profile", None)
        if owner_profile is None:
            return Booking.objects.none()
        return (
            Booking.objects.filter(venue__owner=owner_profile)
            .select_related("customer", "venue")
            .prefetch_related(
                "booking_units__venue_unit",
                "payments__refunds",
                "status_history__changed_by",
                "notes__author",
                "venue__images",
                "venue__categories",
            )
        )


class OwnerRescheduleBookingView(generics.UpdateAPIView):
    """
    Allows an owner to change the start and end datetime of a confirmed booking.
    Strictly validates availability before saving.
    """

    permission_classes = [IsAuthenticated, IsOwner]
    serializer_class = BookingRescheduleSerializer

    def get_queryset(self):
        owner_profile = getattr(self.request.user, "owner_profile", None)
        if owner_profile is None:
            return Booking.objects.none()
        return (
            Booking.objects.filter(venue__owner=owner_profile)
            .select_related("customer", "venue")
            .prefetch_related(
                "booking_units__venue_unit__venue",
                "payments__refunds",
                "status_history__changed_by",
                "notes__author",
                "venue__images",
                "venue__categories",
            )
        )


class OwnerUpdateBookingStatusView(APIView):
    permission_classes = [IsAuthenticated, IsOwner]

    def patch(self, request, pk):
        serializer = BookingStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        booking = get_object_or_404(
            Booking,
            id=pk,
            venue__owner=request.user.owner_profile,
        )

        booking = BookingService.update_status(
            booking=booking,
            new_status=serializer.validated_data["status"],
            changed_by=request.user,
            remarks=serializer.validated_data.get("remarks", ""),
        )

        response_serializer = BookingDetailSerializer(booking)
        return Response(response_serializer.data, status=status.HTTP_200_OK)


class AdminBookingListView(generics.ListAPIView):
    serializer_class = AdminBookingSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    queryset = Booking.objects.select_related("customer", "venue").order_by("-created_at")


class AdminBookingDetailView(generics.RetrieveAPIView):
    serializer_class = BookingDetailSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    queryset = Booking.objects.select_related("customer", "venue").prefetch_related(
        "booking_units__venue_unit",
        "payments__refunds",
        "status_history__changed_by",
        "notes__author",
        "venue__images",
        "venue__categories",
    )
    lookup_field = "id"


class PaymentDetailView(generics.RetrieveAPIView):
    serializer_class = PaymentSerializer
    permission_classes = [IsAuthenticated]
    lookup_field = "id"

    def get_queryset(self):
        if self.request.user.is_staff:
            return Payment.objects.select_related("booking")
        return Payment.objects.filter(booking__customer=self.request.user).select_related("booking")


class CreateRefundView(APIView):
    permission_classes = [IsAuthenticated, IsAdmin]

    def post(self, request):
        serializer = CreateRefundSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        refund = PaymentService.create_refund(
            payment_id=serializer.validated_data["payment_id"],
            refund_amount=serializer.validated_data["refund_amount"],
            reason=serializer.validated_data["reason"],
            changed_by=request.user,
        )

        response_serializer = RefundSerializer(refund)
        return Response(response_serializer.data, status=status.HTTP_201_CREATED)


class OwnerDashboardStatsView(APIView):
    permission_classes = [IsAuthenticated, IsOwner]

    def get(self, request):
        owner_profile = request.user.owner_profile
        tz = get_venue_timezone(None)
        now_local = timezone.now().astimezone(tz)
        today = now_local.date()

        total_venues = Venue.objects.filter(owner=owner_profile).count()
        owner_bookings = Booking.objects.filter(venue__owner=owner_profile)

        today_arrivals = owner_bookings.filter(
            status__in=["CONFIRMED", "COMPLETED"],
            booking_date=today,
        ).count()

        month_start = datetime(now_local.year, now_local.month, 1, tzinfo=tz)

        successful_payments = Payment.objects.filter(
            booking__venue__owner=owner_profile,
            status__in=["SUCCESS", "REFUNDED"],
            booking__status__in=["CONFIRMED", "COMPLETED"],
        )
        current_month_revenue = (
            successful_payments.filter(
                created_at__gte=month_start,
            ).aggregate(total=Sum("amount"))["total"]
            or 0.00
        )

        cancelled_bookings = owner_bookings.filter(status__in=["CANCELLED", "REFUNDED"]).annotate(
            effective_cancelled_at=Coalesce("cancelled_at", "updated_at")
        )
        cancelled_this_month = cancelled_bookings.filter(
            effective_cancelled_at__gte=month_start,
        ).count()

        refunded_amount_month = (
            Refund.objects.filter(
                payment__booking__venue__owner=owner_profile,
                status="SUCCESS",
                created_at__gte=month_start,
            ).aggregate(total=Sum("refund_amount"))["total"]
            or 0.00
        )

        recent_cancellations = (
            cancelled_bookings.select_related("venue")
            .prefetch_related("payments__refunds")
            .order_by("-effective_cancelled_at")[:5]
        )
        recent_cancelled_data = []
        for b in recent_cancellations:
            payments = list(b.payments.all())
            actual_refunded = sum(
                r.refund_amount
                for p in payments
                for r in p.refunds.all()
                if r.status == "SUCCESS"
            )
            paid_amount = sum(
                p.amount for p in payments if p.status in ("SUCCESS", "REFUNDED")
            )
            recent_cancelled_data.append(
                {
                    "id": str(b.id),
                    "booking_number": b.booking_number,
                    "customer_name": b.customer_name,
                    "venue_name": b.venue.name,
                    "cancelled_at": b.effective_cancelled_at,
                    "refund_amount": str(actual_refunded if actual_refunded > 0 else paid_amount),
                    "status": b.status,
                }
            )

        # Start from the 1st of the month 5 months ago (6 full calendar months including current)
        first_month_index = (now_local.year * 12 + (now_local.month - 1)) - 5
        start_year, start_month_zero = divmod(first_month_index, 12)
        six_months_start = datetime(start_year, start_month_zero + 1, 1, tzinfo=tz)

        chart_qs = (
            successful_payments.filter(created_at__gte=six_months_start)
            .annotate(month=TruncMonth("created_at", tzinfo=tz))
            .values("month")
            .annotate(revenue=Sum("amount"))
            .order_by("month")
        )
        chart_data = [
            {"name": entry["month"].strftime("%b"), "total": float(entry["revenue"] or 0)}
            for entry in chart_qs
            if entry["month"] is not None
        ]

        return Response(
            {
                "kpis": {
                    "total_venues": total_venues,
                    "today_arrivals": today_arrivals,
                    "total_revenue_month": float(current_month_revenue),
                    "cancelled_this_month": cancelled_this_month,
                    "refunded_amount_month": float(refunded_amount_month),
                },
                "recent_cancellations": recent_cancelled_data,
                "revenue_chart_data": chart_data,
            }
        )
