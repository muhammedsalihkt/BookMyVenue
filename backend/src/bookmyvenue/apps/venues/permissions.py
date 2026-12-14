from rest_framework.permissions import BasePermission

from apps.accounts.permissions import IsAdmin, IsOwner


class IsVenueOwner(BasePermission):

    def has_object_permission(self, request, view, obj):
        return (
            request.user.is_authenticated
            and hasattr(request.user, "owner_profile")
            and request.user.owner_profile.is_verified
            and obj.owner == request.user.owner_profile
        )


__all__ = ["IsOwner", "IsVenueOwner", "IsAdmin"]