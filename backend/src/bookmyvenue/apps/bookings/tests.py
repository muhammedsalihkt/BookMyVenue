import datetime
import uuid
from datetime import timedelta
from decimal import Decimal
from unittest.mock import MagicMock, patch
from zoneinfo import ZoneInfo

from django.db import connection, transaction
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import OwnerProfile, User
from apps.bookings.exceptions import BookingHoldExists, BookingPolicyViolation, InvalidBookingTime
from apps.bookings.models import Booking, BookingUnit, Payment, Refund
from apps.bookings.services.availability_service import AvailabilityService, lock_venue_unit
from apps.bookings.services.booking_hold_service import BookingHoldService
from apps.bookings.services.payment_service import PaymentService
from apps.bookings.services.pricing import calculate_booking_pricing
from apps.venues.models import (
    Venue,
    VenueBlockedPeriod,
    VenueBookingPolicy,
    VenueFixedSlot,
    VenueOperatingHour,
    VenueUnit,
    VenueUnitPricing,
)

LOCMEM_CACHE = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "bookmyvenue-test-cache",
    }
}


@override_settings(CACHES=LOCMEM_CACHE)
class BookingsServicesAndEndpointsTests(APITestCase):
    def setUp(self):
        from django.core.cache import cache

        cache.clear()
        self.password = "StrongPass@123!"
        self.admin = User.objects.create_superuser(email="admin@book.com", password=self.password)
        self.owner_user = User.objects.create_user(email="owner@book.com", password=self.password)
        self.other_owner_user = User.objects.create_user(email="other_owner@book.com", password=self.password)
        self.customer = User.objects.create_user(
            email="cust@book.com",
            password=self.password,
            first_name="John",
            last_name="Doe",
            phone_number=None,
        )
        self.other_customer = User.objects.create_user(
            email="other_cust@book.com",
            password=self.password,
            first_name="Evil",
            last_name="User",
        )

        self.owner = OwnerProfile.objects.create(
            user=self.owner_user,
            business_name="Venue Biz",
            owner_name="Owner Name",
            business_email="owner@book.com",
            business_phone="9876543210",
            is_verified=True,
        )
        self.other_owner = OwnerProfile.objects.create(
            user=self.other_owner_user,
            business_name="Other Biz",
            owner_name="Other Owner",
            business_email="other@book.com",
            business_phone="9876543211",
            is_verified=True,
        )

        self.venue = Venue.objects.create(
            owner=self.owner,
            name="Test Event Center",
            slug="test-event-center",
            description="Awesome place",
            status="APPROVED",
            is_active=True,
            address_line_1="1 Main St",
            city="Kochi",
            district="Ernakulam",
            postal_code="682001",
            timezone="Asia/Kolkata",
        )

        # Hourly unit with late night 22:00-00:00 support
        self.hourly_unit = VenueUnit.objects.create(
            venue=self.venue,
            name="Studio A",
            capacity=40,
            status="ACTIVE",
            is_active=True,
        )
        VenueUnitPricing.objects.create(
            venue_unit=self.hourly_unit,
            base_price=Decimal("1000.00"),
            security_deposit=Decimal("200.00"),
            advance_payment_percentage=25,
        )
        VenueBookingPolicy.objects.create(
            venue_unit=self.hourly_unit,
            booking_mode="HOURLY",
            minimum_duration_minutes=60,
            maximum_duration_minutes=240,
            buffer_minutes=30,
            advance_booking_days=60,
        )
        for day in range(7):
            VenueOperatingHour.objects.create(
                venue_unit=self.hourly_unit,
                day_of_week=day,
                opening_time=datetime.time(9, 0),
                closing_time=datetime.time(0, 0),
                is_closed=False,
            )

        # Fixed slot unit
        self.fixed_unit = VenueUnit.objects.create(
            venue=self.venue,
            name="Fixed Hall",
            capacity=120,
            status="ACTIVE",
            is_active=True,
        )
        VenueUnitPricing.objects.create(
            venue_unit=self.fixed_unit,
            base_price=Decimal("4000.00"),
            security_deposit=Decimal("0.00"),
            advance_payment_percentage=50,
        )
        VenueBookingPolicy.objects.create(
            venue_unit=self.fixed_unit,
            booking_mode="FIXED_SLOT",
            buffer_minutes=0,
            advance_booking_days=60,
        )
        for day in range(7):
            VenueOperatingHour.objects.create(
                venue_unit=self.fixed_unit,
                day_of_week=day,
                opening_time=datetime.time(8, 0),
                closing_time=datetime.time(22, 0),
                is_closed=False,
            )
        self.morning_slot = VenueFixedSlot.objects.create(
            venue_unit=self.fixed_unit,
            start_time=datetime.time(10, 0),
            end_time=datetime.time(14, 0),
            is_active=True,
        )

        self.ist = ZoneInfo("Asia/Kolkata")
        self.future_date = timezone.now().astimezone(self.ist).date() + timedelta(days=5)

    def _ist_dt(self, d, t):
        return datetime.datetime.combine(d, t, tzinfo=self.ist)

    def test_pricing_calculation_for_hourly_and_fixed_slot(self):
        # 90 minutes = three 30-min blocks at 1000/block = 3000.00 + 200.00 deposit = 3200.00; 25% advance = 800.00
        start = self._ist_dt(self.future_date, datetime.time(10, 0))
        end = self._ist_dt(self.future_date, datetime.time(11, 30))
        pricing = calculate_booking_pricing(self.hourly_unit, start, end)
        self.assertEqual(pricing["duration_minutes"], 90)
        self.assertEqual(pricing["total_amount"], Decimal("3200.00"))
        self.assertEqual(pricing["advance_amount"], Decimal("800.00"))
        self.assertEqual(pricing["remaining_amount"], Decimal("2400.00"))

    def test_availability_midnight_buffer_and_hold_conflict_raise_proper_exceptions(self):
        # Midnight end-time on same closing day should succeed (22:00 -> next day 00:00)
        late_start = self._ist_dt(self.future_date, datetime.time(22, 0))
        midnight_end = self._ist_dt(self.future_date + timedelta(days=1), datetime.time(0, 0))
        self.assertTrue(AvailabilityService.check_availability(self.hourly_unit, late_start, midnight_end))

        # Inverted datetimes raise InvalidBookingTime
        with self.assertRaises(InvalidBookingTime):
            AvailabilityService.check_availability(
                self.hourly_unit,
                self._ist_dt(self.future_date, datetime.time(12, 0)),
                self._ist_dt(self.future_date, datetime.time(11, 0)),
            )

        # Below minimum duration rejected cleanly with BookingPolicyViolation
        with self.assertRaises(BookingPolicyViolation):
            AvailabilityService.check_availability(
                self.hourly_unit,
                self._ist_dt(self.future_date, datetime.time(10, 0)),
                self._ist_dt(self.future_date, datetime.time(10, 30)),
            )

        # Create hold 12:00 - 14:00; 14:15 - 15:15 falls inside 30 min buffer -> raises BookingHoldExists (not returned!)
        hold = BookingHoldService.create_hold(
            customer=self.customer,
            venue_unit=self.hourly_unit,
            start_datetime=self._ist_dt(self.future_date, datetime.time(12, 0)),
            end_datetime=self._ist_dt(self.future_date, datetime.time(14, 0)),
        )
        with self.assertRaises(BookingHoldExists):
            AvailabilityService.check_availability(
                self.hourly_unit,
                self._ist_dt(self.future_date, datetime.time(14, 15)),
                self._ist_dt(self.future_date, datetime.time(15, 15)),
            )

        # Release hold removes both hold and buffer lock in cache
        BookingHoldService.release_hold(hold)
        self.assertTrue(
            AvailabilityService.check_availability(
                self.hourly_unit,
                self._ist_dt(self.future_date, datetime.time(14, 15)),
                self._ist_dt(self.future_date, datetime.time(15, 15)),
            )
        )

    def test_calendar_and_bulk_calendar_endpoints(self):
        # Add hold on 10:00 - 11:00 and check calendar reflects it (including 30m buffer -> 11:00 slot blocked)
        BookingHoldService.create_hold(
            customer=self.customer,
            venue_unit=self.hourly_unit,
            start_datetime=self._ist_dt(self.future_date, datetime.time(10, 0)),
            end_datetime=self._ist_dt(self.future_date, datetime.time(11, 0)),
        )
        cal_resp = self.client.get(
            f"/api/booking/calendar/?venue_unit={self.hourly_unit.id}&date={self.future_date.isoformat()}"
        )
        self.assertEqual(cal_resp.status_code, status.HTTP_200_OK)
        slots_by_start = {s["start"]: s for s in cal_resp.data["slots"]}
        self.assertFalse(slots_by_start["10:00"]["available"])
        self.assertFalse(slots_by_start["11:00"]["available"])
        self.assertTrue(slots_by_start["12:00"]["available"])

        # Bulk range > 120 days rejected with 400
        too_long_end = (self.future_date + timedelta(days=150)).isoformat()
        bad_bulk = self.client.get(
            f"/api/booking/calendar/bulk/?venue_unit={self.fixed_unit.id}&start_date={self.future_date.isoformat()}&end_date={too_long_end}"
        )
        self.assertEqual(bad_bulk.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("apps.bookings.services.payment_service.RazorpayClient.get_client")
    def test_payment_order_verification_ownership_and_fixed_slot_booking_creation(self, mock_get_client):
        mock_rzp = MagicMock()
        mock_get_client.return_value = mock_rzp
        mock_rzp.order.create.return_value = {"id": "order_test_123"}
        mock_rzp.utility.verify_payment_signature.return_value = None

        self.client.force_authenticate(user=self.customer)
        start_dt = self._ist_dt(self.future_date, datetime.time(10, 0))
        end_dt = self._ist_dt(self.future_date, datetime.time(14, 0))

        hold_resp = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.fixed_unit.id),
                "start_datetime": start_dt.isoformat(),
                "end_datetime": end_dt.isoformat(),
            },
            format="json",
        )
        self.assertEqual(hold_resp.status_code, status.HTTP_201_CREATED)
        hold_id = hold_resp.data["booking_hold_id"]

        order_resp = self.client.post(
            "/api/booking/payment/create-order/",
            {"booking_hold_id": hold_id},
            format="json",
        )
        self.assertEqual(order_resp.status_code, status.HTTP_201_CREATED)
        payment_id = order_resp.data["payment_id"]

        # Another customer attempting to verify using victim's payment_id/hold_id is rejected
        self.client.force_authenticate(user=self.other_customer)
        hijack_resp = self.client.post(
            "/api/booking/payment/verify/",
            {
                "payment_id": payment_id,
                "booking_hold_id": hold_id,
                "razorpay_order_id": "order_test_123",
                "razorpay_payment_id": "pay_hijack_1",
                "razorpay_signature": "sig_1",
            },
            format="json",
        )
        self.assertIn(hijack_resp.status_code, (status.HTTP_400_BAD_REQUEST, status.HTTP_403_FORBIDDEN))
        self.assertEqual(Booking.objects.count(), 0)

        # Genuine customer verifies payment -> Booking created with FIXED_SLOT type and empty phone handled
        self.client.force_authenticate(user=self.customer)
        verify_resp = self.client.post(
            "/api/booking/payment/verify/",
            {
                "payment_id": payment_id,
                "booking_hold_id": hold_id,
                "razorpay_order_id": "order_test_123",
                "razorpay_payment_id": "pay_valid_1",
                "razorpay_signature": "sig_valid_1",
            },
            format="json",
        )
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)
        booking = Booking.objects.get(id=verify_resp.data["id"])
        self.assertEqual(booking.status, "CONFIRMED")
        self.assertEqual(booking.booking_type, "FIXED_SLOT")
        self.assertEqual(booking.customer_phone, "")
        self.assertEqual(booking.booking_date, self.future_date)

        # Owner reschedule, filtering, dashboard stats, and admin detail
        self.client.force_authenticate(user=self.other_owner_user)
        other_owner_res = self.client.get(f"/api/booking/owner/bookings/{booking.id}/")
        self.assertEqual(other_owner_res.status_code, status.HTTP_404_NOT_FOUND)

        self.client.force_authenticate(user=self.owner_user)
        new_date = self.future_date + timedelta(days=1)
        resched = self.client.patch(
            f"/api/booking/owner/bookings/{booking.id}/reschedule/",
            {
                "start_datetime": self._ist_dt(new_date, datetime.time(10, 0)).isoformat(),
                "end_datetime": self._ist_dt(new_date, datetime.time(14, 0)).isoformat(),
            },
            format="json",
        )
        self.assertEqual(resched.status_code, status.HTTP_200_OK)
        booking.refresh_from_db()
        self.assertEqual(booking.booking_date, new_date)

        list_resp = self.client.get(f"/api/booking/owner/bookings/?venue={self.venue.id}")
        self.assertEqual(list_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_resp.data), 1)

        stats_resp = self.client.get("/api/booking/owner/dashboard-stats/")
        self.assertEqual(stats_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(stats_resp.data["kpis"]["cancelled_this_month"], 0)

        self.client.force_authenticate(user=self.admin)
        admin_detail = self.client.get(f"/api/booking/admin/bookings/{booking.id}/")
        self.assertEqual(admin_detail.status_code, status.HTTP_200_OK)

        # Customer cannot trigger refund
        self.client.force_authenticate(user=self.customer)
        unauth_refund = self.client.post(
            "/api/booking/payments/refund/",
            {"payment_id": payment_id, "refund_amount": "500.00", "reason": "Unauthorized"},
            format="json",
        )
        self.assertEqual(unauth_refund.status_code, status.HTTP_403_FORBIDDEN)

        # Partial refund keeps status SUCCESS until full amount refunded
        self.client.force_authenticate(user=self.admin)
        mock_rzp.payment.refund.return_value = {"id": "rfnd_1"}
        partial_resp = self.client.post(
            "/api/booking/payments/refund/",
            {
                "payment_id": payment_id,
                "refund_amount": "500.00",
                "reason": "Partial adjustment",
            },
            format="json",
        )
        self.assertEqual(partial_resp.status_code, status.HTTP_201_CREATED)
        payment = Payment.objects.get(id=payment_id)
        self.assertEqual(payment.status, "SUCCESS")
        self.assertEqual(Refund.objects.filter(payment=payment, status="SUCCESS").count(), 1)

        # Completing remaining refund marks payment and booking REFUNDED
        mock_rzp.payment.refund.return_value = {"id": "rfnd_2"}
        full_resp = self.client.post(
            "/api/booking/payments/refund/",
            {
                "payment_id": payment_id,
                "refund_amount": "1500.00",
                "reason": "Full remainder",
            },
            format="json",
        )
        self.assertEqual(full_resp.status_code, status.HTTP_201_CREATED)
        payment.refresh_from_db()
        booking.refresh_from_db()
        self.assertEqual(payment.status, "REFUNDED")
        self.assertEqual(booking.status, "REFUNDED")

    def test_lock_venue_unit_and_hold_creation_avoid_outer_join_for_update(self):
        # PostgreSQL rejects SELECT ... FOR UPDATE on the nullable side of an OUTER JOIN.
        with transaction.atomic():
            with CaptureQueriesContext(connection) as ctx:
                locked = lock_venue_unit(self.hourly_unit.id)
                _ = locked.venue.timezone
                _ = locked.pricing.base_price
                _ = locked.booking_policy.booking_mode

        self.assertEqual(len(ctx), 2)
        self.assertNotIn("OUTER JOIN", ctx[0]["sql"].upper())

        # Verify HOURLY create-hold endpoint works cleanly with timezone-aware ISO timestamps
        self.client.force_authenticate(user=self.customer)
        start_dt = self._ist_dt(self.future_date, datetime.time(10, 0))
        end_dt = self._ist_dt(self.future_date, datetime.time(12, 0))
        resp = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.hourly_unit.id),
                "start_datetime": start_dt.isoformat(),
                "end_datetime": end_dt.isoformat(),
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertIn("booking_hold_id", resp.data)
