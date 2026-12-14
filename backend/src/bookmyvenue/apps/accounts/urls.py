from django.urls import path

from .views import (
    RegisterView,
    LogoutView,
    CustomerProfileView,
    ApplyOwnerView,
    OwnerApplicationListView,
    ApproveOwnerApplicationView,
    RejectOwnerApplicationView,
    OwnerProfileView,
    ChangePasswordView,
)

urlpatterns = [

    # Auth
    path(
        "register/",
        RegisterView.as_view(),
        name="register",
    ),

    path('logout/', LogoutView.as_view(), name='auth_logout'),

    # Profile
    path(
        "profile/",
        CustomerProfileView.as_view(),
        name="profile",
    ),

    # Owner
    path(
        "owner/apply/",
        ApplyOwnerView.as_view(),
        name="owner-apply",
    ),

    # Admin
    path(
        "admin/owner-applications/",
        OwnerApplicationListView.as_view(),
        name="owner-applications",
    ),

    path(
        "admin/owner-applications/<uuid:pk>/approve/",
        ApproveOwnerApplicationView.as_view(),
        name="approve-owner",
    ),

    path(
        "admin/owner-applications/<uuid:pk>/reject/",
        RejectOwnerApplicationView.as_view(),
        name="reject-owner",
    ),


    path(
        "owner/profile/", 
        OwnerProfileView.as_view(), 
        name="owner-profile"
    ),
    
    # Password Reset (Can be used by both Customers and Owners)
    path(
        "change-password/", 
        ChangePasswordView.as_view(), 
        name="change-password"
    ),
]