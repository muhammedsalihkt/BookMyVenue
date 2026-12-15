import datetime

from django.db import transaction
from django.db.models import Min
from rest_framework import serializers

from bookmyvenue.image_utils import VENUE_IMAGE_MAX_DIMENSION, convert_to_webp

from .models import (
    VenueCategory,
    Amenity,
    Venue,
    VenueImage,
    VenueAmenity,
    VenueUnit,
    VenueBookingPolicy,
    VenueOperatingHour,
    VenueBlockedPeriod,
    VenueRule,
    VenueUnitPricing,
    VenueFixedSlot,
)

class VenueCategorySerializer(serializers.ModelSerializer):

    class Meta:
        model = VenueCategory
        fields = "__all__"

class AmenitySerializer(serializers.ModelSerializer):

    class Meta:
        model = Amenity
        fields = "__all__"

        read_only_fields = ['created_by']

class VenueImageWebpMixin:
    """Normalizes uploaded venue images to WebP during serializer validation."""

    def validate_image(self, value):
        return convert_to_webp(value, max_dimension=VENUE_IMAGE_MAX_DIMENSION)


class VenueImageSerializer(VenueImageWebpMixin, serializers.ModelSerializer):

    class Meta:
        model = VenueImage
        fields = (
            "id",
            "image",
            "caption",
            "is_cover",
            "display_order",
        )

class OwnedVenueMixin:
    """Validates that parent venue FK belongs to the requesting verified owner."""

    def validate_venue(self, venue):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            owner_profile = getattr(request.user, "owner_profile", None)
            if owner_profile is None or venue.owner_id != owner_profile.id:
                raise serializers.ValidationError("You do not own this venue.")
        return venue


class OwnedVenueUnitMixin:
    """Validates that parent venue_unit FK belongs to the requesting verified owner."""

    def validate_venue_unit(self, venue_unit):
        request = self.context.get("request")
        if request and request.user.is_authenticated:
            owner_profile = getattr(request.user, "owner_profile", None)
            if owner_profile is None or venue_unit.venue.owner_id != owner_profile.id:
                raise serializers.ValidationError("You do not own this venue unit.")
        return venue_unit


class VenueRuleSerializer(OwnedVenueMixin, serializers.ModelSerializer):

    class Meta:
        model = VenueRule
        fields = (
            "id",
            "venue",
            "title",
            "description",
        )

class PricingValidationMixin:
    """Shared validation for unit pricing fields."""

    def validate_base_price(self, value):
        if value <= 0:
            raise serializers.ValidationError("Base price must be greater than zero.")
        return value

    def validate_security_deposit(self, value):
        if value < 0:
            raise serializers.ValidationError("Security deposit cannot be negative.")
        return value

    def validate_advance_payment_percentage(self, value):
        if value < 0 or value > 100:
            raise serializers.ValidationError("Advance payment percentage must be between 0 and 100.")
        return value


class OperatingHourValidationMixin:
    """Validates operating hours match VenueOperatingHour.clean()."""

    def validate(self, attrs):
        is_closed = attrs.get("is_closed", getattr(self.instance, "is_closed", False))
        opening_time = attrs.get("opening_time", getattr(self.instance, "opening_time", None))
        closing_time = attrs.get("closing_time", getattr(self.instance, "closing_time", None))
        if (
            not is_closed
            and opening_time is not None
            and closing_time is not None
            and closing_time != datetime.time(0, 0)
            and opening_time >= closing_time
        ):
            raise serializers.ValidationError({"closing_time": "Closing time must be after opening time."})
        return attrs


class VenueUnitPricingSerializer(PricingValidationMixin, serializers.ModelSerializer):

    class Meta:
        model = VenueUnitPricing
        fields = (
            "id",
            "base_price",
            "security_deposit",
            "advance_payment_percentage",
        )


class VenueOperatingHourSerializer(OperatingHourValidationMixin, serializers.ModelSerializer):

    class Meta:
        model = VenueOperatingHour
        fields = (
            "id",
            "day_of_week",
            "opening_time",
            "closing_time",
            "is_closed",
        )

class VenueBookingPolicySerializer(serializers.ModelSerializer):

    class Meta:
        model = VenueBookingPolicy
        fields = (
            "id",
            "booking_mode",
            "minimum_duration_minutes",
            "maximum_duration_minutes",
            "buffer_minutes",
            "advance_booking_days",
        )

class VenueBlockedPeriodSerializer(OwnedVenueUnitMixin, serializers.ModelSerializer):

    class Meta:
        model = VenueBlockedPeriod
        fields = (
            "id",
            "venue_unit",
            "start_datetime",
            "end_datetime",
            "reason",
        )

    def validate(self, attrs):
        start = attrs.get("start_datetime", getattr(self.instance, "start_datetime", None))
        end = attrs.get("end_datetime", getattr(self.instance, "end_datetime", None))
        if start and end and start >= end:
            raise serializers.ValidationError({"end_datetime": "End datetime must be after start datetime."})
        return attrs


class VenueFixedSlotSerializer(OwnedVenueUnitMixin, serializers.ModelSerializer):
    class Meta:
        model = VenueFixedSlot
        fields = ("id", "venue_unit", "start_time", "end_time", "is_active")

    def validate(self, attrs):
        start = attrs.get("start_time", getattr(self.instance, "start_time", None))
        end = attrs.get("end_time", getattr(self.instance, "end_time", None))
        if start and end and start >= end:
            raise serializers.ValidationError({"end_time": "End time must be after start time."})
        return attrs

class VenueUnitDetailSerializer(serializers.ModelSerializer):

    pricing = VenueUnitPricingSerializer(
        read_only=True
    )

    booking_policy = VenueBookingPolicySerializer(
        read_only=True
    )

    operating_hours = VenueOperatingHourSerializer(
        many=True,
        read_only=True
    )
    fixed_slots = VenueFixedSlotSerializer(many=True, read_only=True)

    class Meta:
        model = VenueUnit

        fields = (
            "id",
            "venue",
            "name",
            "description",
            "capacity",
            "status",
            "is_active",
            "pricing",
            "booking_policy",
            "operating_hours",
            "fixed_slots",
        )

class VenueAmenitySerializer(serializers.ModelSerializer):

    amenity_name = serializers.CharField(
        source="amenity.name",
        read_only=True
    )

    class Meta:
        model = VenueAmenity

        fields = (
            "id",
            "amenity",
            "amenity_name",
        )

class VenueListSerializer(serializers.ModelSerializer):
    # 1. Fix the M2M Categories display
    categories_name = serializers.SerializerMethodField()

    cover_image = serializers.SerializerMethodField()

    # 2. Rename to starting_price and use a method field
    starting_price = serializers.SerializerMethodField()

    class Meta:
        model = Venue
        fields = (
            "id",
            "name",
            "slug",
            "city",
            "district",
            "latitude",
            "longitude",
            "average_rating",
            "total_reviews",
            "is_featured",
            "categories_name", 
            "cover_image",
            "starting_price", # Updated field name
        )

    def get_categories_name(self, obj):
        return ", ".join(cat.name for cat in obj.categories.all())

    def get_starting_price(self, obj):
        if hasattr(obj, "lowest_price"):
            return obj.lowest_price
        return obj.units.aggregate(lowest_price=Min("pricing__base_price"))["lowest_price"]

    def get_cover_image(self, obj):
        cover = next((img for img in obj.images.all() if img.is_cover), None)
        if cover:
            return cover.image.url
        return None

class VenueDetailSerializer(serializers.ModelSerializer):

    categories = VenueCategorySerializer(
        read_only=True,
        many = True
    )

    images = VenueImageSerializer(
        many=True,
        read_only=True
    )

    rules = VenueRuleSerializer(
        many=True,
        read_only=True
    )

    units = VenueUnitDetailSerializer(
        many=True,
        read_only=True
    )

    amenities = serializers.SerializerMethodField()
    amenity_details = serializers.SerializerMethodField()

    class Meta:
        model = Venue

        fields = (
            "id",
            "name",
            "slug",
            "description",
            "status",
            "rejection_reason",
            "city",
            "district",
            "country",
            "landmark",
            "postal_code",
            "address_line_1",
            "address_line_2",
            "latitude",
            "longitude",
            "average_rating",
            "total_reviews",
            'is_active',
            "categories",
            "images",
            "rules",
            "units",
            "amenities",
            "amenity_details",
        )

    def get_amenities(self, obj):
        return [
            amenity.amenity.name
            for amenity in obj.venueamenity_set.all()
        ]

    def get_amenity_details(self, obj):
        return [
            {
                "id": str(amenity.amenity_id),
                "name": amenity.amenity.name,
                "icon": amenity.amenity.icon,
            }
            for amenity in obj.venueamenity_set.all()
        ]
    
def _validate_and_sync_amenities(venue, amenity_ids):
    unique_ids = list(dict.fromkeys(amenity_ids))
    existing = Amenity.objects.filter(id__in=unique_ids)
    found_ids = {item.id for item in existing}
    missing = [str(aid) for aid in unique_ids if aid not in found_ids]
    if missing:
        raise serializers.ValidationError({"amenities": f"Unknown amenity IDs: {', '.join(missing)}"})

    VenueAmenity.objects.filter(venue=venue).delete()
    VenueAmenity.objects.bulk_create(
        [VenueAmenity(venue=venue, amenity_id=aid) for aid in unique_ids]
    )


class VenueCreateSerializer(serializers.ModelSerializer):
    amenities = serializers.ListField(
        child=serializers.UUIDField(),
        write_only=True,
        required=False,
        default=list,
    )

    class Meta:
        model = Venue
        exclude = (
            "owner",
            "status",
            "rejection_reason",
            "is_featured",
            "approved_at",
            "approved_by",
            "average_rating",
            "total_reviews",
        )

    @transaction.atomic
    def create(self, validated_data):
        categories_data = validated_data.pop("categories", [])
        amenities_ids = validated_data.pop("amenities", [])

        user = self.context["request"].user
        venue = Venue.objects.create(
            owner=user.owner_profile,
            **validated_data,
        )

        if categories_data:
            venue.categories.set(categories_data)

        if amenities_ids:
            _validate_and_sync_amenities(venue, amenities_ids)

        return venue


class VenueUpdateSerializer(serializers.ModelSerializer):
    amenities = serializers.ListField(
        child=serializers.UUIDField(),
        write_only=True,
        required=False,
    )

    class Meta:
        model = Venue
        exclude = (
            "owner",
            "status",
            "rejection_reason",
            "is_featured",
            "approved_at",
            "approved_by",
            "average_rating",
            "total_reviews",
        )

    @transaction.atomic
    def update(self, instance, validated_data):
        categories_data = validated_data.pop("categories", None)
        amenities_ids = validated_data.pop("amenities", None)

        instance = super().update(instance, validated_data)

        if categories_data is not None:
            instance.categories.set(categories_data)

        if amenities_ids is not None:
            _validate_and_sync_amenities(instance, amenities_ids)

        return instance


class VenueApprovalSerializer(serializers.ModelSerializer):

    class Meta:
        model = Venue

        fields = (
            "status",
            "rejection_reason",
        )

    def validate_status(self, value):
        if value not in ("APPROVED", "REJECTED", "SUSPENDED"):
            raise serializers.ValidationError("Invalid approval status.")
        return value


class VenueUnitCreateSerializer(OwnedVenueMixin, serializers.ModelSerializer):

    class Meta:
        model = VenueUnit

        fields = (
            "id",
            "venue",
            "name",
            "description",
            "capacity",
            "status",
            "is_active",
        )

    def validate_capacity(self, value):
        if value < 1:
            raise serializers.ValidationError("Capacity must be at least 1.")
        return value


class VenueUnitPricingSerializerCreate(
    OwnedVenueUnitMixin,
    PricingValidationMixin,
    serializers.ModelSerializer,
):

    class Meta:
        model = VenueUnitPricing
        fields = "__all__"


class VenueBookingPolicyCreateSerializer(
    OwnedVenueUnitMixin,
    serializers.ModelSerializer,
):

    class Meta:
        model = VenueBookingPolicy
        fields = "__all__"

    def validate(self, attrs):
        mode = attrs.get("booking_mode", getattr(self.instance, "booking_mode", None))
        min_dur = attrs.get("minimum_duration_minutes", getattr(self.instance, "minimum_duration_minutes", None))
        max_dur = attrs.get("maximum_duration_minutes", getattr(self.instance, "maximum_duration_minutes", None))
        if mode == "HOURLY" and min_dur is not None and max_dur is not None and min_dur > max_dur:
            raise serializers.ValidationError(
                {"maximum_duration_minutes": "Maximum duration cannot be less than minimum duration."}
            )
        return attrs


class VenueOperatingHourCreateSerializer(
    OwnedVenueUnitMixin,
    OperatingHourValidationMixin,
    serializers.ModelSerializer,
):

    class Meta:
        model = VenueOperatingHour
        fields = "__all__"


class VenueImageCreateSerializer(
    OwnedVenueMixin,
    VenueImageWebpMixin,
    serializers.ModelSerializer,
):

    class Meta:
        model = VenueImage
        fields = (
            "id",
            "venue",
            "image",
            "caption",
            "is_cover",
            "display_order",
        )

    

