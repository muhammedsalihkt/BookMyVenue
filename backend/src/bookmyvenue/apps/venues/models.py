import datetime

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from bookmyvenue.image_utils import (
    VENUE_IMAGE_MAX_DIMENSION,
    optimize_uncommitted_field_file,
)

from apps.accounts.models import OwnerProfile, TimeStampedModel

# Create your models here.
class VenueCategory(TimeStampedModel):
    name = models.CharField(
        max_length=100,
        unique=True
    )

    slug = models.SlugField(
        unique=True
    )

    description = models.TextField(
        blank=True
    )

    is_active = models.BooleanField(
        default=True
    )

    class Meta:
        db_table = "venue_categories"

    def __str__(self):
        return f"{self.name}"


class Amenity(TimeStampedModel):
    name = models.CharField(
        max_length=100,
    )

    created_by = models.ForeignKey(OwnerProfile, on_delete=models.SET_NULL, null=True, blank=True)

    description = models.TextField(
        blank=True
    )

    icon = models.CharField(
        max_length=255,
        blank=True
    )

    is_active = models.BooleanField(
        default=True
    )

    class Meta:
        db_table = "amenities"

    def __str__(self):
        return f"{self.name}"

class Venue(TimeStampedModel):

    STATUS_CHOICES = (
        ("PENDING", "Pending"),
        ("APPROVED", "Approved"),
        ("REJECTED", "Rejected"),
        ("SUSPENDED", "Suspended"),
    )

    owner = models.ForeignKey(
        OwnerProfile,
        on_delete=models.CASCADE,
        related_name="venues"
    )

    categories = models.ManyToManyField(
        VenueCategory,
        related_name="venues"
    )

    name = models.CharField(
        max_length=255
    )

    slug = models.SlugField(
        unique=True
    )

    description = models.TextField()

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="PENDING"
    )

    rejection_reason = models.TextField(
        blank=True
    )
    
    approved_at = models.DateTimeField(
    null=True,
    blank=True
)

    approved_by = models.ForeignKey(
    settings.AUTH_USER_MODEL,
    null=True,
    blank=True,
    on_delete=models.SET_NULL,
    related_name="approved_venues"
)

    address_line_1 = models.CharField(
        max_length=255
    )

    address_line_2 = models.CharField(
        max_length=255,
        blank=True
    )

    landmark = models.CharField(
        max_length=255,
        blank=True
    )

    city = models.CharField(
        max_length=100
    )

    district = models.CharField(
        max_length=100
    )

    country = models.CharField(
        max_length=100,
        default="India"
    )

    postal_code = models.CharField(
        max_length=20
    )

    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True
    )

    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True
    )

    average_rating = models.DecimalField(
        max_digits=3,
        decimal_places=2,
        default=0
    )

    total_reviews = models.PositiveIntegerField(
        default=0
    )

    is_featured = models.BooleanField(
        default=False
    )

    is_active = models.BooleanField(
        default=True
    )

    venue_type_display = models.CharField(
    max_length=100,
    blank=True
)

    timezone = models.CharField(
    max_length=50,
    default="Asia/Kolkata"
)

    class Meta:
        db_table = "venues"

    def __str__(self):
        return f"{self.name}"

class VenueImage(TimeStampedModel):

    venue = models.ForeignKey(
        Venue,
        on_delete=models.CASCADE,
        related_name="images"
    )

    image = models.ImageField(
        upload_to="venues/images/"
    )

    caption = models.CharField(
        max_length=255,
        blank=True
    )

    is_cover = models.BooleanField(
        default=False
    )

    display_order = models.PositiveIntegerField(
        default=0
    )

    class Meta:
        db_table = "venue_images"

    def save(self, *args, **kwargs):
        update_fields = kwargs.get("update_fields")
        if update_fields is None or "image" in update_fields:
            optimize_uncommitted_field_file(
                self, "image", max_dimension=VENUE_IMAGE_MAX_DIMENSION
            )
        super().save(*args, **kwargs)



class VenueAmenity(TimeStampedModel):

    venue = models.ForeignKey(
        Venue,
        on_delete=models.CASCADE
    )

    amenity = models.ForeignKey(
        Amenity,
        on_delete=models.CASCADE
    )

    class Meta:
        db_table = "venue_amenities"

        unique_together = (
            "venue",
            "amenity"
        )

class VenueUnit(TimeStampedModel):

    venue = models.ForeignKey(
        Venue,
        on_delete=models.CASCADE,
        related_name="units"
    )

    name = models.CharField(
        max_length=255
    )

    description = models.TextField(
        blank=True
    )

    capacity = models.PositiveIntegerField()

    is_active = models.BooleanField(
        default=True
    )
    status = models.CharField(
    max_length=20,
    choices=(
        ("ACTIVE", "Active"),
        ("INACTIVE", "Inactive"),
    ),
    default="ACTIVE"
)

    class Meta:
        db_table = "venue_units"

    def __str__(self):
        return f"{self.name} - {self.id}"

class VenueBookingPolicy(TimeStampedModel):
    BOOKING_MODE_CHOICES = (
        ("FULL_DAY", "Full Day"),
        ("HOURLY", "Hourly"),
        ("FIXED_SLOT", "Fixed Slot"),
    )

    venue_unit = models.OneToOneField(
        VenueUnit,
        on_delete=models.CASCADE,
        related_name="booking_policy"
    )

    booking_mode = models.CharField(
        max_length=20,
        choices=BOOKING_MODE_CHOICES
    )

    # 1. Make these optional in the database
    minimum_duration_minutes = models.PositiveIntegerField(
        null=True, 
        blank=True
    )

    maximum_duration_minutes = models.PositiveIntegerField(
        null=True, 
        blank=True
    )

    buffer_minutes = models.PositiveIntegerField(
        default=0
    )

    advance_booking_days = models.PositiveIntegerField(
        default=365
    )

    class Meta:
        db_table = "venue_booking_policies"

    def clean(self):
        super().clean()

        if self.booking_mode == "HOURLY":
            if (
                self.minimum_duration_minutes is not None
                and self.maximum_duration_minutes is not None
                and self.minimum_duration_minutes > self.maximum_duration_minutes
            ):
                raise ValidationError(
                    {"maximum_duration_minutes": "Maximum duration cannot be less than minimum duration."}
                )
        elif self.booking_mode == "FIXED_SLOT":
            self.minimum_duration_minutes = None
            self.maximum_duration_minutes = None
        else:
            # FULL_DAY
            if not self.minimum_duration_minutes:
                self.minimum_duration_minutes = 0
            if not self.maximum_duration_minutes:
                self.maximum_duration_minutes = 0

    def save(self, *args, **kwargs):
        # Ensure clean() is called before saving (useful for admin panel and serializers)
        self.clean()
        super().save(*args, **kwargs)

class VenueOperatingHour(TimeStampedModel):

    DAYS = (
        (0, "Monday"),
        (1, "Tuesday"),
        (2, "Wednesday"),
        (3, "Thursday"),
        (4, "Friday"),
        (5, "Saturday"),
        (6, "Sunday"),
    )

    venue_unit = models.ForeignKey(
        VenueUnit,
        on_delete=models.CASCADE,
        related_name="operating_hours"
    )

    day_of_week = models.IntegerField(
        choices=DAYS
    )

    opening_time = models.TimeField()

    closing_time = models.TimeField()

    is_closed = models.BooleanField(
        default=False
    )

    class Meta:
        db_table = "venue_operating_hours"

        unique_together = (
            "venue_unit",
            "day_of_week"
        )

    def clean(self):
        super().clean()
        if (
            not self.is_closed
            and self.opening_time is not None
            and self.closing_time is not None
            and self.closing_time != datetime.time(0, 0)
            and self.opening_time >= self.closing_time
        ):
            raise ValidationError({"closing_time": "Closing time must be after opening time."})


class VenueBlockedPeriod(TimeStampedModel):

    venue_unit = models.ForeignKey(
        VenueUnit,
        on_delete=models.CASCADE,
        related_name="blocked_periods"
    )

    start_datetime = models.DateTimeField()

    end_datetime = models.DateTimeField()

    reason = models.CharField(
        max_length=255,
        blank=True
    )

    class Meta:
        db_table = "venue_blocked_periods"

    def clean(self):
        super().clean()
        if (
            self.start_datetime is not None
            and self.end_datetime is not None
            and self.start_datetime >= self.end_datetime
        ):
            raise ValidationError({"end_datetime": "End datetime must be after start datetime."})

class VenueRule(TimeStampedModel):

    venue = models.ForeignKey(
        Venue,
        on_delete=models.CASCADE,
        related_name="rules"
    )

    title = models.CharField(
        max_length=255
    )

    description = models.TextField()

    class Meta:
        db_table = "venue_rules"


class VenueUnitPricing(TimeStampedModel):

    venue_unit = models.OneToOneField(
        VenueUnit,
        on_delete=models.CASCADE,
        related_name="pricing"
    )

    base_price = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    security_deposit = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0
    )

    advance_payment_percentage = models.PositiveIntegerField(
        default=20
    )

    def clean(self):
        super().clean()
        if self.advance_payment_percentage is not None and self.advance_payment_percentage > 100:
            raise ValidationError(
                {"advance_payment_percentage": "Advance payment percentage cannot exceed 100."}
            )



class VenueFixedSlot(TimeStampedModel):
    venue_unit = models.ForeignKey(
        VenueUnit,
        on_delete=models.CASCADE,
        related_name="fixed_slots"
    )
    
    start_time = models.TimeField()
    
    end_time = models.TimeField()
    
    is_active = models.BooleanField(
        default=True
    )

    class Meta:
        db_table = "venue_fixed_slots"
        ordering = ["start_time"]

    def clean(self):
        super().clean()
        if (
            self.start_time is not None
            and self.end_time is not None
            and self.start_time >= self.end_time
        ):
            raise ValidationError({"end_time": "End time must be after start time."})

    def __str__(self):
        return f"{self.start_time.strftime('%H:%M')} - {self.end_time.strftime('%H:%M')}"


