from django.db.models.signals import post_save
from django.dispatch import receiver
from django.conf import settings
from .models import CustomerProfile,OwnerApplication,OwnerProfile
from django.utils import timezone

# 1. Signal to CREATE the profile when a new user is created
@receiver(post_save, sender=settings.AUTH_USER_MODEL)
def create_customer_profile(sender, instance, created, **kwargs):
    """
    'created' is a boolean that is True only the first time the User is saved into the database.
    """
    if created:
        CustomerProfile.objects.get_or_create(user=instance)


@receiver(post_save, sender=OwnerApplication)
def create_owner_profile_on_approval(sender, instance, created, **kwargs):
    """
    Auto-create or verify OwnerProfile when application_status changes to APPROVED.
    """
    if instance.application_status == "APPROVED":
        existing = OwnerProfile.objects.filter(user=instance.user).first()
        if existing is None:
            OwnerProfile.objects.create(
                user=instance.user,
                application=instance,
                business_name=instance.business_name,
                owner_name=instance.owner_name,
                business_email=instance.business_email,
                business_phone=instance.business_phone,
                gst_number=instance.gst_number,
                pan_number=instance.pan_number,
                is_verified=True,
                verified_at=timezone.now(),
                verified_by=instance.reviewed_by,
            )
        elif not existing.is_verified:
            existing.application = instance
            existing.is_verified = True
            existing.verified_at = timezone.now()
            existing.verified_by = instance.reviewed_by
            existing.save(
                update_fields=["application", "is_verified", "verified_at", "verified_by", "updated_at"]
            )