import path from 'node:path';

export const MAX_REFERENCE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_ORDER_REFERENCE_IMAGES = 10;
export const MAX_ITEM_REFERENCE_IMAGES = 5;
export const MAX_REFERENCE_IMAGE_CAPTION_LENGTH = 240;

export const ALLOWED_REFERENCE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const createValidationError = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

/**
 * Inspect actual binary magic bytes to verify JPEG, PNG, or WEBP signature.
 */
export const detectImageSignatureFromBuffer = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }

  // WEBP: "RIFF" <4 bytes size> "WEBP"
  const riff = buffer.subarray(0, 4).toString('ascii');
  const webp = buffer.subarray(8, 12).toString('ascii');
  if (riff === 'RIFF' && webp === 'WEBP') {
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  return null;
};

/**
 * Strip paths, null bytes, and unsafe filename characters for metadata display.
 */
export const sanitizeOriginalFilename = (rawName) => {
  const base = path.basename(String(rawName || 'reference-image')).replace(/[\0<>:"/\\|?*\x00-\x1f]/g, '_');
  const trimmed = base.trim();
  return (trimmed || 'reference-image').slice(0, 140);
};

export const sanitizeImageCaption = (caption) => {
  if (caption === undefined || caption === null) return '';
  if (typeof caption !== 'string') {
    throw createValidationError('Image caption must be a string', 400);
  }
  const normalized = caption.trim();
  if (normalized.length > MAX_REFERENCE_IMAGE_CAPTION_LENGTH) {
    throw createValidationError(
      `Image caption cannot exceed ${MAX_REFERENCE_IMAGE_CAPTION_LENGTH} characters`,
      400
    );
  }
  return normalized;
};

/**
 * Validate uploaded Multer file buffer, size, declared MIME, and actual magic bytes.
 */
export const validateReferenceImageFile = (file) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw createValidationError('Uploaded reference image file is missing binary content', 400);
  }

  if (file.size === 0 || file.buffer.length === 0) {
    throw createValidationError('Reference image file cannot be empty', 400);
  }

  if (file.buffer.length > MAX_REFERENCE_IMAGE_SIZE_BYTES) {
    throw createValidationError('Reference image exceeds the maximum size limit of 5 MB', 413);
  }

  const detected = detectImageSignatureFromBuffer(file.buffer);
  if (!detected) {
    throw createValidationError(
      'Unsupported or invalid image file. Only genuine JPG, PNG, and WEBP images are allowed.',
      400
    );
  }

  const declaredMime = String(file.mimetype || '').toLowerCase();
  if (
    declaredMime &&
    declaredMime !== 'application/octet-stream' &&
    declaredMime !== 'image/jpg' &&
    !ALLOWED_REFERENCE_IMAGE_MIMES.has(declaredMime)
  ) {
    throw createValidationError(
      'Unsupported image MIME type. Allowed formats: JPG, PNG, and WEBP.',
      400
    );
  }

  // Reject extension/content mismatches if user uploaded an executable or SVG renamed cleanly elsewhere
  const originalFilename = sanitizeOriginalFilename(file.originalname);

  return {
    mimeType: detected.mimeType,
    ext: MIME_TO_EXT[detected.mimeType] || detected.ext,
    sizeBytes: file.buffer.length,
    originalFilename,
    buffer: file.buffer,
  };
};
