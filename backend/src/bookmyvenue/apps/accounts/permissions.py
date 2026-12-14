from rest_framework.permissions import BasePermission


class IsOwner(BasePermission):
    """
    Only verified owners.
    """

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and hasattr(request.user, "owner_profile")
            and request.user.owner_profile.is_verified
        )


class IsAdmin(BasePermission):
    """
    Admin only.
    """

    def has_permission(self, request, view):
        return (
            request.user.is_authenticated
            and request.user.is_staff
        )


class IsCustomer(BasePermission):
    """
    Every authenticated user.
    """

    def has_permission(self, request, view):
        return request.user.is_authenticated