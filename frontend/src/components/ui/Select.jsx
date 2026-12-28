import { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../utils/cn';

export function Select({
  label,
  id,
  options = [],
  placeholder = 'Select an option',
  error,
  hint,
  required = false,
  className = '',
  wrapperClassName = '',
  disabled = false,
  ...props
}) {
  const autoId = useId();
  const selectId = id || autoId;
  const feedbackId = `${selectId}-feedback`;

  return (
    <div className={cn('space-y-1.5', wrapperClassName)}>
      {label && (
        <label
          htmlFor={selectId}
          className="block text-sm font-medium text-brand-ink"
        >
          {label}
          {required && <span className="ml-1 text-brand-coral-strong" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error || hint ? feedbackId : undefined}
          className={cn(
            'w-full min-w-0 max-w-full truncate h-10 appearance-none rounded-control border bg-brand-card pl-3.5 pr-9 text-sm text-brand-ink',
            'transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-brand-teal/25 focus:border-brand-teal',
            'disabled:bg-brand-bg disabled:text-brand-muted disabled:cursor-not-allowed',
            error ? 'border-semantic-error focus:border-semantic-error focus:ring-semantic-error/20' : 'border-brand-border',
            className
          )}
          {...props}
        >
          {placeholder && (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          )}
          {options.map((opt) => {
            const optionValue = typeof opt === 'object' ? opt.value : opt;
            const optionLabel = typeof opt === 'object' ? opt.label : opt;
            return (
              <option key={optionValue} value={optionValue}>
                {optionLabel}
              </option>
            );
          })}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-brand-muted"
          aria-hidden="true"
        />
      </div>
      {(error || hint) && (
        <p
          id={feedbackId}
          className={cn(
            'text-xs',
            error ? 'text-semantic-error font-medium' : 'text-brand-muted'
          )}
        >
          {error || hint}
        </p>
      )}
    </div>
  );
}
