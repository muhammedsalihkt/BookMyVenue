from io import BytesIO
from pathlib import Path

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
PROFILE_MAX_DIMENSION = 800
VENUE_IMAGE_MAX_DIMENSION = 1920
DOCUMENT_IMAGE_MAX_DIMENSION = 2000
DEFAULT_WEBP_QUALITY = 85
DOCUMENT_WEBP_QUALITY = 88


def _validate_size(uploaded_file, max_bytes: int) -> None:
    size = getattr(uploaded_file, "size", None)
    if size is not None and size > max_bytes:
        max_mb = max_bytes // (1024 * 1024)
        raise ValidationError(f"File size must not exceed {max_mb} MB.")


def is_pdf_upload(uploaded_file) -> bool:
    name = getattr(uploaded_file, "name", "") or ""
    content_type = (getattr(uploaded_file, "content_type", "") or "").lower()
    return Path(name).suffix.lower() == ".pdf" or content_type == "application/pdf"


def validate_pdf_upload(uploaded_file, *, max_bytes: int = MAX_UPLOAD_BYTES):
    _validate_size(uploaded_file, max_bytes)
    if hasattr(uploaded_file, "seek"):
        uploaded_file.seek(0)
    try:
        header = uploaded_file.read(5)
    finally:
        if hasattr(uploaded_file, "seek"):
            uploaded_file.seek(0)

    if header != b"%PDF-":
        raise ValidationError("Invalid or corrupted PDF document.")
    return uploaded_file


def convert_to_webp(
    uploaded_file,
    *,
    max_dimension: int = VENUE_IMAGE_MAX_DIMENSION,
    quality: int = DEFAULT_WEBP_QUALITY,
    max_bytes: int = MAX_UPLOAD_BYTES,
):
    """Validate and optimize an uploaded image to WebP without noticeable quality loss."""
    if uploaded_file is None:
        return None
    if getattr(uploaded_file, "_webp_optimized", False):
        return uploaded_file

    _validate_size(uploaded_file, max_bytes)

    if hasattr(uploaded_file, "seek"):
        uploaded_file.seek(0)

    try:
        with Image.open(uploaded_file) as img:
            img = ImageOps.exif_transpose(img)
            has_alpha = img.mode in ("RGBA", "LA") or (
                img.mode == "P" and "transparency" in img.info
            )
            target_mode = "RGBA" if has_alpha else "RGB"
            if img.mode != target_mode:
                img = img.convert(target_mode)

            if max(img.size) > max_dimension:
                img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

            buffer = BytesIO()
            img.save(buffer, format="WEBP", quality=quality, method=6)
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ValidationError("Invalid, corrupted, or oversized image file.") from exc
    finally:
        if hasattr(uploaded_file, "seek"):
            uploaded_file.seek(0)

    stem = Path(getattr(uploaded_file, "name", "image") or "image").stem or "image"
    optimized = ContentFile(buffer.getvalue(), name=f"{stem}.webp")
    optimized.content_type = "image/webp"
    optimized._webp_optimized = True
    return optimized


def optimize_verification_document(uploaded_file, *, max_bytes: int = MAX_UPLOAD_BYTES):
    """Keep valid PDFs intact and convert image verification documents to high-clarity WebP."""
    if uploaded_file is None:
        return None
    if is_pdf_upload(uploaded_file):
        return validate_pdf_upload(uploaded_file, max_bytes=max_bytes)
    try:
        return convert_to_webp(
            uploaded_file,
            max_dimension=DOCUMENT_IMAGE_MAX_DIMENSION,
            quality=DOCUMENT_WEBP_QUALITY,
            max_bytes=max_bytes,
        )
    except ValidationError as exc:
        raise ValidationError(
            "Verification document must be a valid image (JPG, PNG, WebP) or PDF."
        ) from exc


def optimize_uncommitted_field_file(
    instance,
    field_name: str,
    *,
    max_dimension: int = VENUE_IMAGE_MAX_DIMENSION,
    quality: int = DEFAULT_WEBP_QUALITY,
    allow_pdf: bool = False,
) -> None:
    """Ensure Django Admin or direct model saves optimize new uploads without re-downloading committed storage files."""
    field_file = getattr(instance, field_name, None)
    if not field_file or getattr(field_file, "_committed", True):
        return

    raw_file = getattr(field_file, "file", None) or field_file
    if getattr(raw_file, "_webp_optimized", False):
        return

    optimized = (
        optimize_verification_document(raw_file)
        if allow_pdf
        else convert_to_webp(raw_file, max_dimension=max_dimension, quality=quality)
    )
    if optimized is not raw_file:
        setattr(instance, field_name, optimized)
