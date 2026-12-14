from django.conf import settings
from django.db import models

from apps.accounts.models import TimeStampedModel
from apps.venues.models import Venue, VenueUnit

# Create your models here.

class Booking(TimeStampedModel):

    STATUS_CHOICES = (
        ("PENDING_PAYMENT", "Pending Payment"),
        ("CONFIRMED", "Confirmed"),
        ("COMPLETED", "Completed"),
        ("CANCELLED", "Cancelled"),
        ("REFUNDED", "Refunded"),
        ("FAILED", "Failed"),
    )

    BOOKING_TYPE_CHOICES = (
        ("FULL_DAY", "Full Day"),
        ("HOURLY", "Hourly"),
        ("FIXED_SLOT", "Fixed Slot"),
    )

    booking_number = models.CharField(
        max_length=25,
        unique=True
    )

    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="bookings"
    )

    venue = models.ForeignKey(
        Venue,
        on_delete=models.PROTECT,
        related_name="bookings"
    )

    status = models.CharField(
        max_length=30,
        choices=STATUS_CHOICES,
        default="PENDING_PAYMENT"
    )

    booking_date = models.DateField()

    booking_type = models.CharField(
        max_length=20,
        choices=BOOKING_TYPE_CHOICES
    )

    total_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    advance_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    remaining_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        default=0
    )

    customer_name = models.CharField(max_length=255)

    customer_email = models.EmailField()

    customer_phone = models.CharField(max_length=20)

    special_request = models.TextField(
        blank=True
    )

    cancelled_at = models.DateTimeField(
        null=True,
        blank=True
    )

    cancellation_reason = models.TextField(
        blank=True
    )

    class Meta:
        db_table = "bookings"


class BookingUnit(TimeStampedModel):

    booking = models.ForeignKey(
        Booking,
        on_delete=models.CASCADE,
        related_name="booking_units"
    )

    venue_unit = models.ForeignKey(
        VenueUnit,
        on_delete=models.PROTECT
    )

    start_datetime = models.DateTimeField()

    end_datetime = models.DateTimeField()

    duration_minutes = models.PositiveIntegerField()

    unit_price = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    subtotal = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    class Meta:
        db_table = "booking_units"


class Payment(TimeStampedModel):

    STATUS_CHOICES = (
        ("CREATED", "Created"),
        ("SUCCESS", "Success"),
        ("FAILED", "Failed"),
        ("REFUNDED", "Refunded"),
    )

    booking = models.ForeignKey(
        Booking,
        on_delete=models.CASCADE,
        related_name="payments",
        null=True,   # Allow database to store NULL
        blank=True   # Allow forms/validation to be empty
    )

    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="payments",
        null=True,
        blank=True,
    )

    booking_hold_id = models.UUIDField(
        null=True,
        blank=True,
        db_index=True,
    )

    razorpay_order_id = models.CharField(
        max_length=255,
        unique=True
    )

    razorpay_payment_id = models.CharField(
        max_length=255,
        blank=True
    )

    razorpay_signature = models.CharField(
        max_length=255,
        blank=True
    )

    amount = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    currency = models.CharField(
        max_length=10,
        default="INR"
    )

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="CREATED"
    )

    paid_at = models.DateTimeField(
        null=True,
        blank=True
    )

    class Meta:
        db_table = "payments"

class Refund(TimeStampedModel):

    STATUS_CHOICES = (
        ("PENDING", "Pending"),
        ("SUCCESS", "Success"),
        ("FAILED", "Failed"),
    )

    payment = models.ForeignKey(
        Payment,
        on_delete=models.CASCADE,
        related_name="refunds"
    )

    refund_amount = models.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    reason = models.TextField()

    razorpay_refund_id = models.CharField(
        max_length=255,
        blank=True
    )

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default="PENDING"
    )


class BookingStatusHistory(TimeStampedModel):

    booking = models.ForeignKey(
        Booking,
        on_delete=models.CASCADE,
        related_name="status_history"
    )

    old_status = models.CharField(max_length=30)

    new_status = models.CharField(max_length=30)

    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True
    )

    remarks = models.TextField(
        blank=True
    )

    class Meta:
        db_table = "booking_status_history"


class BookingNote(TimeStampedModel):

    booking = models.ForeignKey(
        Booking,
        on_delete=models.CASCADE,
        related_name="notes"
    )

    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True
    )

    note = models.TextField()