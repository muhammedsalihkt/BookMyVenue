const loadImageElement = (file) =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });

const canvasToWebpBlob = (canvas, quality) =>
  new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob((blob) => resolve(blob), 'image/webp', quality);
  });

/**
 * Resize oversized images and convert to WebP before upload to speed up transfers.
 * Non-image files (e.g., PDFs) pass through unchanged, and any failure safely falls back to the original file.
 */
export async function optimizeImageForUpload(
  file,
  { maxDimension = 1920, quality = 0.85 } = {}
) {
  if (
    !file ||
    !(file instanceof File) ||
    !file.type?.startsWith('image/') ||
    file.type === 'image/svg+xml'
  ) {
    return file;
  }

  let bitmap = null;
  try {
    let source;
    let width;
    let height;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      const img = await loadImageElement(file);
      source = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
    }

    if (!width || !height) return file;

    const maxSide = Math.max(width, height);
    const scale = maxSide > maxDimension ? maxDimension / maxSide : 1;
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const blob = await canvasToWebpBlob(canvas, quality);
    if (!blob || blob.type !== 'image/webp') {
      return file;
    }

    if (file.type === 'image/webp' && scale === 1 && blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^/.]+$/, '') || 'image';
    return new File([blob], `${baseName}.webp`, {
      type: 'image/webp',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}
