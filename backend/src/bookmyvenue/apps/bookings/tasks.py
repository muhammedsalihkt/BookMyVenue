# from celery import shared_task
# from django.utils import timezone

# from .models import BookingHold


# @shared_task
# def clear_expired_booking_holds():

#     deleted_count, _ = BookingHold.objects.filter(
#         expires_at__lte=timezone.now()
#     ).delete()

#     return f"{deleted_count} expired booking holds removed."