import { apiClient } from './apiClient';

export const SUPPORTED_FIELD_TYPES = [
  'text',
  'textarea',
  'number',
  'select',
  'checkbox',
  'date',
];

export const FIELD_TYPE_META = [
  { value: 'text', label: 'Text (Short Input)' },
  { value: 'textarea', label: 'Textarea (Long Notes)' },
  { value: 'number', label: 'Number (With Optional Unit)' },
  { value: 'select', label: 'Select (Dropdown Options)' },
  { value: 'checkbox', label: 'Checkbox (Yes / No)' },
  { value: 'date', label: 'Date Picker' },
];

export const getTemplatesQueryKey = (userId, { category = '', isActive = '' } = {}) => [
  'product-templates',
  'list',
  userId || 'anonymous',
  String(category || '').trim(),
  isActive === '' || isActive === undefined ? 'all' : String(isActive),
];

export const getTemplateDetailQueryKey = (userId, templateId) => [
  'product-templates',
  'detail',
  userId || 'anonymous',
  templateId || '',
];

/**
 * Strip incompatible field configuration properties when field type changes or before payload submit.
 */
export const sanitizeFieldForType = (field, nextType = field.type) => {
  const base = {
    ...field,
    type: nextType,
    required: Boolean(field.required),
    placeholder: nextType === 'checkbox' ? '' : String(field.placeholder || ''),
    unit: nextType === 'number' ? String(field.unit || '') : '',
    options: nextType === 'select' ? [...(field.options || [])] : [],
  };
  return base;
};

/**
 * Prepare template fields payload preserving existing Mongo ObjectIds while assigning ordered positions.
 */
export const buildTemplatePayload = ({
  templateName,
  category,
  description,
  isActive = true,
  fields = [],
}) => ({
  templateName: String(templateName || '').trim(),
  category: String(category || '').trim(),
  description: String(description || '').trim(),
  isActive: Boolean(isActive),
  fields: fields.map((field, index) => {
    const clean = sanitizeFieldForType(field, field.type);
    const out = {
      label: String(clean.label || '').trim(),
      type: clean.type,
      required: Boolean(clean.required),
      placeholder: clean.placeholder.trim(),
      unit: clean.unit.trim(),
      options:
        clean.type === 'select'
          ? (clean.options || []).map((o) => String(o || '').trim()).filter(Boolean)
          : [],
      position: index,
    };

    if (clean.id) {
      out.id = clean.id;
    }
    return out;
  }),
});

/**
 * Validate template metadata + dynamic field definitions matching exact backend rules.
 */
export const validateTemplateForm = ({ templateName, category, fields = [] }) => {
  const errors = {};
  const fieldErrors = {};

  if (!String(templateName || '').trim()) {
    errors.templateName = 'Template name is required.';
  }
  if (!String(category || '').trim()) {
    errors.category = 'Craft category is required.';
  }

  const seenLabels = new Set();

  fields.forEach((field, index) => {
    const fErr = {};
    const label = String(field.label || '').trim();
    if (!label) {
      fErr.label = 'Field label is required.';
    } else {
      const key = label.toLowerCase();
      if (seenLabels.has(key)) {
        fErr.label = `Duplicate field label "${label}" is not allowed in the same template.`;
      } else {
        seenLabels.add(key);
      }
    }

    if (!SUPPORTED_FIELD_TYPES.includes(field.type)) {
      fErr.type = 'Please select a supported field type.';
    }

    if (field.type === 'select') {
      const cleanedOpts = (field.options || [])
        .map((o) => String(o || '').trim())
        .filter(Boolean);
      if (cleanedOpts.length === 0) {
        fErr.options = 'Select fields must contain at least one option.';
      } else {
        const seenOpts = new Set();
        const hasDuplicateOpt = cleanedOpts.some((opt) => {
          const k = opt.toLowerCase();
          if (seenOpts.has(k)) return true;
          seenOpts.add(k);
          return false;
        });
        if (hasDuplicateOpt) {
          fErr.options = 'Select options should not contain duplicates.';
        }
      }
    }

    if (Object.keys(fErr).length > 0) {
      fieldErrors[field.clientKey || field.id || index] = fErr;
    }
  });

  if (Object.keys(fieldErrors).length > 0) {
    errors.fields = fieldErrors;
  }

  return errors;
};

export async function getProductTemplates({ category = '', isActive = '' } = {}) {
  const params = {};
  if (String(category || '').trim()) {
    params.category = String(category).trim();
  }
  if (isActive === true || isActive === 'true') {
    params.isActive = 'true';
  } else if (isActive === false || isActive === 'false') {
    params.isActive = 'false';
  }

  const response = await apiClient.get('/product-templates', { params });
  return {
    templates: response.data?.data?.templates ?? [],
    count: response.data?.data?.count ?? 0,
  };
}

export async function getProductTemplateById(templateId) {
  const response = await apiClient.get(`/product-templates/${templateId}`);
  return response.data?.data?.template ?? null;
}

export async function createProductTemplate(formData) {
  const payload = buildTemplatePayload(formData);
  const response = await apiClient.post('/product-templates', payload);
  return response.data?.data?.template;
}

export async function updateProductTemplate(templateId, formData) {
  const payload = buildTemplatePayload(formData);
  const response = await apiClient.patch(`/product-templates/${templateId}`, payload);
  return response.data?.data?.template;
}

export async function toggleProductTemplateStatus(templateId, isActive) {
  const response = await apiClient.patch(`/product-templates/${templateId}`, {
    isActive: Boolean(isActive),
  });
  return response.data?.data?.template;
}

export async function deleteProductTemplate(templateId) {
  const response = await apiClient.delete(`/product-templates/${templateId}`);
  return response.data?.data;
}
