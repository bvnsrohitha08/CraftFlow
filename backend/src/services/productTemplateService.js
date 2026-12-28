import mongoose from 'mongoose';
import ProductTemplate, { SUPPORTED_FIELD_TYPES } from '../models/ProductTemplate.js';

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const validateObjectId = (id, label = 'ID') => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw createError(`Invalid ${label}`, 400);
  }
};

const normalizeRequiredString = (value, fieldLabel) => {
  if (value === undefined || value === null || typeof value !== 'string' || !value.trim()) {
    throw createError(`${fieldLabel} is required`, 400);
  }
  return value.trim();
};

const normalizeOptionalString = (value) => {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw createError('Expected string value for optional text field', 400);
  }
  return value.trim();
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Validate, deduplicate (by case-insensitive label), and order customizable fields.
 */
const validateAndNormalizeFields = (fields) => {
  if (!Array.isArray(fields)) {
    throw createError('Fields must be an array', 400);
  }

  const seenLabels = new Set();
  const normalized = fields.map((field, index) => {
    if (!field || typeof field !== 'object' || Array.isArray(field)) {
      throw createError('Each field definition must be an object', 400);
    }

    const label = normalizeRequiredString(field.label, 'Field label');
    const labelKey = label.toLowerCase();
    if (seenLabels.has(labelKey)) {
      throw createError(`Duplicate field label "${label}" is not allowed within a template`, 400);
    }
    seenLabels.add(labelKey);

    if (typeof field.type !== 'string' || !SUPPORTED_FIELD_TYPES.includes(field.type.trim())) {
      throw createError(
        `Unsupported field type "${field.type}". Supported types: ${SUPPORTED_FIELD_TYPES.join(', ')}`,
        400
      );
    }
    const type = field.type.trim();

    if (field.required !== undefined && typeof field.required !== 'boolean') {
      throw createError(`Field "${label}" required flag must be a boolean`, 400);
    }

    let position = index;
    if (field.position !== undefined) {
      if (typeof field.position !== 'number' || !Number.isFinite(field.position)) {
        throw createError(`Field "${label}" position must be a valid number`, 400);
      }
      position = field.position;
    }

    let options = [];
    if (type === 'select') {
      if (!Array.isArray(field.options) || field.options.length === 0) {
        throw createError(`Select field "${label}" must contain at least one option`, 400);
      }
      options = field.options.map((opt) => {
        if (typeof opt !== 'string' || !opt.trim()) {
          throw createError(`Select field "${label}" options must be non-empty strings`, 400);
        }
        return opt.trim();
      });
    } else if (field.options !== undefined && !Array.isArray(field.options)) {
      throw createError(`Field "${label}" options must be an array`, 400);
    }

    const normalizedField = {
      label,
      type,
      required: Boolean(field.required),
      placeholder: normalizeOptionalString(field.placeholder),
      options,
      unit: normalizeOptionalString(field.unit),
      position,
      _inputOrder: index,
    };

    const existingId = field.id || field._id;
    if (existingId && mongoose.Types.ObjectId.isValid(existingId)) {
      normalizedField._id = existingId;
    }

    return normalizedField;
  });

  // Maintain explicit field ordering via position ascending (preserving input order for ties)
  normalized.sort((a, b) => {
    if (a.position !== b.position) return a.position - b.position;
    return a._inputOrder - b._inputOrder;
  });

  return normalized.map(({ _inputOrder, ...rest }) => rest);
};

/**
 * Find a product template owned by the authenticated artisan or throw 404.
 */
const findOwnedTemplateOrFail = async (ownerId, templateId) => {
  validateObjectId(templateId, 'template ID');

  const template = await ProductTemplate.findOne({ _id: templateId, ownerId });
  if (!template) {
    throw createError('Product template not found', 404);
  }
  return template;
};

/**
 * Create a new ProductTemplate for the authenticated OWNER.
 */
export const createProductTemplate = async (ownerId, data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw createError('Invalid product template payload', 400);
  }

  const templateName = normalizeRequiredString(data.templateName, 'Template name');
  const category = normalizeRequiredString(data.category, 'Category');
  const description = normalizeOptionalString(data.description);

  if (data.isActive !== undefined && typeof data.isActive !== 'boolean') {
    throw createError('isActive must be a boolean', 400);
  }

  const fields = data.fields !== undefined ? validateAndNormalizeFields(data.fields) : [];

  const template = await ProductTemplate.create({
    ownerId,
    templateName,
    category,
    description,
    fields,
    isActive: data.isActive !== undefined ? data.isActive : true,
  });

  return template.toJSON();
};

/**
 * List ProductTemplates belonging to the authenticated OWNER with optional filters.
 */
export const getProductTemplatesByOwner = async (ownerId, filters = {}) => {
  const query = { ownerId };

  if (filters.category !== undefined && String(filters.category).trim() !== '') {
    const trimmedCategory = String(filters.category).trim();
    query.category = new RegExp(`^${escapeRegex(trimmedCategory)}$`, 'i');
  }

  if (filters.isActive !== undefined && filters.isActive !== '') {
    if (typeof filters.isActive === 'boolean') {
      query.isActive = filters.isActive;
    } else if (filters.isActive === 'true') {
      query.isActive = true;
    } else if (filters.isActive === 'false') {
      query.isActive = false;
    } else {
      throw createError('Invalid isActive filter value; expected true or false', 400);
    }
  }

  const templates = await ProductTemplate.find(query).sort({ createdAt: -1 });
  return templates.map((template) => template.toJSON());
};

/**
 * Get a single ProductTemplate belonging to the authenticated OWNER.
 */
export const getProductTemplateById = async (ownerId, templateId) => {
  const template = await findOwnedTemplateOrFail(ownerId, templateId);
  return template.toJSON();
};

/**
 * Update a ProductTemplate belonging to the authenticated OWNER.
 */
export const updateProductTemplateById = async (ownerId, templateId, updateData) => {
  if (!updateData || typeof updateData !== 'object' || Array.isArray(updateData)) {
    throw createError('Invalid update payload', 400);
  }

  const template = await findOwnedTemplateOrFail(ownerId, templateId);

  if (updateData.templateName !== undefined) {
    template.templateName = normalizeRequiredString(updateData.templateName, 'Template name');
  }

  if (updateData.category !== undefined) {
    template.category = normalizeRequiredString(updateData.category, 'Category');
  }

  if (updateData.description !== undefined) {
    template.description = normalizeOptionalString(updateData.description);
  }

  if (updateData.isActive !== undefined) {
    if (typeof updateData.isActive !== 'boolean') {
      throw createError('isActive must be a boolean', 400);
    }
    template.isActive = updateData.isActive;
  }

  if (updateData.fields !== undefined) {
    template.fields = validateAndNormalizeFields(updateData.fields);
  }

  await template.save();
  return template.toJSON();
};

/**
 * Delete a ProductTemplate belonging to the authenticated OWNER.
 */
export const deleteProductTemplateById = async (ownerId, templateId) => {
  const template = await findOwnedTemplateOrFail(ownerId, templateId);
  await ProductTemplate.deleteOne({ _id: template._id, ownerId });
  return { id: template._id.toString() };
};
