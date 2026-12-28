import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ListPlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  FIELD_TYPE_META,
  sanitizeFieldForType,
} from '../../services/productTemplateService';
import { Button, Checkbox, IconButton, Input, Select } from '../ui';

const UNIT_SUGGESTIONS = ['cm', 'inches', 'mm', 'grams', 'ml', 'm'];

function SelectOptionsEditor({
  fieldKey,
  options = [],
  onChange,
  error = '',
  disabled = false,
}) {
  const [draftOption, setDraftOption] = useState('');
  const [localError, setLocalError] = useState('');

  const handleAddOption = () => {
    const trimmed = draftOption.trim();
    if (!trimmed) {
      setLocalError('Option text cannot be empty.');
      return;
    }
    const exists = options.some(
      (opt) => opt.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setLocalError(`Option "${trimmed}" already exists.`);
      return;
    }
    setLocalError('');
    onChange([...options, trimmed]);
    setDraftOption('');
  };

  const handleRemoveOption = (idx) => {
    onChange(options.filter((_, i) => i !== idx));
  };

  return (
    <div className="rounded-xl border border-brand-border/90 bg-[#F8FCFA] p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-brand-ink flex items-center gap-1.5">
          <ListPlus className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
          Dropdown Options <span className="text-brand-coral-strong">*</span>
        </span>
        <span className="text-[11px] text-brand-muted">
          {options.length} {options.length === 1 ? 'option' : 'options'}
        </span>
      </div>

      <div className="flex items-start gap-2">
        <Input
          id={`select-opt-draft-${fieldKey}`}
          name={`selectOptionDraft-${fieldKey}`}
          value={draftOption}
          onChange={(e) => {
            setDraftOption(e.target.value);
            if (localError) setLocalError('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAddOption();
            }
          }}
          placeholder="Type an option and press Add..."
          wrapperClassName="flex-1"
          disabled={disabled}
        />
        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={handleAddOption}
          disabled={disabled}
          leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          Add
        </Button>
      </div>

      {(localError || error) && (
        <p className="text-xs font-medium text-semantic-error">
          {localError || error}
        </p>
      )}

      {options.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {options.map((opt, idx) => (
            <span
              key={`${opt}-${idx}`}
              className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-brand-card border border-brand-border text-xs font-medium text-brand-ink"
            >
              <span>{opt}</span>
              <button
                type="button"
                aria-label={`Remove option ${opt}`}
                disabled={disabled}
                onClick={() => handleRemoveOption(idx)}
                className="p-0.5 rounded-full text-brand-muted hover:text-semantic-error hover:bg-semantic-error-bg transition-colors"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function TemplateFieldBuilder({
  fields = [],
  fieldErrors = {},
  onAddField,
  onUpdateField,
  onMoveField,
  onRemoveField,
  disabled = false,
}) {
  return (
    <div className="space-y-4">
      {fields.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-brand-border bg-[#F8FCFA] px-5 py-8 text-center">
          <p className="text-sm font-semibold text-brand-ink">
            No customization fields added yet
          </p>
          <p className="text-xs text-brand-muted max-w-md mx-auto mt-1">
            Add custom fields (text, textarea, number with units, dropdown choices, checkboxes, or dates) tailored to your product.
          </p>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={onAddField}
            disabled={disabled}
            className="mt-4"
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            Add First Field
          </Button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {fields.map((field, index) => {
            const key = field.clientKey || field.id || String(index);
            const fErr = fieldErrors[key] || {};
            const isFirst = index === 0;
            const isLast = index === fields.length - 1;

            return (
              <div
                key={key}
                className="rounded-2xl border border-brand-border bg-brand-card p-4 shadow-[0_1px_6px_rgba(38,61,59,0.035)] space-y-3.5"
              >
                {/* Field Header Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-brand-border/70">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center h-6 min-w-6 px-2 rounded-full bg-brand-teal text-white text-xs font-bold tabular-nums">
                      #{index + 1}
                    </span>
                    <span className="text-xs font-semibold text-brand-muted uppercase tracking-wide">
                      {FIELD_TYPE_META.find((t) => t.value === field.type)?.label ||
                        field.type}
                    </span>
                    {field.id && (
                      <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-brand-mint-subtle text-[10.5px] font-medium text-brand-teal">
                        Saved ID preserved
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <IconButton
                      icon={<ArrowUp className="h-4 w-4" aria-hidden="true" />}
                      label={`Move field ${index + 1} up`}
                      onClick={() => onMoveField(index, index - 1)}
                      disabled={disabled || isFirst}
                      size="sm"
                    />
                    <IconButton
                      icon={<ArrowDown className="h-4 w-4" aria-hidden="true" />}
                      label={`Move field ${index + 1} down`}
                      onClick={() => onMoveField(index, index + 1)}
                      disabled={disabled || isLast}
                      size="sm"
                    />
                    <IconButton
                      icon={
                        <Trash2
                          className="h-4 w-4 text-semantic-error"
                          aria-hidden="true"
                        />
                      }
                      label={`Remove field ${index + 1}`}
                      onClick={() => onRemoveField(index)}
                      disabled={disabled}
                      size="sm"
                    />
                  </div>
                </div>

                {/* Primary Field Configuration */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-start">
                  <Input
                    id={`field-label-${key}`}
                    name={`fieldLabel-${key}`}
                    label="Field Label"
                    required
                    wrapperClassName="sm:col-span-6"
                    value={field.label}
                    onChange={(e) =>
                      onUpdateField(index, { ...field, label: e.target.value })
                    }
                    error={fErr.label}
                    placeholder="e.g. Custom Engraving, Hoop Size, Glaze Color..."
                    disabled={disabled}
                  />

                  <Select
                    id={`field-type-${key}`}
                    name={`fieldType-${key}`}
                    label="Field Type"
                    required
                    wrapperClassName="sm:col-span-6"
                    options={FIELD_TYPE_META}
                    value={field.type}
                    onChange={(e) => {
                      const nextField = sanitizeFieldForType(field, e.target.value);
                      onUpdateField(index, nextField);
                    }}
                    error={fErr.type}
                    disabled={disabled}
                  />
                </div>

                {/* Placeholder & Type-Specific Settings */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
                  {field.type !== 'checkbox' && (
                    <Input
                      id={`field-placeholder-${key}`}
                      name={`fieldPlaceholder-${key}`}
                      label="Placeholder (optional)"
                      wrapperClassName={
                        field.type === 'number' ? 'sm:col-span-7' : 'sm:col-span-12'
                      }
                      value={field.placeholder || ''}
                      onChange={(e) =>
                        onUpdateField(index, {
                          ...field,
                          placeholder: e.target.value,
                        })
                      }
                      placeholder={
                        field.type === 'select'
                          ? 'e.g. Choose an option'
                          : 'Helpful input hint for order entry...'
                      }
                      disabled={disabled}
                    />
                  )}

                  {field.type === 'number' && (
                    <div className="sm:col-span-5 space-y-1.5">
                      <Input
                        id={`field-unit-${key}`}
                        name={`fieldUnit-${key}`}
                        label="Unit (optional)"
                        value={field.unit || ''}
                        onChange={(e) =>
                          onUpdateField(index, { ...field, unit: e.target.value })
                        }
                        placeholder="e.g. cm, inches, grams"
                        disabled={disabled}
                      />
                      <div className="flex flex-wrap gap-1">
                        {UNIT_SUGGESTIONS.map((unitOpt) => (
                          <button
                            key={unitOpt}
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              onUpdateField(index, { ...field, unit: unitOpt })
                            }
                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium border transition-colors ${
                              (field.unit || '').trim() === unitOpt
                                ? 'bg-brand-teal text-white border-brand-teal'
                                : 'bg-[#F4F9F7] text-brand-muted border-brand-border hover:text-brand-ink'
                            }`}
                          >
                            {unitOpt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {field.type === 'select' && (
                  <SelectOptionsEditor
                    fieldKey={key}
                    options={field.options || []}
                    onChange={(nextOptions) =>
                      onUpdateField(index, { ...field, options: nextOptions })
                    }
                    error={fErr.options}
                    disabled={disabled}
                  />
                )}

                <div className="pt-1">
                  <Checkbox
                    id={`field-required-${key}`}
                    name={`fieldRequired-${key}`}
                    label="Required field during order creation"
                    checked={Boolean(field.required)}
                    onChange={(e) =>
                      onUpdateField(index, { ...field, required: e.target.checked })
                    }
                    disabled={disabled}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {fields.length > 0 && (
        <div className="pt-1">
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={onAddField}
            disabled={disabled}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            Add Customization Field
          </Button>
        </div>
      )}
    </div>
  );
}
