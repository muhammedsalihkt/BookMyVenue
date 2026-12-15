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

    def test_release_hold_and_same_customer_hold_replacement(self):
        self.client.force_authenticate(user=self.customer)
        start_dt = self._ist_dt(self.future_date, datetime.time(10, 0))
        end_dt = self._ist_dt(self.future_date, datetime.time(12, 0))

        h1 = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.hourly_unit.id),
                "start_datetime": start_dt.isoformat(),
                "end_datetime": end_dt.isoformat(),
            },
            format="json",
        )
        self.assertEqual(h1.status_code, status.HTTP_201_CREATED)
        hold_id_1 = h1.data["booking_hold_id"]

        # Another user cannot release this customer's hold
        self.client.force_authenticate(user=self.other_customer)
        forbid = self.client.post(
            "/api/booking/release-hold/",
            {"booking_hold_id": hold_id_1},
            format="json",
        )
        self.assertEqual(forbid.status_code, status.HTTP_403_FORBIDDEN)

        # Same customer re-holding overlapping slot replaces old unpaid hold cleanly
        self.client.force_authenticate(user=self.customer)
        h2 = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.hourly_unit.id),
                "start_datetime": start_dt.isoformat(),
                "end_datetime": end_dt.isoformat(),
            },
            format="json",
        )
        self.assertEqual(h2.status_code, status.HTTP_201_CREATED)
        hold_id_2 = h2.data["booking_hold_id"]
        self.assertNotEqual(hold_id_1, hold_id_2)
        self.assertIsNone(BookingHoldService.get_hold(hold_id_1))

        # Releasing hold frees the slot for another customer immediately
        rel = self.client.post(
            "/api/booking/release-hold/",
            {"booking_hold_id": hold_id_2},
            format="json",
        )
        self.assertEqual(rel.status_code, status.HTTP_200_OK)
        self.client.force_authenticate(user=self.other_customer)
        h3 = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.hourly_unit.id),
                "start_datetime": start_dt.isoformat(),
                "end_datetime": end_dt.isoformat(),
            },
            format="json",
        )
        self.assertEqual(h3.status_code, status.HTTP_201_CREATED)

    @patch("apps.bookings.services.payment_service.RazorpayClient.get_client")
    def test_verify_payment_idempotency_and_expired_hold_recovery(self, mock_get_client):
        from django.core.cache import cache

        mock_rzp = MagicMock()
        mock_get_client.return_value = mock_rzp
        mock_rzp.order.create.side_effect = [{"id": "order_idem_1"}, {"id": "order_rec_2"}]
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
        hold_id = hold_resp.data["booking_hold_id"]
        order_resp = self.client.post(
            "/api/booking/payment/create-order/",
            {"booking_hold_id": hold_id},
            format="json",
        )
        payment_id = order_resp.data["payment_id"]

        payload = {
            "payment_id": payment_id,
            "booking_hold_id": hold_id,
            "razorpay_order_id": "order_idem_1",
            "razorpay_payment_id": "pay_idem_1",
            "razorpay_signature": "sig_idem_1",
        }
        v1 = self.client.post("/api/booking/payment/verify/", payload, format="json")
        self.assertEqual(v1.status_code, status.HTTP_200_OK)

        # Retrying verification after hold was released returns the existing booking idempotently
        v2 = self.client.post("/api/booking/payment/verify/", payload, format="json")
        self.assertEqual(v2.status_code, status.HTTP_200_OK)
        self.assertEqual(v1.data["id"], v2.data["id"])

        # Expired hold after Razorpay payment still preserves SUCCESS payment if slot is lost
        next_day = self.future_date + timedelta(days=2)
        h_rec = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.fixed_unit.id),
                "start_datetime": self._ist_dt(next_day, datetime.time(10, 0)).isoformat(),
                "end_datetime": self._ist_dt(next_day, datetime.time(14, 0)).isoformat(),
            },
            format="json",
        )
        rec_hold_id = h_rec.data["booking_hold_id"]
        rec_order = self.client.post(
            "/api/booking/payment/create-order/",
            {"booking_hold_id": rec_hold_id},
            format="json",
        )
        rec_payment_id = rec_order.data["payment_id"]

        # Simulate hold TTL expiry and another user booking the slot in the meantime
        BookingHoldService.release_hold(BookingHoldService.get_hold(rec_hold_id))
        taken_booking = Booking.objects.create(
            booking_number="BMVTAKEN001",
            customer=self.other_customer,
            venue=self.venue,
            booking_type="FIXED_SLOT",
            booking_date=next_day,
            total_amount=Decimal("4000.00"),
            advance_amount=Decimal("2000.00"),
            remaining_amount=Decimal("2000.00"),
            customer_name="Other",
            customer_email="other@book.com",
            customer_phone="",
            status="CONFIRMED",
        )
        BookingUnit.objects.create(
            booking=taken_booking,
            venue_unit=self.fixed_unit,
            start_datetime=self._ist_dt(next_day, datetime.time(10, 0)),
            end_datetime=self._ist_dt(next_day, datetime.time(14, 0)),
            duration_minutes=240,
            unit_price=Decimal("4000.00"),
            subtotal=Decimal("4000.00"),
        )

        conflict_verify = self.client.post(
            "/api/booking/payment/verify/",
            {
                "payment_id": rec_payment_id,
                "booking_hold_id": rec_hold_id,
                "razorpay_order_id": "order_rec_2",
                "razorpay_payment_id": "pay_rec_2",
                "razorpay_signature": "sig_rec_2",
            },
            format="json",
        )
        self.assertEqual(conflict_verify.status_code, status.HTTP_409_CONFLICT)
        rec_payment = Payment.objects.get(id=rec_payment_id)
        self.assertEqual(rec_payment.status, "SUCCESS")
        self.assertIsNotNone(cache.get(f"payment_ctx_{rec_payment_id}"))

    def test_missing_pricing_and_calendar_consistency_and_hourly_reschedule(self):
        # 1. Unit without pricing fails with 400 cleanly instead of 500
        unpriced = VenueUnit.objects.create(
            venue=self.venue, name="Unpriced", capacity=20, status="ACTIVE", is_active=True
        )
        VenueBookingPolicy.objects.create(venue_unit=unpriced, booking_mode="FULL_DAY")
        cal_unpriced = self.client.get(
            f"/api/booking/calendar/?venue_unit={unpriced.id}&date={self.future_date.isoformat()}"
        )
        self.assertEqual(cal_unpriced.status_code, status.HTTP_400_BAD_REQUEST)

        # 2. FULL_DAY calendar respects closed weekdays and ignores buffer_minutes across days
        full_day_unit = VenueUnit.objects.create(
            venue=self.venue, name="Full Day Hall", capacity=200, status="ACTIVE", is_active=True
        )
        VenueUnitPricing.objects.create(venue_unit=full_day_unit, base_price=Decimal("10000.00"))
        VenueBookingPolicy.objects.create(
            venue_unit=full_day_unit, booking_mode="FULL_DAY", buffer_minutes=60
        )
        closed_day = self.future_date + timedelta(days=1)
        for day in range(7):
            VenueOperatingHour.objects.create(
                venue_unit=full_day_unit,
                day_of_week=day,
                opening_time=datetime.time(9, 0),
                closing_time=datetime.time(0, 0),
                is_closed=(day == closed_day.weekday()),
            )

        # Book future_date -> next open day (future_date + 2) should still allow hold even with buffer=60
        b_full = Booking.objects.create(
            booking_number="BMVFULL001",
            customer=self.customer,
            venue=self.venue,
            booking_type="FULL_DAY",
            booking_date=self.future_date,
            total_amount=Decimal("10000.00"),
            advance_amount=Decimal("2000.00"),
            remaining_amount=Decimal("8000.00"),
            customer_name="John",
            customer_email="cust@book.com",
            customer_phone="",
            status="CONFIRMED",
        )
        BookingUnit.objects.create(
            booking=b_full,
            venue_unit=full_day_unit,
            start_datetime=self._ist_dt(self.future_date, datetime.time(9, 0)),
            end_datetime=self._ist_dt(self.future_date + timedelta(days=1), datetime.time(0, 0)),
            duration_minutes=900,
            unit_price=Decimal("10000.00"),
            subtotal=Decimal("10000.00"),
        )
        bulk_resp = self.client.get(
            f"/api/booking/calendar/bulk/?venue_unit={full_day_unit.id}&start_date={self.future_date.isoformat()}&end_date={(self.future_date + timedelta(days=3)).isoformat()}"
        )
        self.assertEqual(bulk_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(bulk_resp.data["statuses"][self.future_date.isoformat()], "booked")
        self.assertEqual(bulk_resp.data["statuses"][closed_day.isoformat()], "booked")
        self.assertEqual(
            bulk_resp.data["statuses"][(self.future_date + timedelta(days=2)).isoformat()],
            "available",
        )

        # 3. FIXED_SLOT calendar hides slots outside operating hours
        VenueFixedSlot.objects.create(
            venue_unit=self.fixed_unit,
            start_time=datetime.time(21, 0),
            end_time=datetime.time(23, 0),
            is_active=True,
        )
        fixed_cal = self.client.get(
            f"/api/booking/calendar/?venue_unit={self.fixed_unit.id}&date={self.future_date.isoformat()}"
        )
        self.assertEqual(fixed_cal.status_code, status.HTTP_200_OK)
        self.assertEqual([s["start"] for s in fixed_cal.data["slots"]], ["10:00"])

        # 4. HOURLY reschedule recalculates totals and blocks reduction below paid advance
        hourly_booking = Booking.objects.create(
            booking_number="BMVHOUR001",
            customer=self.customer,
            venue=self.venue,
            booking_type="HOURLY",
            booking_date=self.future_date,
            total_amount=Decimal("4200.00"),
            advance_amount=Decimal("3100.00"),
            remaining_amount=Decimal("1100.00"),
            customer_name="John",
            customer_email="cust@book.com",
            customer_phone="",
            status="CONFIRMED",
        )
        BookingUnit.objects.create(
            booking=hourly_booking,
            venue_unit=self.hourly_unit,
            start_datetime=self._ist_dt(self.future_date, datetime.time(10, 0)),
            end_datetime=self._ist_dt(self.future_date, datetime.time(12, 0)),
            duration_minutes=120,
            unit_price=Decimal("4000.00"),
            subtotal=Decimal("4000.00"),
        )
        self.client.force_authenticate(user=self.owner_user)
        too_short = self.client.patch(
            f"/api/booking/owner/bookings/{hourly_booking.id}/reschedule/",
            {
                "start_datetime": self._ist_dt(self.future_date + timedelta(days=1), datetime.time(10, 0)).isoformat(),
                "end_datetime": self._ist_dt(self.future_date + timedelta(days=1), datetime.time(11, 0)).isoformat(),
            },
            format="json",
        )
        self.assertEqual(too_short.status_code, status.HTTP_400_BAD_REQUEST)

        longer = self.client.patch(
            f"/api/booking/owner/bookings/{hourly_booking.id}/reschedule/",
            {
                "start_datetime": self._ist_dt(self.future_date + timedelta(days=1), datetime.time(10, 0)).isoformat(),
                "end_datetime": self._ist_dt(self.future_date + timedelta(days=1), datetime.time(13, 0)).isoformat(),
            },
            format="json",
        )
        self.assertEqual(longer.status_code, status.HTTP_200_OK)
        hourly_booking.refresh_from_db()
        # 3 hours = 6 blocks * 1000 + 200 deposit = 6200; remaining = 6200 - 3100 = 3100
        self.assertEqual(hourly_booking.total_amount, Decimal("6200.00"))
        self.assertEqual(hourly_booking.remaining_amount, Decimal("3100.00"))

    @patch("apps.bookings.services.payment_service.RazorpayClient.get_client")
    def test_create_order_idempotency_and_verification_hardening_and_self_hold(self, mock_get_client):
        import razorpay.errors

        mock_rzp = MagicMock()
        mock_get_client.return_value = mock_rzp
        mock_rzp.order.create.return_value = {"id": "order_single_1"}

        self.client.force_authenticate(user=self.customer)
        start_dt = self._ist_dt(self.future_date, datetime.time(10, 0))
        end_dt = self._ist_dt(self.future_date, datetime.time(14, 0))

        h1 = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.fixed_unit.id),
                "start_datetime": start_dt.isoformat(),
                "end_datetime": end_dt.isoformat(),
            },
            format="json",
        )
        hold_id = h1.data["booking_hold_id"]

        # Calling create-order twice on the same hold reuses the existing CREATED Payment & order
        o1 = self.client.post(
            "/api/booking/payment/create-order/",
            {"booking_hold_id": hold_id},
            format="json",
        )
        o2 = self.client.post(
            "/api/booking/payment/create-order/",
            {"booking_hold_id": hold_id},
            format="json",
        )
        self.assertEqual(o1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(o2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(o1.data["payment_id"], o2.data["payment_id"])
        self.assertEqual(o1.data["razorpay_order_id"], o2.data["razorpay_order_id"])
        self.assertEqual(mock_rzp.order.create.call_count, 1)

        payment_id = o1.data["payment_id"]

        # Transient error during verify must NOT permanently mark Payment as FAILED
        mock_rzp.utility.verify_payment_signature.side_effect = RuntimeError("transient error")
        err_resp = self.client.post(
            "/api/booking/payment/verify/",
            {
                "payment_id": payment_id,
                "booking_hold_id": hold_id,
                "razorpay_order_id": "order_single_1",
                "razorpay_payment_id": "pay_single_1",
                "razorpay_signature": "sig_single_1",
            },
            format="json",
        )
        self.assertEqual(err_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Payment.objects.get(id=payment_id).status, "CREATED")

        # Secondary hold by the same customer must not deadlock confirming their paid order
        h2 = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.fixed_unit.id),
                "start_datetime": start_dt.isoformat(),
                "end_datetime": end_dt.isoformat(),
            },
            format="json",
        )
        self.assertEqual(h2.status_code, status.HTTP_201_CREATED)
        hold_id_2 = h2.data["booking_hold_id"]

        mock_rzp.utility.verify_payment_signature.side_effect = None
        mock_rzp.utility.verify_payment_signature.return_value = None
        ok_resp = self.client.post(
            "/api/booking/payment/verify/",
            {
                "payment_id": payment_id,
                "booking_hold_id": hold_id,
                "razorpay_order_id": "order_single_1",
                "razorpay_payment_id": "pay_single_1",
                "razorpay_signature": "sig_single_1",
            },
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        self.assertIsNone(BookingHoldService.get_hold(hold_id_2))

        # SignatureVerificationError DOES mark a CREATED payment as FAILED
        next_day = self.future_date + timedelta(days=3)
        h3 = self.client.post(
            "/api/booking/create-hold/",
            {
                "venue_unit": str(self.fixed_unit.id),
                "start_datetime": self._ist_dt(next_day, datetime.time(10, 0)).isoformat(),
                "end_datetime": self._ist_dt(next_day, datetime.time(14, 0)).isoformat(),
            },
            format="json",
        )
        mock_rzp.order.create.return_value = {"id": "order_bad_sig"}
        o3 = self.client.post(
            "/api/booking/payment/create-order/",
            {"booking_hold_id": h3.data["booking_hold_id"]},
            format="json",
        )
        mock_rzp.utility.verify_payment_signature.side_effect = razorpay.errors.SignatureVerificationError("bad sig")
        bad_sig = self.client.post(
            "/api/booking/payment/verify/",
            {
                "payment_id": o3.data["payment_id"],
                "booking_hold_id": h3.data["booking_hold_id"],
                "razorpay_order_id": "order_bad_sig",
                "razorpay_payment_id": "pay_bad_sig",
                "razorpay_signature": "forged",
            },
            format="json",
        )
        self.assertEqual(bad_sig.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Payment.objects.get(id=o3.data["payment_id"]).status, "FAILED")

    @patch("apps.bookings.services.payment_service.RazorpayClient.get_client")
    def test_double_refund_quota_reservation_and_failed_refund_rollback(self, mock_get_client):
        mock_rzp = MagicMock()
        mock_get_client.return_value = mock_rzp

        booking = Booking.objects.create(
            booking_number="BMVREF001",
            customer=self.customer,
            venue=self.venue,
            booking_type="FIXED_SLOT",
            booking_date=self.future_date,
            total_amount=Decimal("4000.00"),
            advance_amount=Decimal("2000.00"),
            remaining_amount=Decimal("2000.00"),
            customer_name="John",
            customer_email="cust@book.com",
            customer_phone="",
            status="CONFIRMED",
        )
        payment = Payment.objects.create(
            booking=booking,
            customer=self.customer,
            razorpay_order_id="order_ref_1",
            razorpay_payment_id="pay_ref_1",
            amount=Decimal("2000.00"),
            currency="INR",
            status="SUCCESS",
            paid_at=timezone.now(),
        )

        # An active PENDING refund reserves quota so a concurrent refund cannot exceed payment.amount
        pending_refund = Refund.objects.create(
            payment=payment,
            refund_amount=Decimal("1500.00"),
            reason="In-flight partial refund",
            status="PENDING",
        )
        self.client.force_authenticate(user=self.admin)
        over_limit = self.client.post(
            "/api/booking/payments/refund/",
            {"payment_id": str(payment.id), "refund_amount": "1000.00", "reason": "Exceeds quota"},
            format="json",
        )
        self.assertEqual(over_limit.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(mock_rzp.payment.refund.call_count, 0)

        # Clean up simulated in-flight refund and verify failed Razorpay refund transitions to FAILED
        pending_refund.delete()
        mock_rzp.payment.refund.side_effect = RuntimeError("gateway timeout")
        failed_resp = self.client.post(
            "/api/booking/payments/refund/",
            {"payment_id": str(payment.id), "refund_amount": "2000.00", "reason": "Full refund attempt"},
            format="json",
        )
        self.assertEqual(failed_resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Refund.objects.filter(payment=payment, status="FAILED").count(), 1)
        self.assertEqual(Refund.objects.filter(payment=payment, status="PENDING").count(), 0)

        # Subsequent retry succeeds for full amount once failed reservation is released
        mock_rzp.payment.refund.side_effect = None
        mock_rzp.payment.refund.return_value = {"id": "rfnd_ok_1"}
        retry_resp = self.client.post(
            "/api/booking/payments/refund/",
            {"payment_id": str(payment.id), "refund_amount": "2000.00", "reason": "Full refund retry"},
            format="json",
        )
        self.assertEqual(retry_resp.status_code, status.HTTP_201_CREATED)
        payment.refresh_from_db()
        booking.refresh_from_db()
        self.assertEqual(payment.status, "REFUNDED")
        self.assertEqual(booking.status, "REFUNDED")
