import uuid

from django.db import transaction
from django.db.models import Prefetch
from rest_framework import permissions, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser

from apps.venues.models import (
    Amenity,
    Venue,
    VenueBlockedPeriod,
    VenueBookingPolicy,
    VenueFixedSlot,
    VenueImage,
    VenueOperatingHour,
    VenueRule,
    VenueUnit,
    VenueUnitPricing,
)
from apps.venues.permissions import IsOwner
from apps.venues.serializers import (
    AmenitySerializer,
    VenueBlockedPeriodSerializer,
    VenueBookingPolicyCreateSerializer,
    VenueCreateSerializer,
    VenueDetailSerializer,
    VenueFixedSlotSerializer,
    VenueImageCreateSerializer,
    VenueImageSerializer,
    VenueOperatingHourCreateSerializer,
    VenueRuleSerializer,
    VenueUnitCreateSerializer,
    VenueUnitDetailSerializer,
    VenueUnitPricingSerializerCreate,
    VenueUpdateSerializer,
)


def _get_owner_profile(user):
    return getattr(user, "owner_profile", None)


class VenueViewSet(viewsets.ModelViewSet):
    """Handles CRUD for Venues, restricted to the logged-in verified owner."""
    permission_classes = [permissions.IsAuthenticated, IsOwner]

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return Venue.objects.none()
        return (
            Venue.objects.filter(owner=owner_profile)
            .prefetch_related(
                "categories",
                "images",
                "rules",
                "venueamenity_set__amenity",
                Prefetch(
                    "units",
                    queryset=VenueUnit.objects.select_related(
                        "pricing", "booking_policy"
                    ).prefetch_related("operating_hours", "fixed_slots"),
                ),
            )
        )

    def get_serializer_class(self):
        if self.action == "create":
            return VenueCreateSerializer
        if self.action in ["update", "partial_update"]:
            return VenueUpdateSerializer
        return VenueDetailSerializer


class VenueImageViewSet(viewsets.ModelViewSet):
    """Handles image uploads and cover updates for an owner's venue."""
    permission_classes = [permissions.IsAuthenticated, IsOwner]
    parser_classes = (MultiPartParser, FormParser, JSONParser)

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return VenueImage.objects.none()
        return VenueImage.objects.filter(venue__owner=owner_profile)

    def get_serializer_class(self):
        if self.action == "create":
            return VenueImageCreateSerializer
        return VenueImageSerializer

    @transaction.atomic
    def perform_create(self, serializer):
        instance = serializer.save()
        if instance.is_cover:
            VenueImage.objects.filter(venue=instance.venue).exclude(pk=instance.pk).update(
                is_cover=False
            )

    @transaction.atomic
    def perform_update(self, serializer):
        instance = serializer.save()
        if instance.is_cover:
            VenueImage.objects.filter(venue=instance.venue).exclude(pk=instance.pk).update(
                is_cover=False
            )


class VenueRuleViewSet(viewsets.ModelViewSet):
    """Handles rules associated with a venue."""
    permission_classes = [permissions.IsAuthenticated, IsOwner]
    serializer_class = VenueRuleSerializer

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return VenueRule.objects.none()
        return VenueRule.objects.filter(venue__owner=owner_profile)


class VenueUnitViewSet(viewsets.ModelViewSet):
    """Handles CRUD for bookable units within a venue."""
    permission_classes = [permissions.IsAuthenticated, IsOwner]

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return VenueUnit.objects.none()
        return VenueUnit.objects.filter(venue__owner=owner_profile).select_related(
            "pricing", "booking_policy"
        ).prefetch_related("operating_hours", "fixed_slots")

    def get_serializer_class(self):
        if self.action in ["create", "update", "partial_update"]:
            return VenueUnitCreateSerializer
        return VenueUnitDetailSerializer


class VenueUnitPricingViewSet(viewsets.ModelViewSet):
    """Handles pricing configurations for units."""
    permission_classes = [permissions.IsAuthenticated, IsOwner]
    serializer_class = VenueUnitPricingSerializerCreate

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return VenueUnitPricing.objects.none()
        return VenueUnitPricing.objects.filter(venue_unit__venue__owner=owner_profile)


class VenueBookingPolicyViewSet(viewsets.ModelViewSet):
    """Handles booking policies (hourly/full day) for units."""
    permission_classes = [permissions.IsAuthenticated, IsOwner]
    serializer_class = VenueBookingPolicyCreateSerializer

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return VenueBookingPolicy.objects.none()
        return VenueBookingPolicy.objects.filter(venue_unit__venue__owner=owner_profile)


class VenueOperatingHourViewSet(viewsets.ModelViewSet):
    """Handles operating hours for units."""
    permission_classes = [permissions.IsAuthenticated, IsOwner]
    serializer_class = VenueOperatingHourCreateSerializer

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return VenueOperatingHour.objects.none()
        return VenueOperatingHour.objects.filter(venue_unit__venue__owner=owner_profile)


class VenueBlockedPeriodViewSet(viewsets.ModelViewSet):
    """Handles blocking out dates (e.g., maintenance) for units."""
    permission_classes = [permissions.IsAuthenticated, IsOwner]
    serializer_class = VenueBlockedPeriodSerializer

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return VenueBlockedPeriod.objects.none()
        return VenueBlockedPeriod.objects.filter(venue_unit__venue__owner=owner_profile)


class OwnerAmenityViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated, IsOwner]
    serializer_class = AmenitySerializer

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return Amenity.objects.none()
        return Amenity.objects.filter(created_by=owner_profile)

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user.owner_profile)


class VenueFixedSlotViewSet(viewsets.ModelViewSet):
    """ViewSet for managing fixed time slots for a venue unit."""
    serializer_class = VenueFixedSlotSerializer
    permission_classes = [permissions.IsAuthenticated, IsOwner]

    def get_queryset(self):
        owner_profile = _get_owner_profile(self.request.user)
        if owner_profile is None:
            return VenueFixedSlot.objects.none()

        queryset = VenueFixedSlot.objects.filter(venue_unit__venue__owner=owner_profile)
        venue_unit = self.request.query_params.get("venue_unit")
        if venue_unit:
            try:
                unit_uuid = uuid.UUID(str(venue_unit))
            except ValueError:
                raise ValidationError({"venue_unit": "Invalid venue unit UUID."})
            queryset = queryset.filter(venue_unit_id=unit_uuid)

        return queryset




