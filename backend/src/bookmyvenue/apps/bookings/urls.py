from django.urls import path

from .views import (
    # Customer
    CheckAvailabilityView,
    CreateBookingHoldView,
    ReleaseBookingHoldView,
    CreatePaymentOrderView,
    VerifyPaymentView,
    MyBookingListView,
    BookingDetailView,
    CancelBookingView,
    AvailabilityCalendarView,
    BulkAvailabilityCalendarView,
    
    # Owner
    OwnerBookingListView,
    OwnerBookingDetailView,
    OwnerUpdateBookingStatusView,
    OwnerRescheduleBookingView,
    OwnerDashboardStatsView,
    
    # Admin
    AdminBookingListView,
    AdminBookingDetailView,
    
    # Payment
    PaymentDetailView,
    CreateRefundView,
)

urlpatterns = [
    # --------------------------
    # Availability
    # --------------------------
    path("check-availability/", CheckAvailabilityView.as_view()),
    path("create-hold/", CreateBookingHoldView.as_view()),
    path("release-hold/", ReleaseBookingHoldView.as_view()),
    

    # --------------------------
    # Payment
    # --------------------------
    path("payment/create-order/", CreatePaymentOrderView.as_view()),
    path("payment/verify/", VerifyPaymentView.as_view()),
    path("payments/<uuid:id>/", PaymentDetailView.as_view()),
    path("payments/refund/", CreateRefundView.as_view()),

    # --------------------------
    # Customer
    # --------------------------
    path("my-bookings/", MyBookingListView.as_view()),
    path("my-bookings/<uuid:id>/", BookingDetailView.as_view()),
    path("my-bookings/<uuid:pk>/cancel/", CancelBookingView.as_view()),
    path('calendar/bulk/', BulkAvailabilityCalendarView.as_view(), name='bulk-calendar'),
    path('calendar/', AvailabilityCalendarView.as_view(), name='availability-calendar'),

    # --------------------------
    # Owner
    # --------------------------
    path("owner/bookings/", OwnerBookingListView.as_view()),
    path("owner/bookings/<uuid:id>/", OwnerBookingDetailView.as_view()),
    path("owner/bookings/<uuid:pk>/status/", OwnerUpdateBookingStatusView.as_view()),
    path("owner/bookings/<uuid:pk>/reschedule/", OwnerRescheduleBookingView.as_view()),
    path("owner/dashboard-stats/", OwnerDashboardStatsView.as_view(), name='owner-dashboard-stats'),
   

    # --------------------------
    # Admin
    # --------------------------
    path("admin/bookings/", AdminBookingListView.as_view()),
    path("admin/bookings/<uuid:id>/", AdminBookingDetailView.as_view()),
]