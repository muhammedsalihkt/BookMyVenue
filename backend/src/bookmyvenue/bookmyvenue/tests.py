from unittest.mock import patch

from botocore.config import Config
from django.test import SimpleTestCase, override_settings
from storages.backends.s3 import S3Storage

from apps.bookings.gateways.razorpay_client import RazorpayClient
from apps.venues.models import VenueCategory


class DeploymentReadinessTests(SimpleTestCase):
    def test_health_check_returns_ok(self):
        response = self.client.get("/health/")
        self.assertEqual(response.status_code, 200)
        self.assertJSONEqual(response.content, {"status": "ok"})

    @override_settings(
        SECURE_SSL_REDIRECT=True,
        SECURE_REDIRECT_EXEMPT=[r"^health/$"],
    )
    def test_health_check_exempt_from_ssl_redirect(self):
        response = self.client.get("/health/")
        self.assertEqual(response.status_code, 200)
        self.assertJSONEqual(response.content, {"status": "ok"})

    def test_razorpay_client_requires_credentials(self):
        previous_client = RazorpayClient._client
        RazorpayClient._client = None
        try:
            with override_settings(RAZORPAY_KEY_ID="", RAZORPAY_KEY_SECRET=""):
                with self.assertRaises(ValueError):
                    RazorpayClient.get_client()
        finally:
            RazorpayClient._client = previous_client

    def test_razorpay_client_initializes_with_credentials(self):
        previous_client = RazorpayClient._client
        RazorpayClient._client = None
        try:
            with override_settings(
                RAZORPAY_KEY_ID="rzp_test_key",
                RAZORPAY_KEY_SECRET="rzp_test_secret",
            ):
                client = RazorpayClient.get_client()
                self.assertEqual(client.auth, ("rzp_test_key", "rzp_test_secret"))
        finally:
            RazorpayClient._client = previous_client

    def test_s3_storage_accepts_backblaze_b2_config(self):
        storage = S3Storage(
            bucket_name="test-bucket",
            access_key="test-key",
            secret_key="test-secret",
            endpoint_url="https://s3.us-west-004.backblazeb2.com",
            region_name="us-west-004",
            default_acl=None,
            querystring_auth=True,
            querystring_expire=3600,
            file_overwrite=False,
            client_config=Config(
                signature_version="s3v4",
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
        )
        self.assertEqual(storage.bucket_name, "test-bucket")
        self.assertTrue(storage.querystring_auth)
        self.assertIsNone(storage.default_acl)

    def test_categories_cors_preflight_and_get_without_redirect(self):
        preflight = self.client.options(
            "/api/venue/categories/",
            HTTP_ORIGIN="http://localhost:5173",
            HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization,content-type",
        )
        self.assertEqual(preflight.status_code, 200)
        self.assertEqual(
            preflight.headers.get("Access-Control-Allow-Origin"),
            "http://localhost:5173",
        )

        with patch(
            "apps.venues.views.public.VenueCategoryViewSet.filter_queryset",
            return_value=VenueCategory.objects.none(),
        ):
            response = self.client.get(
                "/api/venue/categories/",
                HTTP_ORIGIN="http://localhost:5173",
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.headers.get("Access-Control-Allow-Origin"),
            "http://localhost:5173",
        )

