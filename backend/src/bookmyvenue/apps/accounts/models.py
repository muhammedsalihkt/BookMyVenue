import uuid

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin, BaseUserManager
from django.db import models
from django.utils import timezone
from bookmyvenue.image_utils import (
    DOCUMENT_IMAGE_MAX_DIMENSION,
    DOCUMENT_WEBP_QUALITY,
    PROFILE_MAX_DIMENSION,
    optimize_uncommitted_field_file,
)


class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("The Email field is required.")
        email = self.normalize_email(email)
        extra_fields.setdefault("is_active", True)

        user = self.model(email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_email_verified", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")

        return self.create_user(email=email, password=password, **extra_fields)


class TimeStampedModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class User(AbstractBaseUser, PermissionsMixin, TimeStampedModel):
    email = models.EmailField(unique=True)
    phone_number = models.CharField(max_length=15, unique=True, null=True, blank=True)
    first_name = models.CharField(max_length=100, blank=True)
    last_name = models.CharField(max_length=100, blank=True)

    is_email_verified = models.BooleanField(default=False)
    is_phone_verified = models.BooleanField(default=False)

    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)

    last_login = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    class Meta:
        db_table = "users"
        indexes = [
            models.Index(fields=["email"]),
            models.Index(fields=["phone_number"]),
        ]

    def __str__(self):
        return self.email

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip()


class CustomerProfile(TimeStampedModel):
    GENDER_CHOICES = (
        ("MALE", "Male"),
        ("FEMALE", "Female"),
        ("OTHER", "Other"),
        ("PREFER_NOT_TO_SAY", "Prefer not to say"),
    )

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="customer_profile",
    )
    profile_image = models.ImageField(upload_to="customers/profiles/", null=True, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=20, choices=GENDER_CHOICES, blank=True)
    default_city = models.CharField(max_length=100, blank=True)
    default_district = models.CharField(max_length=100, blank=True)

    class Meta:
        db_table = "customer_profiles"

    def __str__(self):
        return f"CustomerProfile({self.user.email})"

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        if update_fields is None or "profile_image" in update_fields:
            optimize_uncommitted_field_file(
                self, "profile_image", max_dimension=PROFILE_MAX_DIMENSION
            )
        super().save(*args, **kwargs)


class OwnerApplication(TimeStampedModel):
    STATUS_CHOICES = (
        ("PENDING", "Pending"),
        ("UNDER_REVIEW", "Under Review"),
        ("APPROVED", "Approved"),
        ("REJECTED", "Rejected"),
    )

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="owner_application",
    )
    verification_document = models.FileField(
    upload_to="owner_documents/",
    null=True,
    blank=True
    )
    business_name = models.CharField(max_length=255)
    owner_name = models.CharField(max_length=255)
    business_email = models.EmailField()
    business_phone = models.CharField(max_length=15)
    gst_number = models.CharField(max_length=30, blank=True, null=True)
    pan_number = models.CharField(max_length=20, blank=True, null=True)
    business_type = models.CharField(max_length=100, blank=True, null=True)
    description = models.TextField(blank=True)

    address_line_1 = models.CharField(max_length=255)
    address_line_2 = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=100)
    state = models.CharField(max_length=100)
    country = models.CharField(max_length=100, default="India")
    postal_code = models.CharField(max_length=20)

    application_status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="PENDING",
    )
    submitted_at = models.DateTimeField(default=timezone.now)
    reviewed_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_owner_applications",
    )
    rejection_reason = models.TextField(blank=True)

    class Meta:
        db_table = "owner_applications"
        indexes = [
            models.Index(fields=["application_status"]),
            models.Index(fields=["city"]),
            models.Index(fields=["business_name"]),
        ]

    def __str__(self):
        return f"{self.business_name} - {self.user.email}"

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        if update_fields is None or "verification_document" in update_fields:
            optimize_uncommitted_field_file(
                self,
                "verification_document",
                max_dimension=DOCUMENT_IMAGE_MAX_DIMENSION,
                quality=DOCUMENT_WEBP_QUALITY,
                allow_pdf=True,
            )
        super().save(*args, **kwargs)



class OwnerProfile(TimeStampedModel):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="owner_profile",
    )
    application = models.OneToOneField(
        OwnerApplication,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="owner_profile",
    )
    business_name = models.CharField(max_length=255)
    owner_name = models.CharField(max_length=255)
    business_email = models.EmailField()
    business_phone = models.CharField(max_length=15)
    gst_number = models.CharField(max_length=30,null=True, blank=True)
    pan_number = models.CharField(max_length=20,null=True, blank=True)
    bio = models.TextField(blank=True,null=True)
    profile_image = models.ImageField(upload_to="owners/profiles/", null=True, blank=True)

    is_verified = models.BooleanField(default=False)
    verified_at = models.DateTimeField(null=True, blank=True)
    verified_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="verified_owner_profiles",
    )

    class Meta:
        db_table = "owner_profiles"
        indexes = [
            models.Index(fields=["is_verified"]),
            models.Index(fields=["business_name"]),
        ]

    def __str__(self):
        return f"{self.business_name} - {self.user.email}"

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        if update_fields is None or "profile_image" in update_fields:
            optimize_uncommitted_field_file(
                self, "profile_image", max_dimension=PROFILE_MAX_DIMENSION
            )
        super().save(*args, **kwargs)


class EmailVerificationToken(TimeStampedModel):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="email_verification_tokens",
    )
    token = models.CharField(max_length=255, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    is_used = models.BooleanField(default=False)

    class Meta:
        db_table = "email_verification_tokens"
        indexes = [
            models.Index(fields=["token"]),
            models.Index(fields=["expires_at"]),
        ]

    def __str__(self):
        return f"EmailVerificationToken({self.user.email})"


class PasswordResetToken(TimeStampedModel):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="password_reset_tokens",
    )
    token = models.CharField(max_length=255, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    is_used = models.BooleanField(default=False)

    class Meta:
        db_table = "password_reset_tokens"
        indexes = [
            models.Index(fields=["token"]),
            models.Index(fields=["expires_at"]),
        ]

    def __str__(self):
        return f"PasswordResetToken({self.user.email})"


class LoginActivity(TimeStampedModel):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="login_activities",
    )
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.TextField(blank=True)
    login_success = models.BooleanField(default=False)
    login_at = models.DateTimeField(default=timezone.now)
    logout_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "login_activities"
        indexes = [
            models.Index(fields=["login_success"]),
            models.Index(fields=["login_at"]),
        ]

    def __str__(self):
        return f"{self.user.email} - {self.login_at}"


class UserAddress(TimeStampedModel):
    LABEL_CHOICES = (
        ("HOME", "Home"),
        ("WORK", "Work"),
        ("OTHER", "Other"),
    )

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="addresses",
    )
    label = models.CharField(max_length=20, choices=LABEL_CHOICES, default="HOME")
    address_line_1 = models.CharField(max_length=255)
    address_line_2 = models.CharField(max_length=255, blank=True)
    city = models.CharField(max_length=100)
    state = models.CharField(max_length=100)
    country = models.CharField(max_length=100, default="India")
    postal_code = models.CharField(max_length=20)
    is_default = models.BooleanField(default=False)

    class Meta:
        db_table = "user_addresses"
        indexes = [
            models.Index(fields=["label"]),
            models.Index(fields=["is_default"]),
        ]

    def __str__(self):
        return f"{self.user.email} - {self.label}"