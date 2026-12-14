from django.utils import timezone
from rest_framework import generics, status
from rest_framework.generics import GenericAPIView
from rest_framework.mixins import (
    CreateModelMixin,
    DestroyModelMixin,
    ListModelMixin,
    RetrieveModelMixin,
    UpdateModelMixin,
)
from rest_framework.response import Response

from apps.venues.models import Venue, VenueCategory
from apps.venues.permissions import IsAdmin
from apps.venues.serializers import VenueApprovalSerializer, VenueCategorySerializer


class ApproveVenueView(generics.UpdateAPIView):
    serializer_class = VenueApprovalSerializer
    permission_classes = [IsAdmin]
    queryset = Venue.objects.all()

    def perform_update(self, serializer):
        new_status = serializer.validated_data.get("status")
        extra = {}
        if new_status == "APPROVED":
            extra = {
                "approved_at": timezone.now(),
                "approved_by": self.request.user,
                "rejection_reason": "",
            }
        serializer.save(**extra)


class VenueCategoryCreateDeleteView(
    GenericAPIView,
    CreateModelMixin,
    RetrieveModelMixin,
    DestroyModelMixin,
    UpdateModelMixin,
    ListModelMixin,
):
    queryset = VenueCategory.objects.all()
    serializer_class = VenueCategorySerializer
    permission_classes = [IsAdmin]

    def get(self, request, *args, **kwargs):
        if "pk" in kwargs:
            return self.retrieve(request, *args, **kwargs)
        return self.list(request, *args, **kwargs)

    def post(self, request, *args, **kwargs):
        return self.create(request, *args, **kwargs)

    def delete(self, request, *args, **kwargs):
        if "pk" not in kwargs:
            return Response(
                {"detail": "Category ID is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return self.destroy(request, *args, **kwargs)

    def patch(self, request, *args, **kwargs):
        if "pk" not in kwargs:
            return Response(
                {"detail": "Category ID is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        return self.partial_update(request, *args, **kwargs)