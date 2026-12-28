import multer from 'multer';
import {
  MAX_ORDER_REFERENCE_IMAGES,
  MAX_REFERENCE_IMAGE_SIZE_BYTES,
} from '../utils/imageValidation.js';

const memoryStorage = multer.memoryStorage();

const createBadRequestError = (message, statusCode = 400) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const orderCreateUploader = multer({
  storage: memoryStorage,
  limits: {
    fileSize: MAX_REFERENCE_IMAGE_SIZE_BYTES,
    files: 65,
    fieldSize: 512 * 1024,
  },
});

const referenceImagesUploader = multer({
  storage: memoryStorage,
  limits: {
    fileSize: MAX_REFERENCE_IMAGE_SIZE_BYTES,
    files: MAX_ORDER_REFERENCE_IMAGES,
    fieldSize: 64 * 1024,
  },
});

/**
 * Parse multipart/form-data for POST /api/orders when multipart is sent, while preserving
 * 100% compatibility with standard application/json order creation payloads.
 */
export const optionalOrderMultipartUpload = (req, res, next) => {
  if (!req.is('multipart/form-data')) {
    return next();
  }

  orderCreateUploader.any()(req, res, (err) => {
    if (err) {
      return next(err);
    }

    if (typeof req.body?.payload === 'string') {
      try {
        const parsed = JSON.parse(req.body.payload);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return next(createBadRequestError('Multipart order payload must be a JSON object', 400));
        }
        req.body = {
          ...parsed,
          ...(req.body.orderImageCaptions !== undefined && parsed.orderImageCaptions === undefined
            ? { orderImageCaptions: req.body.orderImageCaptions }
            : {}),
          ...(req.body.itemImageCaptionsByIndex !== undefined &&
          parsed.itemImageCaptionsByIndex === undefined
            ? { itemImageCaptionsByIndex: req.body.itemImageCaptionsByIndex }
            : {}),
        };
      } catch {
        return next(createBadRequestError('Invalid JSON in multipart order payload', 400));
      }
    }

    // Validate expected upload field names early before entering service layer
    const files = Array.isArray(req.files) ? req.files : [];
    for (const file of files) {
      const fieldname = file.fieldname || '';
      const isOrderField = fieldname === 'orderImages' || fieldname === 'orderImages[]';
      const isItemField = /^itemImages_(\d+)$/.test(fieldname) || /^itemImages\[(\d+)\]$/.test(fieldname);
      if (!isOrderField && !isItemField) {
        return next(
          createBadRequestError(`Unexpected upload field "${fieldname}"`, 400)
        );
      }
    }

    return next();
  });
};

/**
 * Parse multipart/form-data for adding reference images to an existing order or item.
 */
export const uploadReferenceImagesMiddleware = (req, res, next) => {
  referenceImagesUploader.array('images', MAX_ORDER_REFERENCE_IMAGES)(req, res, (err) => {
    if (err) {
      return next(err);
    }
    return next();
  });
};
