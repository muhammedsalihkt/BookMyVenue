from io import BytesIO
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from apps.accounts.models import CustomerProfile, OwnerApplication, OwnerProfile, User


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

    def _make_image_upload(self, name, size=(1600, 1200), fmt="PNG", mode="RGBA", content_type="image/png"):
        buf = BytesIO()
        color = (220, 40, 120, 200) if mode == "RGBA" else (220, 40, 120)
        Image.new(mode, size, color).save(buf, format=fmt)
        return SimpleUploadedFile(name, buf.getvalue(), content_type=content_type)

    def test_profile_and_owner_verification_images_convert_to_webp_and_pdfs_pass_through(self):
        with tempfile.TemporaryDirectory() as tmp_media, override_settings(
            MEDIA_ROOT=tmp_media,
            STORAGES={
                "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
                "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
            },
        ):
            # 1. Customer avatar PNG (1600x1200 RGBA) -> resized <= 800 & stored as .webp
            self.client.force_authenticate(user=self.user)
            avatar = self._make_image_upload("avatar.png", size=(1600, 1200), fmt="PNG", mode="RGBA")
            prof_resp = self.client.patch(
                "/api/auth/profile/",
                {"profile_image": avatar},
                format="multipart",
            )
            self.assertEqual(prof_resp.status_code, status.HTTP_200_OK)
            customer_profile = CustomerProfile.objects.get(user=self.user)
            self.assertTrue(customer_profile.profile_image.name.endswith(".webp"))
            with customer_profile.profile_image.open("rb") as f, Image.open(f) as saved_img:
                self.assertEqual(saved_img.format, "WEBP")
                self.assertLessEqual(max(saved_img.size), 800)

            # Unrelated JSON PATCH keeps existing .webp file intact
            saved_name = customer_profile.profile_image.name
            json_patch = self.client.patch(
                "/api/auth/profile/",
                {"default_city": "Calicut"},
                format="json",
            )
            self.assertEqual(json_patch.status_code, status.HTTP_200_OK)
            customer_profile.refresh_from_db()
            self.assertEqual(customer_profile.profile_image.name, saved_name)

            # 2. Owner application image document -> converted to .webp (<= 2000px)
            doc_img = self._make_image_upload(
                "gst_cert.jpg", size=(2400, 1800), fmt="JPEG", mode="RGB", content_type="image/jpeg"
            )
            app_payload = {**self._valid_application_payload(), "verification_document": doc_img}
            app_resp = self.client.post("/api/auth/owner/apply/", app_payload, format="multipart")
            self.assertEqual(app_resp.status_code, status.HTTP_201_CREATED)
            app = OwnerApplication.objects.get(user=self.user)
            self.assertTrue(app.verification_document.name.endswith(".webp"))
            with app.verification_document.open("rb") as f, Image.open(f) as saved_doc:
                self.assertEqual(saved_doc.format, "WEBP")
                self.assertLessEqual(max(saved_doc.size), 2000)

            # 3. Corrupted verification document is rejected
            self.client.force_authenticate(user=self.other_user)
            bad_doc = SimpleUploadedFile("bad.pdf", b"not-a-pdf-or-image", content_type="application/pdf")
            bad_resp = self.client.post(
                "/api/auth/owner/apply/",
                {**self._valid_application_payload(), "verification_document": bad_doc},
                format="multipart",
            )
            self.assertEqual(bad_resp.status_code, status.HTTP_400_BAD_REQUEST)

            # 4. Valid PDF verification document passes through untouched
            pdf_bytes = b"%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"
            pdf_doc = SimpleUploadedFile("business_reg.pdf", pdf_bytes, content_type="application/pdf")
            pdf_resp = self.client.post(
                "/api/auth/owner/apply/",
                {**self._valid_application_payload(), "verification_document": pdf_doc},
                format="multipart",
            )
            self.assertEqual(pdf_resp.status_code, status.HTTP_201_CREATED)
            other_app = OwnerApplication.objects.get(user=self.other_user)
            self.assertTrue(other_app.verification_document.name.endswith(".pdf"))

            # 5. Verified owner profile image -> converted to .webp (<= 800px)
            owner_profile = OwnerProfile.objects.create(
                user=self.other_user,
                business_name="Other Venues",
                owner_name="Bob",
                business_email="bob@example.com",
                business_phone="9876543210",
                is_verified=True,
            )
            owner_img = self._make_image_upload(
                "owner.jpg", size=(1200, 1200), fmt="JPEG", mode="RGB", content_type="image/jpeg"
            )
            owner_resp = self.client.patch(
                "/api/auth/owner/profile/",
                {"profile_image": owner_img},
                format="multipart",
            )
            self.assertEqual(owner_resp.status_code, status.HTTP_200_OK)
            owner_profile.refresh_from_db()
            self.assertTrue(owner_profile.profile_image.name.endswith(".webp"))
            with owner_profile.profile_image.open("rb") as f, Image.open(f) as saved_owner_img:
                self.assertEqual(saved_owner_img.format, "WEBP")
                self.assertLessEqual(max(saved_owner_img.size), 800)
