import math
from decimal import Decimal, ROUND_HALF_UP

from apps.bookings.exceptions import BookingPolicyViolation, InvalidBookingTime


CENT = Decimal("0.01")


def calculate_booking_pricing(venue_unit, start_datetime, end_datetime):
    """
    Calculate base, total, advance, and remaining booking amounts using Decimal rounding.
    """
    duration_seconds = (end_datetime - start_datetime).total_seconds()
    if duration_seconds <= 0:
        raise InvalidBookingTime(detail="End datetime must be after start datetime.")

    pricing = venue_unit.pricing
    booking_mode = venue_unit.booking_policy.booking_mode

    if booking_mode == "HOURLY":
        if duration_seconds < 1800:
            raise BookingPolicyViolation(detail="Minimum hourly booking block is 30 minutes.")
        total_blocks = Decimal(str(math.ceil(duration_seconds / 1800)))
        calculated_base_price = (pricing.base_price * total_blocks).quantize(
            CENT, rounding=ROUND_HALF_UP
        )
    elif booking_mode == "FULL_DAY":
        days = max(1, math.ceil(duration_seconds / 86400))
        calculated_base_price = (pricing.base_price * Decimal(days)).quantize(
            CENT, rounding=ROUND_HALF_UP
        )
    else:
        calculated_base_price = pricing.base_price.quantize(CENT, rounding=ROUND_HALF_UP)

    total_amount = (calculated_base_price + pricing.security_deposit).quantize(
        CENT, rounding=ROUND_HALF_UP
    )
    advance_amount = (
        total_amount * Decimal(pricing.advance_payment_percentage) / Decimal("100")
    ).quantize(CENT, rounding=ROUND_HALF_UP)
    remaining_amount = (total_amount - advance_amount).quantize(
        CENT, rounding=ROUND_HALF_UP
    )

    return {
        "base_price": calculated_base_price,
        "total_amount": total_amount,
        "advance_amount": advance_amount,
        "remaining_amount": remaining_amount,
        "duration_minutes": int(duration_seconds // 60),
    }
