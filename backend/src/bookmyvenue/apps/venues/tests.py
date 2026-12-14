import datetime
import tempfile
from datetime import timedelta
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import OwnerProfile, User
from apps.venues.models import (
    Amenity,
    Venue,
    VenueAmenity,
    VenueBlockedPeriod,
    VenueBookingPolicy,
    VenueCategory,
    VenueFixedSlot,
    VenueImage,
    VenueOperatingHour,
    VenueUnit,
    VenueUnitPricing,
)

TINY_GIF = (
    b"GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04"
    b"\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;"
)


class VenuesSecurityValidationAndFilterTests(APITestCase):
    def setUp(self):
        self.password = "StrongPass@123!"
        self.admin = User.objects.create_superuser(email="admin@venues.com", password=self.password)
        self.owner_a_user = User.objects.create_user(email="ownera@venues.com", password=self.password)
        self.owner_b_user = User.objects.create_user(email="ownerb@venues.com", password=self.password)
        self.unverified_user = User.objects.create_user(email="unverified@venues.com", password=self.password)

        self.owner_a = OwnerProfile.objects.create(
            user=self.owner_a_user,
            business_name="Owner A Co",
            owner_name="Owner A",
            business_email="a@venues.com",
            business_phone="9000000001",
            is_verified=True,
        )
        self.owner_b = OwnerProfile.objects.create(
            user=self.owner_b_user,
            business_name="Owner B Co",
            owner_name="Owner B",
            business_email="b@venues.com",
            business_phone="9000000002",
            is_verified=True,
        )
        self.unverified_owner = OwnerProfile.objects.create(
            user=self.unverified_user,
            business_name="Unverified Co",
            owner_name="Unverified",
            business_email="u@venues.com",
            business_phone="9000000003",
            is_verified=False,
        )

        self.category = VenueCategory.objects.create(name="Convention Hall", slug="convention-hall")
        self.amenity = Amenity.objects.create(name="AC", is_active=True)

        self.venue_a = Venue.objects.create(
            owner=self.owner_a,
            name="Grand Kochi Hall",
            slug="grand-kochi-hall",
            description="Spacious hall",
            status="APPROVED",
            is_active=True,
            address_line_1="Marine Drive",
            city="Kochi",
            district="Ernakulam",
            postal_code="682031",
            latitude=Decimal("9.981600"),
            longitude=Decimal("76.299900"),
            average_rating=Decimal("4.50"),
        )
        self.venue_a.categories.add(self.category)
        VenueAmenity.objects.create(venue=self.venue_a, amenity=self.amenity)

        self.unit_a = VenueUnit.objects.create(
            venue=self.venue_a,
            name="Main Ballroom",
            capacity=300,
            status="ACTIVE",
            is_active=True,
        )
        VenueUnitPricing.objects.create(venue_unit=self.unit_a, base_price=Decimal("5000.00"))
        VenueBookingPolicy.objects.create(
            venue_unit=self.unit_a,
            booking_mode="HOURLY",
            minimum_duration_minutes=60,
            maximum_duration_minutes=240,
            buffer_minutes=0,
            advance_booking_days=90,
        )
        for day in range(7):
            VenueOperatingHour.objects.create(
                venue_unit=self.unit_a,
                day_of_week=day,
                opening_time=datetime.time(9, 0),
                closing_time=datetime.time(21, 0),
                is_closed=False,
            )

    def test_category_admin_crud_and_permissions(self):
        self.client.force_authenticate(user=self.owner_a_user)
        forbidden = self.client.post(
            "/api/venue/category/",
            {"name": "Banquet", "slug": "banquet"},
            format="json",
        )
        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        created = self.client.post(
            "/api/venue/category/",
            {"name": "Banquet", "slug": "banquet"},
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        cat_id = created.data["id"]

        detail = self.client.get(f"/api/venue/category/{cat_id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["slug"], "banquet")

        patched = self.client.patch(
            f"/api/venue/category/{cat_id}/",
            {"description": "Updated"},
            format="json",
        )
        self.assertEqual(patched.status_code, status.HTTP_200_OK)

        deleted = self.client.delete(f"/api/venue/category/{cat_id}/")
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)

    def test_unverified_owner_blocked_and_venue_creation_ignores_admin_fields(self):
        self.client.force_authenticate(user=self.unverified_user)
        blocked = self.client.get("/api/venue/owner/venues/")
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.owner_a_user)
        create_resp = self.client.post(
            "/api/venue/owner/venues/",
            {
                "name": "Owner Created Venue",
                "slug": "owner-created-venue",
                "description": "Nice place",
                "address_line_1": "Street 1",
                "city": "Kochi",
                "district": "Ernakulam",
                "postal_code": "682001",
                "categories": [str(self.category.id)],
                "amenities": [str(self.amenity.id)],
                "status": "APPROVED",
                "is_featured": True,
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        venue = Venue.objects.get(slug="owner-created-venue")
        self.assertEqual(venue.status, "PENDING")
        self.assertFalse(venue.is_featured)

    def test_child_idor_protections_and_fixed_slot_scoping(self):
        slot_a = VenueFixedSlot.objects.create(
            venue_unit=self.unit_a,
            start_time=datetime.time(10, 0),
            end_time=datetime.time(14, 0),
        )

        # Owner B cannot list or access Owner A's fixed slots or create children under Owner A's venue/unit
        self.client.force_authenticate(user=self.owner_b_user)
        slots_resp = self.client.get(f"/api/venue/owner/fixed-slots/?venue_unit={self.unit_a.id}")
        self.assertEqual(slots_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(slots_resp.data), 0)

        slot_detail = self.client.get(f"/api/venue/owner/fixed-slots/{slot_a.id}/")
        self.assertEqual(slot_detail.status_code, status.HTTP_404_NOT_FOUND)

        unit_idor = self.client.post(
            "/api/venue/owner/units/",
            {"venue": str(self.venue_a.id), "name": "Hijack Unit", "capacity": 100},
            format="json",
        )
        self.assertIn(unit_idor.status_code, (status.HTTP_400_BAD_REQUEST, status.HTTP_403_FORBIDDEN))

        rule_idor = self.client.post(
            "/api/venue/owner/rules/",
            {"venue": str(self.venue_a.id), "title": "Hijack", "description": "Nope"},
            format="json",
        )
        self.assertIn(rule_idor.status_code, (status.HTTP_400_BAD_REQUEST, status.HTTP_403_FORBIDDEN))

        bp_idor = self.client.post(
            "/api/venue/owner/blocked-periods/",
            {
                "venue_unit": str(self.unit_a.id),
                "start_datetime": "2027-01-10T10:00:00+05:30",
                "end_datetime": "2027-01-10T12:00:00+05:30",
            },
            format="json",
        )
        self.assertIn(bp_idor.status_code, (status.HTTP_400_BAD_REQUEST, status.HTTP_403_FORBIDDEN))

    def test_single_cover_image_enforcement(self):
        self.client.force_authenticate(user=self.owner_a_user)
        img1 = SimpleUploadedFile("one.gif", TINY_GIF, content_type="image/gif")
        img2 = SimpleUploadedFile("two.gif", TINY_GIF, content_type="image/gif")

        with tempfile.TemporaryDirectory() as tmp_media, override_settings(MEDIA_ROOT=tmp_media):
            r1 = self.client.post(
                "/api/venue/owner/images/",
                {"venue": str(self.venue_a.id), "image": img1, "is_cover": True},
                format="multipart",
            )
            self.assertEqual(r1.status_code, status.HTTP_201_CREATED)

            r2 = self.client.post(
                "/api/venue/owner/images/",
                {"venue": str(self.venue_a.id), "image": img2, "is_cover": False},
                format="multipart",
            )
            self.assertEqual(r2.status_code, status.HTTP_201_CREATED)

            patch_r = self.client.patch(
                f"/api/venue/owner/images/{r2.data['id']}/",
                {"is_cover": True},
                format="json",
            )
            self.assertEqual(patch_r.status_code, status.HTTP_200_OK)
            self.assertFalse(VenueImage.objects.get(id=r1.data["id"]).is_cover)
            self.assertTrue(VenueImage.objects.get(id=r2.data["id"]).is_cover)

    def test_model_clean_validations(self):
        policy = VenueBookingPolicy.objects.get(venue_unit=self.unit_a)
        policy.save()
        policy.refresh_from_db()
        # HOURLY preserves min/max duration instead of clearing to None
        self.assertEqual(policy.minimum_duration_minutes, 60)
        self.assertEqual(policy.maximum_duration_minutes, 240)

        bad_pricing = VenueUnitPricing(
            venue_unit=VenueUnit.objects.create(venue=self.venue_a, name="U2", capacity=50),
            base_price=Decimal("1000.00"),
            advance_payment_percentage=150,
        )
        with self.assertRaises(ValidationError):
            bad_pricing.full_clean()

        midnight_oh = VenueOperatingHour(
            venue_unit=bad_pricing.venue_unit,
            day_of_week=0,
            opening_time=datetime.time(22, 0),
            closing_time=datetime.time(0, 0),
            is_closed=False,
        )
        midnight_oh.full_clean()

    def test_public_filters_availability_blocked_and_nearby(self):
        target_day = timezone.localdate() + timedelta(days=3)

        # Should appear on public search
        ok_resp = self.client.get(
            f"/api/venue/?categories={self.category.id}&available_date={target_day.isoformat()}&lat=9.98&lng=76.30&radius=10"
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_200_OK)
        results = ok_resp.data["results"] if isinstance(ok_resp.data, dict) else ok_resp.data
        self.assertEqual(len(results), 1)

        # Invalid nearby radius <= 0 safely returns empty results rather than crashing math functions
        bad_radius = self.client.get("/api/venue/?lat=9.98&lng=76.30&radius=0")
        self.assertEqual(bad_radius.status_code, status.HTTP_200_OK)
        bad_results = bad_radius.data["results"] if isinstance(bad_radius.data, dict) else bad_radius.data
        self.assertEqual(len(bad_results), 0)

        # Full-day blocked period hides the venue from available_date filter
        VenueBlockedPeriod.objects.create(
            venue_unit=self.unit_a,
            start_datetime=timezone.make_aware(datetime.datetime.combine(target_day, datetime.time(8, 0))),
            end_datetime=timezone.make_aware(datetime.datetime.combine(target_day, datetime.time(22, 0))),
            reason="Private maintenance",
        )
        blocked_resp = self.client.get(f"/api/venue/?available_date={target_day.isoformat()}")
        self.assertEqual(blocked_resp.status_code, status.HTTP_200_OK)
        blocked_results = blocked_resp.data["results"] if isinstance(blocked_resp.data, dict) else blocked_resp.data
        self.assertEqual(len(blocked_results), 0)

        # Inactive venue returns 404 on detail endpoint
        self.venue_a.is_active = False
        self.venue_a.save(update_fields=["is_active"])
        detail_resp = self.client.get(f"/api/venue/{self.venue_a.id}/")
        self.assertEqual(detail_resp.status_code, status.HTTP_404_NOT_FOUND)
