from django.contrib import admin
from django.utils import timezone
from unfold.admin import ModelAdmin, TabularInline, StackedInline
from .models import (
    VenueCategory, Amenity, Venue, VenueImage, VenueAmenity, 
    VenueUnit, VenueBookingPolicy, VenueOperatingHour, 
    VenueBlockedPeriod, VenueRule, VenueUnitPricing, VenueFixedSlot,
)

# ==========================================
# Inlines for Venue
# ==========================================
class VenueImageInline(TabularInline):
    model = VenueImage
    extra = 1
    fields = ('image', 'caption', 'is_cover', 'display_order')

class VenueAmenityInline(TabularInline):
    model = VenueAmenity
    extra = 1

class VenueRuleInline(TabularInline):
    model = VenueRule
    extra = 1

# ==========================================
# Inlines for VenueUnit
# ==========================================
class VenueBookingPolicyInline(StackedInline):
    model = VenueBookingPolicy
    can_delete = False
    verbose_name_plural = 'Booking Policy'

class VenueUnitPricingInline(StackedInline):
    model = VenueUnitPricing
    can_delete = False
    verbose_name_plural = 'Pricing'

class VenueOperatingHourInline(TabularInline):
    model = VenueOperatingHour
    extra = 1
    max_num = 7 # Only 7 days in a week

class VenueBlockedPeriodInline(TabularInline):
    model = VenueBlockedPeriod
    extra = 1

class VenueFixedSlotInline(TabularInline):
    model = VenueFixedSlot
    extra = 1

# ==========================================
# Main Model Admins
# ==========================================

@admin.register(VenueCategory)
class VenueCategoryAdmin(ModelAdmin):
    list_display = ('name', 'is_active', 'created_at')
    list_filter = ('is_active',)
    search_fields = ('name', 'description')
    prepopulated_fields = {'slug': ('name',)}

@admin.register(Amenity)
class AmenityAdmin(ModelAdmin):
    list_display = ('name', 'is_active', 'created_at')
    list_filter = ('is_active',)
    search_fields = ('name',)

@admin.register(Venue)
class VenueAdmin(ModelAdmin):
    list_display = ('name', 'owner', 'display_categories', 'status', 'city', 'is_featured', 'is_active')
    list_filter = ('status', 'is_active', 'is_featured', 'categories', 'city', 'district')
    search_fields = ('name', 'owner__user__email', 'city', 'address_line_1', 'slug')
    prepopulated_fields = {'slug': ('name',)}
    readonly_fields = ('approved_at', 'approved_by', 'average_rating', 'total_reviews')
    
    fieldsets = (
        ('Basic Information', {
            'fields': ('owner', 'categories', 'name', 'slug', 'description', 'venue_type_display')
        }),
        ('Status & Approvals', {
            'fields': ('status', 'rejection_reason', 'approved_at', 'approved_by', 'is_featured', 'is_active')
        }),
        ('Location Details', {
            'fields': ('address_line_1', 'address_line_2', 'landmark', 'city', 'district', 'country', 'postal_code', 'latitude', 'longitude', 'timezone')
        }),
        ('Metrics', {
            'fields': ('average_rating', 'total_reviews')
        }),
    )
    
    inlines = [VenueImageInline, VenueAmenityInline, VenueRuleInline]

    def get_queryset(self, request):
        return super().get_queryset(request).prefetch_related("categories")

    def save_model(self, request, obj, form, change):
        if obj.status == "APPROVED" and obj.approved_at is None:
            obj.approved_at = timezone.now()
            obj.approved_by = request.user
        super().save_model(request, obj, form, change)

    def display_categories(self, obj):
        return ", ".join([c.name for c in obj.categories.all()])
    display_categories.short_description = "Categories"

@admin.register(VenueUnit)
class VenueUnitAdmin(ModelAdmin):
    list_display = ('name', 'venue', 'capacity', 'status', 'is_active')
    list_filter = ('status', 'is_active', 'venue__name')
    search_fields = ('name', 'venue__name', 'description')
    
    inlines = [
        VenueUnitPricingInline,
        VenueBookingPolicyInline,
        VenueOperatingHourInline,
        VenueBlockedPeriodInline,
        VenueFixedSlotInline,
    ]

# Note: We do not need to register VenueImage, VenueAmenity, VenueRule, VenueBookingPolicy, 
# VenueOperatingHour, VenueBlockedPeriod, or VenueUnitPricing directly with @admin.register() 
# because they are now perfectly handled as "inlines" within VenueAdmin and VenueUnitAdmin. 
# If you want them to have their own separate pages in the admin menu, you can register them normally!