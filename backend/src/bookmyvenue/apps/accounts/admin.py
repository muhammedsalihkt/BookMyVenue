from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from unfold.admin import ModelAdmin
from unfold.forms import AdminPasswordChangeForm, UserChangeForm, UserCreationForm

from .models import (
    User,
    CustomerProfile,
    OwnerApplication,
    OwnerProfile,
    EmailVerificationToken,
    PasswordResetToken,
    LoginActivity,
)


@admin.register(User)
class UserAdmin(BaseUserAdmin, ModelAdmin):
    form = UserChangeForm
    add_form = UserCreationForm
    change_password_form = AdminPasswordChangeForm

    list_display = (
        "email",
        "first_name",
        "last_name",
        "is_email_verified",
        "is_active",
        "is_staff",
    )
    search_fields = ("email", "first_name", "last_name")
    list_filter = (
        "is_active",
        "is_email_verified",
        "is_staff",
    )
    ordering = ("email",)
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        (
            "Personal info",
            {"fields": ("first_name", "last_name", "phone_number")},
        ),
        (
            "Verification",
            {"fields": ("is_email_verified", "is_phone_verified")},
        ),
        (
            "Permissions",
            {
                "fields": (
                    "is_active",
                    "is_staff",
                    "is_superuser",
                    "groups",
                    "user_permissions",
                ),
            },
        ),
        ("Important dates", {"fields": ("last_login",)}),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("email", "password1", "password2"),
            },
        ),
    )


@admin.register(CustomerProfile)
class CustomerProfileAdmin(ModelAdmin):
    list_display = (
        "user",
        "default_city",
        "default_district",
    )

    search_fields = (
        "user__email",
    )


@admin.register(OwnerApplication)
class OwnerApplicationAdmin(ModelAdmin):
    list_display = (
        "business_name",
        "owner_name",
        "application_status",
        "submitted_at",
    )

    list_filter = (
        "application_status",
        "city",
        "state",
    )

    search_fields = (
        "business_name",
        "owner_name",
        "business_email",
    )


@admin.register(OwnerProfile)
class OwnerProfileAdmin(ModelAdmin):
    list_display = (
        "business_name",
        "owner_name",
        "is_verified",
        "verified_at",
    )

    list_filter = (
        "is_verified",
    )

    search_fields = (
        "business_name",
        "owner_name",
    )


@admin.register(LoginActivity)
class LoginActivityAdmin(ModelAdmin):
    list_display = (
        "user",
        "login_success",
        "login_at",
    )

    list_filter = (
        "login_success",
    )


@admin.register(EmailVerificationToken)
class EmailVerificationTokenAdmin(ModelAdmin):
    pass


@admin.register(PasswordResetToken)
class PasswordResetTokenAdmin(ModelAdmin):
    pass