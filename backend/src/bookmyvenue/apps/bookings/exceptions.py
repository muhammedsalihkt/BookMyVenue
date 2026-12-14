from rest_framework.exceptions import APIException
from rest_framework import status


class SlotAlreadyBooked(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "The selected slot is already booked."
    default_code = "slot_already_booked"


class VenueClosed(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "The venue is closed during the selected time."
    default_code = "venue_closed"


class BufferTimeViolation(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "The selected slot violates the venue buffer time."
    default_code = "buffer_time_violation"


class BookingPolicyViolation(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "The booking does not satisfy the venue booking policy."
    default_code = "booking_policy_violation"


class VenueBlocked(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "The venue is blocked for the selected period."
    default_code = "venue_blocked"


class BookingHoldExists(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Another customer is currently booking this slot."
    default_code = "booking_hold_exists"


class InvalidBookingTime(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Invalid booking start or end time."
    default_code = "invalid_booking_time"





# ==========================
# Payment Exceptions
# ==========================

class PaymentNotFound(APIException):
    status_code = status.HTTP_404_NOT_FOUND
    default_detail = "Payment not found."
    default_code = "payment_not_found"


class InvalidPaymentStatus(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Invalid payment status."
    default_code = "invalid_payment_status"


class PaymentVerificationFailed(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Payment verification failed."
    default_code = "payment_verification_failed"


class PaymentAlreadyProcessed(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "Payment has already been processed."
    default_code = "payment_already_processed"


class PaymentExpired(APIException):
    status_code = status.HTTP_410_GONE
    default_detail = "Payment session has expired."
    default_code = "payment_expired"


class RefundNotAllowed(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "This payment cannot be refunded."
    default_code = "refund_not_allowed"


class PaymentAlreadyRefunded(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "This payment has already been refunded."
    default_code = "payment_already_refunded"


class InvalidRefundAmount(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Invalid refund amount."
    default_code = "invalid_refund_amount"


class RazorpayWebhookVerificationFailed(APIException):
    status_code = status.HTTP_400_BAD_REQUEST
    default_detail = "Invalid Razorpay webhook signature."
    default_code = "razorpay_webhook_verification_failed"


class RazorpayOrderCreationFailed(APIException):
    status_code = status.HTTP_500_INTERNAL_SERVER_ERROR
    default_detail = "Unable to create Razorpay order."
    default_code = "razorpay_order_creation_failed"