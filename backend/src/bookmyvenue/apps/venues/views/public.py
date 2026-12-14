from django.db.models import Min, Prefetch
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import generics, viewsets
from rest_framework.permissions import AllowAny

from apps.venues.filters import VenueFilter
from apps.venues.models import Amenity, Venue, VenueCategory, VenueFixedSlot, VenueUnit
from apps.venues.pagination import StandardResultsSetPagination
from apps.venues.serializers import (
    AmenitySerializer,
    VenueCategorySerializer,
    VenueDetailSerializer,
    VenueListSerializer,
)


class VenueCategoryViewSet(viewsets.ReadOnlyModelViewSet):
    """Allows owners to fetch available categories when creating a venue."""
    queryset = VenueCategory.objects.filter(is_active=True)
    serializer_class = VenueCategorySerializer
    permission_classes = [AllowAny]


class AmenityViewSet(viewsets.ReadOnlyModelViewSet):
    """Allows owners to fetch available amenities."""
    queryset = Amenity.objects.filter(is_active=True)
    serializer_class = AmenitySerializer
    permission_classes = [AllowAny]


class VenueListView(generics.ListAPIView):
    queryset = (
        Venue.objects.filter(status="APPROVED", is_active=True)
        .prefetch_related("categories", "images")
        .annotate(lowest_price=Min("units__pricing__base_price"))
        .order_by("-is_featured", "-average_rating", "-created_at")
    )
    serializer_class = VenueListSerializer
    permission_classes = [AllowAny]
    filter_backends = [DjangoFilterBackend]
    filterset_class = VenueFilter
    pagination_class = StandardResultsSetPagination


class VenueDetailView(generics.RetrieveAPIView):
    queryset = (
        Venue.objects.filter(status="APPROVED", is_active=True)
        .prefetch_related(
            "categories",
            "images",
            "rules",
            "venueamenity_set__amenity",
            Prefetch(
                "units",
                queryset=VenueUnit.objects.filter(
                    is_active=True,
                    status="ACTIVE",
                )
                .select_related("pricing", "booking_policy")
                .prefetch_related(
                    "operating_hours",
                    Prefetch(
                        "fixed_slots",
                        queryset=VenueFixedSlot.objects.filter(is_active=True),
                    ),
                ),
            ),
        )
    )
    serializer_class = VenueDetailSerializer
    permission_classes = [AllowAny]



