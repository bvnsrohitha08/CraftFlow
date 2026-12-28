import { cn } from '../../utils/cn';
import { Checkbox, Input, Select, Textarea } from '../ui';

export const defaultGetTemplateFieldKey = (field, index = 0) =>
  String(field?.id || field?.clientKey || field?.label || index);

/**
 * Validate dynamic customization values against template field definitions.
 * Ready for reuse during Step 13.8 multi-item order creation.
 */
export function validateDynamicCustomizationValues(
  fields = [],
  values = {},
  getFieldKey = defaultGetTemplateFieldKey
) {
  const errors = {};
  fields.forEach((field, index) => {
    if (!field?.required) return;
    const key = getFieldKey(field, index);
    const val = values[key];

    if (field.type === 'checkbox') {
      if (val !== true) {
        errors[key] = `"${field.label}" must be checked.`;
      }
      return;
    }

    if (field.type === 'number') {
      if (val === undefined || val === null || String(val).trim() === '') {
        errors[key] = `"${field.label}" is required.`;
      } else if (Number.isNaN(Number(val))) {
        errors[key] = `"${field.label}" must be a valid number.`;
      }
      return;
    }

    if (val === undefined || val === null || String(val).trim() === '') {
      errors[key] = `"${field.label}" is required.`;
    }
  });
  return errors;
}

/**
 * Reusable dynamic renderer supporting all 6 CraftFlow customization field types:
 * text, textarea, number (with unit), select, checkbox, date.
 */
export function DynamicTemplateRenderer({
  fields = [],
  values = {},
  onChange,
  errors = {},
  getFieldKey = defaultGetTemplateFieldKey,
  disabled = false,
  idPrefix = 'dynamic-field',
  emptyMessage = 'Add customization fields to preview how this template will look during order creation.',
  className = '',
}) {
  if (!fields || fields.length === 0) {
    return (
      <div
        className={cn(
          'rounded-xl border border-dashed border-brand-border bg-[#F7FBFA] px-4 py-8 text-center',
          className
        )}
      >
        <p className="text-xs sm:text-sm font-medium text-brand-ink">
          No customization fields defined yet
        </p>
        <p className="text-xs text-brand-muted mt-1">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className={cn('space-y-4', className)}>
      {fields.map((field, index) => {
        const key = getFieldKey(field, index);
        const inputId = `${idPrefix}-${key}`;
        const labelText = field.label?.trim() || `Untitled Field #${index + 1}`;
        const errorText = errors[key];
        const rawVal = values[key];

        if (field.type === 'textarea') {
          return (
            <Textarea
              key={key}
              id={inputId}
              name={key}
              label={labelText}
              required={Boolean(field.required)}
              placeholder={field.placeholder || `Enter ${labelText.toLowerCase()}...`}
              value={rawVal ?? ''}
              onChange={(e) => onChange?.(key, e.target.value)}
              error={errorText}
              disabled={disabled}
              rows={3}
            />
          );
        }

        if (field.type === 'number') {
          const hasUnit = Boolean(field.unit && field.unit.trim());
          return (
            <Input
              key={key}
              id={inputId}
              name={key}
              type="number"
              step="any"
              label={labelText}
              required={Boolean(field.required)}
              placeholder={field.placeholder || '0'}
              value={rawVal ?? ''}
              onChange={(e) => onChange?.(key, e.target.value)}
              error={errorText}
              disabled={disabled}
              className={hasUnit ? 'pr-20' : ''}
              rightElement={
                hasUnit ? (
                  <span className="px-2 py-0.5 rounded-md bg-brand-mint-subtle border border-brand-border text-[11px] font-semibold text-brand-teal">
                    {field.unit.trim()}
                  </span>
                ) : null
              }
            />
          );
        }

        if (field.type === 'select') {
          const validOptions = (field.options || []).filter((opt) => String(opt).trim() !== '');
          return (
            <Select
              key={key}
              id={inputId}
              name={key}
              label={labelText}
              required={Boolean(field.required)}
              placeholder={field.placeholder || 'Select an option'}
              options={validOptions}
              value={rawVal ?? ''}
              onChange={(e) => onChange?.(key, e.target.value)}
              error={errorText}
              disabled={disabled}
            />
          );
        }

        if (field.type === 'checkbox') {
          return (
            <div
              key={key}
              className="rounded-xl border border-brand-border/80 bg-[#F9FCFB] px-3.5 py-2.5"
            >
              <Checkbox
                id={inputId}
                name={key}
                label={
                  <span>
                    {labelText}
                    {field.required && (
                      <span className="ml-1 text-brand-coral-strong" aria-hidden="true">
                        *
                      </span>
                    )}
                  </span>
                }
                checked={Boolean(rawVal)}
                onChange={(e) => onChange?.(key, e.target.checked)}
                error={errorText}
                disabled={disabled}
              />
            </div>
          );
        }

        if (field.type === 'date') {
          return (
            <Input
              key={key}
              id={inputId}
              name={key}
              type="date"
              label={labelText}
              required={Boolean(field.required)}
              value={rawVal ?? ''}
              onChange={(e) => onChange?.(key, e.target.value)}
              error={errorText}
              disabled={disabled}
            />
          );
        }

        return (
          <Input
            key={key}
            id={inputId}
            name={key}
            type="text"
            label={labelText}
            required={Boolean(field.required)}
            placeholder={field.placeholder || `Enter ${labelText.toLowerCase()}...`}
            value={rawVal ?? ''}
            onChange={(e) => onChange?.(key, e.target.value)}
            error={errorText}
            disabled={disabled}
          />
        );
      })}
    </div>
  );
}
