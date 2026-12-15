from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import OwnerApplication, OwnerProfile, User


class AccountsSecurityAndFlowTests(APITestCase):
    def setUp(self):
        self.password = "StrongPass@123!"
        self.user = User.objects.create_user(
            email="customer@example.com",
            password=self.password,
            first_name="Alice",
            last_name="Customer",
        )
        self.other_user = User.objects.create_user(
            email="other@example.com",
            password=self.password,
            first_name="Bob",
            last_name="Other",
        )
        self.admin = User.objects.create_superuser(
            email="admin@example.com",
            password=self.password,
            first_name="Admin",
            last_name="User",
        )

    def _valid_application_payload(self):
        return {
            "business_name": "Royal Greens",
            "owner_name": "Alice Customer",
            "business_email": "biz@example.com",
            "business_phone": "9876543210",
            "address_line_1": "12 MG Road",
            "city": "Kochi",
            "state": "Kerala",
            "country": "India",
            "postal_code": "682001",
        }

    def test_register_rejects_weak_password_and_allows_multiple_blank_phones(self):
        weak_resp = self.client.post(
            "/api/auth/register/",
            {
                "email": "weak@example.com",
                "password": "123",
                "first_name": "Weak",
                "last_name": "User",
                "phone_number": "",
            },
            format="json",
        )
        self.assertEqual(weak_resp.status_code, status.HTTP_400_BAD_REQUEST)

        resp1 = self.client.post(
            "/api/auth/register/",
            {
                "email": "blank1@example.com",
                "password": self.password,
                "first_name": "One",
                "last_name": "Blank",
                "phone_number": "",
            },
            format="json",
        )
        self.assertEqual(resp1.status_code, status.HTTP_201_CREATED)

        resp2 = self.client.post(
            "/api/auth/register/",
            {
                "email": "blank2@example.com",
                "password": self.password,
                "first_name": "Two",
                "last_name": "Blank",
                "phone_number": "",
            },
            format="json",
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(User.objects.get(email="blank1@example.com").phone_number)
        self.assertIsNone(User.objects.get(email="blank2@example.com").phone_number)

    def test_logout_enforces_token_ownership(self):
        other_refresh = str(RefreshToken.for_user(self.other_user))
        own_refresh = str(RefreshToken.for_user(self.user))

        self.client.force_authenticate(user=self.user)
        forbidden_resp = self.client.post(
            "/api/auth/logout/",
            {"refresh": other_refresh},
            format="json",
        )
        self.assertEqual(forbidden_resp.status_code, status.HTTP_403_FORBIDDEN)

        ok_resp = self.client.post(
            "/api/auth/logout/",
            {"refresh": own_refresh},
            format="json",
        )
        self.assertEqual(ok_resp.status_code, status.HTTP_205_RESET_CONTENT)

    def test_owner_application_reject_reapply_approve_and_is_verified_permission(self):
        # Submit application as customer
        self.client.force_authenticate(user=self.user)
        apply_resp = self.client.post(
            "/api/auth/owner/apply/",
            self._valid_application_payload(),
            format="json",
        )
        self.assertEqual(apply_resp.status_code, status.HTTP_201_CREATED)
        app_id = OwnerApplication.objects.get(user=self.user).id

        # Non-admin cannot access admin application endpoints
        non_admin_resp = self.client.patch(
            f"/api/auth/admin/owner-applications/{app_id}/approve/",
            format="json",
        )
        self.assertEqual(non_admin_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Admin rejects application
        self.client.force_authenticate(user=self.admin)
        reject_resp = self.client.patch(
            f"/api/auth/admin/owner-applications/{app_id}/reject/",
            {"rejection_reason": "Missing verification document"},
            format="json",
        )
        self.assertEqual(reject_resp.status_code, status.HTTP_200_OK)
        application = OwnerApplication.objects.get(id=app_id)
        self.assertEqual(application.application_status, "REJECTED")
        self.assertEqual(application.reviewed_by, self.admin)
        self.assertIsNotNone(application.reviewed_at)

        # Customer can reapply after rejection
        self.client.force_authenticate(user=self.user)
        reapply_payload = self._valid_application_payload()
        reapply_payload["business_name"] = "Royal Greens Updated"
        reapply_resp = self.client.post(
            "/api/auth/owner/apply/",
            reapply_payload,
            format="json",
        )
        self.assertEqual(reapply_resp.status_code, status.HTTP_200_OK)
        application.refresh_from_db()
        self.assertEqual(application.application_status, "PENDING")
        self.assertEqual(application.business_name, "Royal Greens Updated")

        # Unverified owner profile is blocked by IsOwner
        unverified_profile = OwnerProfile.objects.create(
            user=self.other_user,
            business_name="Unverified Co",
            owner_name="Bob",
            business_email="unverified@example.com",
            business_phone="9999999999",
            is_verified=False,
        )
        self.assertFalse(unverified_profile.is_verified)
        self.client.force_authenticate(user=self.other_user)
        unverified_resp = self.client.get("/api/auth/owner/profile/")
        self.assertEqual(unverified_resp.status_code, status.HTTP_403_FORBIDDEN)

        # Admin approves application -> verified OwnerProfile created with audit fields
        self.client.force_authenticate(user=self.admin)
        approve_resp = self.client.patch(
            f"/api/auth/admin/owner-applications/{app_id}/approve/",
            format="json",
        )
        self.assertEqual(approve_resp.status_code, status.HTTP_200_OK)
        owner_profile = OwnerProfile.objects.get(user=self.user)
        self.assertTrue(owner_profile.is_verified)
        self.assertEqual(owner_profile.verified_by, self.admin)
        self.assertIsNotNone(owner_profile.verified_at)

        # Verified owner can fetch owner profile via JSON API
        self.client.force_authenticate(user=self.user)
        owner_resp = self.client.get("/api/auth/owner/profile/")
        self.assertEqual(owner_resp.status_code, status.HTTP_200_OK)

    def test_customer_profile_update_json_and_change_password(self):
        self.client.force_authenticate(user=self.user)
        patch_resp = self.client.patch(
            "/api/auth/profile/",
            {"first_name": "UpdatedAlice", "default_city": "Kochi"},
            format="json",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, "UpdatedAlice")

        bad_pw = self.client.post(
            "/api/auth/change-password/",
            {"old_password": "wrong-password", "new_password": "NewStrongPass@123!"},
            format="json",
        )
        self.assertEqual(bad_pw.status_code, status.HTTP_400_BAD_REQUEST)

        good_pw = self.client.post(
            "/api/auth/change-password/",
            {"old_password": self.password, "new_password": "NewStrongPass@123!"},
            format="json",
        )
        self.assertEqual(good_pw.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("NewStrongPass@123!"))

    def test_approval_signal_verifies_existing_unverified_owner_and_clear_dob(self):
        app = OwnerApplication.objects.create(
            user=self.other_user,
            **self._valid_application_payload(),
        )
        profile = OwnerProfile.objects.create(
            user=self.other_user,
            business_name="Unverified",
            owner_name="Bob",
            business_email="bob@example.com",
            business_phone="9876543210",
            is_verified=False,
        )
        app.application_status = "APPROVED"
        app.reviewed_by = self.admin
        app.save()

        profile.refresh_from_db()
        self.assertTrue(profile.is_verified)

        # Clearing date_of_birth with empty string sets None
        self.client.force_authenticate(user=self.user)
        set_dob = self.client.patch(
            "/api/auth/profile/",
            {"date_of_birth": "1995-05-10"},
            format="json",
        )
        self.assertEqual(set_dob.status_code, status.HTTP_200_OK)
        clear_dob = self.client.patch(
            "/api/auth/profile/",
            {"date_of_birth": ""},
            format="json",
        )
        self.assertEqual(clear_dob.status_code, status.HTTP_200_OK)
        self.assertIsNone(clear_dob.data["date_of_birth"])
