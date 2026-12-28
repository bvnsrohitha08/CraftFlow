import { useId } from 'react';
import { cn } from '../../utils/cn';

export function Checkbox({
  label,
  description,
  id,
  error,
  disabled = false,
  className = '',
  ...props
}) {
  const autoId = useId();
  const checkboxId = id || autoId;

  return (
    <div className={cn('space-y-1', className)}>
      <label
        htmlFor={checkboxId}
        className={cn(
          'inline-flex items-start gap-2.5 cursor-pointer select-none',
          disabled && 'cursor-not-allowed opacity-60'
        )}
      >
        <input
          id={checkboxId}
          type="checkbox"
          disabled={disabled}
          className={cn(
            'mt-0.5 h-4 w-4 rounded border-brand-border text-brand-teal accent-brand-teal',
            'focus:ring-2 focus:ring-brand-teal focus:ring-offset-1'
          )}
          {...props}
        />
        {(label || description) && (
          <span className="text-sm leading-snug">
            {label && <span className="block font-medium text-brand-ink">{label}</span>}
            {description && <span className="block text-xs text-brand-muted">{description}</span>}
          </span>
        )}
      </label>
      {error && <p className="text-xs text-semantic-error font-medium">{error}</p>}
    </div>
  );
}
