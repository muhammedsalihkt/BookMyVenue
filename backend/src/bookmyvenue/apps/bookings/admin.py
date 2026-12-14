from django.contrib import admin
from unfold.admin import ModelAdmin, TabularInline, StackedInline

from .models import (
    Booking,
    BookingUnit,
    # BookingHold,
    Payment,
    Refund,
    BookingStatusHistory,
    BookingNote,
)


# ==========================================
# Inlines for Booking Admin
# ==========================================

class BookingUnitInline(TabularInline):
    model = BookingUnit
    extra = 0
    readonly_fields = ("subtotal", "duration_minutes")


class PaymentInline(TabularInline):
    model = Payment
    extra = 0
    readonly_fields = (
        "razorpay_order_id",
        "razorpay_payment_id",
        "razorpay_signature",
        "amount",
        "currency",
        "status",
        "paid_at",
        "created_at",
    )
    can_delete = False


class BookingStatusHistoryInline(TabularInline):
    model = BookingStatusHistory
    extra = 0
    readonly_fields = ("old_status", "new_status", "changed_by", "remarks", "created_at")
    can_delete = False


class BookingNoteInline(StackedInline):
    model = BookingNote
    extra = 1
    readonly_fields = ("created_at", "updated_at")


# ==========================================
# Model Admins
# ==========================================

@admin.register(Booking)
class BookingAdmin(ModelAdmin):
    list_display = (
        "booking_number",
        "customer_name",
        "venue",
        "booking_date",
        "booking_type",
        "status",
        "total_amount",
        "created_at",
    )
    list_filter = (
        "status",
        "booking_type",
        "booking_date",
        "venue",
    )
    search_fields = (
        "booking_number",
        "customer_name",
        "customer_email",
        "customer_phone",
        "venue__name",
    )
    readonly_fields = (
        "booking_number",
        "total_amount",
        "advance_amount",
        "remaining_amount",
        "cancelled_at",
        "cancellation_reason",
        "created_at",
        "updated_at",
    )
    inlines = [
        BookingUnitInline,
        PaymentInline,
        BookingNoteInline,
        BookingStatusHistoryInline,
    ]
    fieldsets = (
        ("Booking Identifiers", {
            "fields": ("booking_number", "venue", "customer", "status", "booking_type", "booking_date")
        }),
        ("Customer Details", {
            "fields": ("customer_name", "customer_email", "customer_phone", "special_request")
        }),
        ("Financials", {
            "fields": ("total_amount", "advance_amount", "remaining_amount")
        }),
        ("Cancellation Data", {
            "fields": ("cancelled_at", "cancellation_reason"),
            "classes": ("collapse",),
        }),
        ("Timestamps", {
            "fields": ("created_at", "updated_at"),
            "classes": ("collapse",),
        }),
    )


# @admin.register(BookingHold)
# class BookingHoldAdmin(ModelAdmin):
#     list_display = (
#         "customer",
#         "venue_unit",
#         "start_datetime",
#         "end_datetime",
#         "expires_at",
#         "created_at",
#     )
#     list_filter = ("created_at", "expires_at")
#     search_fields = ("customer__email", "customer__full_name", "venue_unit__name")
#     readonly_fields = ("created_at", "updated_at")


@admin.register(Payment)
class PaymentAdmin(ModelAdmin):
    list_display = (
        "razorpay_order_id",
        "booking",
        "amount",
        "currency",
        "status",
        "paid_at",
    )
    list_filter = ("status", "currency", "paid_at")
    search_fields = (
        "razorpay_order_id",
        "razorpay_payment_id",
        "booking__booking_number",
    )
    readonly_fields = (
        "created_at",
        "updated_at",
    )


@admin.register(Refund)
class RefundAdmin(ModelAdmin):
    list_display = (
        "payment",
        "refund_amount",
        "razorpay_refund_id",
        "status",
        "created_at",
    )
    list_filter = ("status", "created_at")
    search_fields = (
        "razorpay_refund_id",
        "payment__razorpay_payment_id",
        "payment__razorpay_order_id",
        "reason",
    )
    readonly_fields = (
        "created_at",
        "updated_at",
    )