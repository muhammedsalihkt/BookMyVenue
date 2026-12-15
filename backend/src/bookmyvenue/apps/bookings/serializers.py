from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from apps.venues.serializers import VenueListSerializer

from .models import (
    Booking,
    BookingNote,
    BookingStatusHistory,
    BookingUnit,
    Payment,
    Refund,
)
from .services.availability_service import AvailabilityService, to_venue_local
from .services.pricing import calculate_booking_pricing

class BookingUnitSerializer(serializers.ModelSerializer):

    venue_unit_name = serializers.CharField(
        source="venue_unit.name",
        read_only=True
    )

    class Meta:
        model = BookingUnit

        fields = (
            "id",
            "venue_unit",
            "venue_unit_name",
            "start_datetime",
            "end_datetime",
            "duration_minutes",
            "unit_price",
            "subtotal",
        )


class PaymentSerializer(serializers.ModelSerializer):

    class Meta:
        model = Payment

        fields = (
            "id",
            "amount",
            "currency",
            "status",
            "razorpay_order_id",
            "razorpay_payment_id",
            "paid_at",
        )


class RefundSerializer(serializers.ModelSerializer):

    class Meta:
        model = Refund

        fields = (
            "id",
            "refund_amount",
            "reason",
            "status",
            "razorpay_refund_id",
        )


# class BookingHoldSerializer(serializers.ModelSerializer):

#     class Meta:
#         model = BookingHold

#         fields = "__all__"

#         read_only_fields = (
#             "customer",
#             "expires_at",
#         )


class BookingStatusHistorySerializer(
    serializers.ModelSerializer
):

    changed_by_name = serializers.CharField(
        source="changed_by.full_name",
        read_only=True
    )

    class Meta:
        model = BookingStatusHistory

        fields = (
            "id",
            "old_status",
            "new_status",
            "changed_by_name",
            "remarks",
            "created_at",
        )


class BookingNoteSerializer(serializers.ModelSerializer):

    author_name = serializers.CharField(
        source="author.full_name",
        read_only=True
    )

    class Meta:
        model = BookingNote

        fields = (
            "id",
            "author_name",
            "note",
            "created_at",
        )


class BookingListSerializer(serializers.ModelSerializer):

    venue_name = serializers.CharField(
        source="venue.name",
        read_only=True
    )

    cover_image = serializers.SerializerMethodField()

    booking_units = BookingUnitSerializer(
        many=True,
        read_only=True
    )

    class Meta:
        model = Booking

        fields = (
            "id",
            "booking_number",
            "venue_name",
            "booking_date",
            "booking_units",
            "status",
            "total_amount",
            "cover_image",
        )

    def get_cover_image(self, obj):
        cover = next((img for img in obj.venue.images.all() if img.is_cover), None)
        if cover:
            return cover.image.url
        return None


class BookingDetailSerializer(serializers.ModelSerializer):

    venue = VenueListSerializer(
        read_only=True
    )

    booking_units = BookingUnitSerializer(
        many=True,
        read_only=True
    )

    cover_image = serializers.SerializerMethodField()

    payments = PaymentSerializer(
        many=True,
        read_only=True
    )

    status_history = BookingStatusHistorySerializer(
        many=True,
        read_only=True
    )

    refunds = serializers.SerializerMethodField()

    notes = BookingNoteSerializer(
        many=True,
        read_only=True
    )

    class Meta:
        model = Booking

        fields = (
            "id",
            "booking_number",
            "venue",
            "booking_date",
            "status",
            "customer_name",
            "customer_email",
            "customer_phone",
            "special_request",
            "total_amount",
            "advance_amount",
            "remaining_amount",
            "booking_units",
            "payments",
            "refunds",
            "cover_image",
            "status_history",
            "notes",
            "created_at",
        )

    def get_refunds(self, obj):
        refunds = [
            refund
            for payment in obj.payments.all()
            for refund in payment.refunds.all()
        ]
        return RefundSerializer(refunds, many=True).data

    def get_cover_image(self, obj):
        cover = next((img for img in obj.venue.images.all() if img.is_cover), None)
        if cover:
            return cover.image.url
        return None




class BookingCancelSerializer(serializers.Serializer):

    cancellation_reason = serializers.CharField(
        required=True
    )

class BookingStatusUpdateSerializer(serializers.Serializer):

    status = serializers.ChoiceField(
        choices=Booking.STATUS_CHOICES
    )

    remarks = serializers.CharField(
        required=False,
        allow_blank=True,
    )


class OwnerBookingSerializer(serializers.ModelSerializer):
    venue = VenueListSerializer(read_only=True)
    booking_units = BookingUnitSerializer(
        many=True,
        read_only=True,
    )

    class Meta:
        model = Booking

        fields = (
            "id",
            "booking_number",
            "customer_name",
            "venue",
            "booking_units",
            "booking_date",
            "status",
            "total_amount",
            "remaining_amount",
        )


class AdminBookingSerializer(serializers.ModelSerializer):

    customer_email = serializers.CharField(
        source="customer.email",
        read_only=True
    )

    venue_name = serializers.CharField(
        source="venue.name",
        read_only=True
    )

    class Meta:
        model = Booking

        fields = "__all__"


#####

class CheckAvailabilitySerializer(serializers.Serializer):

    venue_unit = serializers.UUIDField()

    start_datetime = serializers.DateTimeField()

    end_datetime = serializers.DateTimeField()


class BookingHoldCreateSerializer(serializers.Serializer):

    venue_unit = serializers.UUIDField()

    start_datetime = serializers.DateTimeField()

    end_datetime = serializers.DateTimeField()


class ReleaseBookingHoldSerializer(serializers.Serializer):

    booking_hold_id = serializers.UUIDField()


class CreatePaymentOrderSerializer(serializers.Serializer):

    booking_hold_id = serializers.UUIDField()

class VerifyPaymentSerializer(serializers.Serializer):

    payment_id = serializers.UUIDField()

    booking_hold_id = serializers.UUIDField()

    razorpay_order_id = serializers.CharField()

    razorpay_payment_id = serializers.CharField()

    razorpay_signature = serializers.CharField()


class CreateRefundSerializer(serializers.Serializer):

    payment_id = serializers.UUIDField()

    refund_amount = serializers.DecimalField(
        max_digits=12,
        decimal_places=2
    )

    reason = serializers.CharField()




class BookingRescheduleSerializer(serializers.Serializer):
    start_datetime = serializers.DateTimeField()
    end_datetime = serializers.DateTimeField()
    venue_unit = serializers.UUIDField(required=False)

    def validate(self, data):
        booking = self.instance
        if booking is None:
            raise serializers.ValidationError("Booking instance is required.")

        if booking.status != "CONFIRMED":
            raise serializers.ValidationError(
                f"Only CONFIRMED bookings can be rescheduled (current status: {booking.status})."
            )

        target_unit_id = data.get("venue_unit")
        if target_unit_id:
            booking_unit = booking.booking_units.filter(venue_unit_id=target_unit_id).first()
        else:
            booking_unit = booking.booking_units.select_related("venue_unit__venue").first()

        if booking_unit is None:
            raise serializers.ValidationError("Booking unit not found for this booking.")

        new_start = data["start_datetime"]
        new_end = data["end_datetime"]

        AvailabilityService.check_availability(
            venue_unit=booking_unit.venue_unit,
            start_datetime=new_start,
            end_datetime=new_end,
            exclude_booking_id=booking.id,
        )

        pricing_data = calculate_booking_pricing(booking_unit.venue_unit, new_start, new_end)
        if (
            booking_unit.venue_unit.booking_policy.booking_mode == "HOURLY"
            and pricing_data["total_amount"] < booking.advance_amount
        ):
            raise serializers.ValidationError(
                "Rescheduled duration total cannot be less than the already paid advance amount."
            )

        data["_booking_unit"] = booking_unit
        data["_pricing_data"] = pricing_data
        return data

    @transaction.atomic
    def update(self, instance, validated_data):
        booking_unit = validated_data["_booking_unit"]
        pricing_data = validated_data["_pricing_data"]
        new_start = validated_data["start_datetime"]
        new_end = validated_data["end_datetime"]

        local_start = to_venue_local(new_start, instance.venue)
        is_hourly = booking_unit.venue_unit.booking_policy.booking_mode == "HOURLY"

        booking_unit.start_datetime = new_start
        booking_unit.end_datetime = new_end
        booking_unit.duration_minutes = pricing_data["duration_minutes"]
        unit_update_fields = ["start_datetime", "end_datetime", "duration_minutes", "updated_at"]
        if is_hourly:
            booking_unit.unit_price = pricing_data["base_price"]
            booking_unit.subtotal = pricing_data["base_price"]
            unit_update_fields.extend(["unit_price", "subtotal"])
        booking_unit.save(update_fields=unit_update_fields)

        instance.booking_date = local_start.date()
        booking_update_fields = ["booking_date", "updated_at"]
        if is_hourly:
            instance.total_amount = pricing_data["total_amount"]
            instance.remaining_amount = max(
                Decimal("0.00"), pricing_data["total_amount"] - instance.advance_amount
            )
            booking_update_fields.extend(["total_amount", "remaining_amount"])
        instance.save(update_fields=booking_update_fields)

        request = self.context.get("request")
        changed_by = request.user if request and request.user.is_authenticated else None
        BookingStatusHistory.objects.create(
            booking=instance,
            old_status=instance.status,
            new_status=instance.status,
            changed_by=changed_by,
            remarks=f"Rescheduled to {local_start.strftime('%Y-%m-%d %H:%M')}.",
        )

        return instance

    def to_representation(self, instance):
        return BookingDetailSerializer(instance, context=self.context).data