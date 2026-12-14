from django.urls import path, include

from .views.public import (
    VenueCategoryViewSet, AmenityViewSet,
    VenueListView,
    VenueDetailView,
    )

from .views.admin import (
    ApproveVenueView,
    VenueCategoryCreateDeleteView,
    )

from rest_framework.routers import DefaultRouter
from .views.owner import (
    VenueViewSet,
    VenueImageViewSet, VenueRuleViewSet, VenueUnitViewSet,
    VenueUnitPricingViewSet, VenueBookingPolicyViewSet,
    VenueOperatingHourViewSet, VenueBlockedPeriodViewSet,OwnerAmenityViewSet,
    VenueFixedSlotViewSet,
)

# Initialize the router
router = DefaultRouter()

# Reference endpoints
router.register(r'categories', VenueCategoryViewSet, basename='category')
router.register(r'amenities', AmenityViewSet, basename='amenity')

# Core Venue endpoints
router.register(r'owner/venues', VenueViewSet, basename='owner-venue')
router.register(r'owner/images', VenueImageViewSet, basename='owner-image')
router.register(r'owner/rules', VenueRuleViewSet, basename='owner-rule')
router.register(r'owner/amenity', OwnerAmenityViewSet, basename='owner-amenity')

# Unit related endpoints
router.register(r'owner/units', VenueUnitViewSet, basename='owner-unit')
router.register(r'owner/pricing', VenueUnitPricingViewSet, basename='owner-pricing')
router.register(r'owner/booking-policies', VenueBookingPolicyViewSet, basename='owner-policy')
router.register(r'owner/operating-hours', VenueOperatingHourViewSet, basename='owner-hours')
router.register(r'owner/blocked-periods', VenueBlockedPeriodViewSet, basename='owner-blocked')
router.register(r'owner/fixed-slots', VenueFixedSlotViewSet, basename='owner-fixed-slots')




urlpatterns = [
    # public
    
    path("", VenueListView.as_view(),),
    path("<uuid:pk>/",VenueDetailView.as_view(),),
    

    # owner
    path('', include(router.urls)),

    # admin
    path("<uuid:pk>/approve/",ApproveVenueView.as_view(),),
    path("category/",VenueCategoryCreateDeleteView.as_view(),),
    path("category/<uuid:pk>/",VenueCategoryCreateDeleteView.as_view(),),

]