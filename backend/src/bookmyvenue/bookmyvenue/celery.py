# import os

# from celery import Celery
# from celery.schedules import crontab


# os.environ.setdefault(
#     "DJANGO_SETTINGS_MODULE",
#     "bookmyvenue.settings"
# )

# app = Celery("bookmyvenue")

# app.config_from_object(
#     "django.conf:settings",
#     namespace="CELERY"
# )

# app.autodiscover_tasks()

# app.conf.beat_schedule = {

#     "clear-booking-holds-every-minute": {

#         "task": "apps.bookings.tasks.clear_expired_booking_holds",

#         "schedule": 60.0,

#     },

# }