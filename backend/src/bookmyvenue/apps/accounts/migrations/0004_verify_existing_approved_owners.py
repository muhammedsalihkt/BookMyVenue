from django.db import migrations
from django.utils import timezone


def mark_approved_owners_verified(apps, schema_editor):
    OwnerProfile = apps.get_model("accounts", "OwnerProfile")
    OwnerProfile.objects.filter(
        is_verified=False,
        application__application_status="APPROVED",
    ).update(is_verified=True, verified_at=timezone.now())


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0003_rename_default_state_customerprofile_default_district"),
    ]

    operations = [
        migrations.RunPython(
            mark_approved_owners_verified,
            migrations.RunPython.noop,
        ),
    ]
