import { useId } from 'react';
import { cn } from '../../utils/cn';

export function Textarea({
  label,
  id,
  error,
  hint,
  required = false,
  rows = 3,
  className = '',
  wrapperClassName = '',
  disabled = false,
  ...props
}) {
  const autoId = useId();
  const textareaId = id || autoId;
  const feedbackId = `${textareaId}-feedback`;

  return (
    <div className={cn('space-y-1.5', wrapperClassName)}>
      {label && (
        <label
          htmlFor={textareaId}
          className="block text-sm font-medium text-brand-ink"
        >
          {label}
          {required && <span className="ml-1 text-brand-coral-strong" aria-hidden="true">*</span>}
        </label>
      )}
      <textarea
        id={textareaId}
        rows={rows}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error || hint ? feedbackId : undefined}
        className={cn(
          'w-full rounded-control border bg-brand-card px-3.5 py-2.5 text-sm text-brand-ink placeholder:text-brand-muted/80',
          'transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-brand-teal/25 focus:border-brand-teal',
          'disabled:bg-brand-bg disabled:text-brand-muted disabled:cursor-not-allowed',
          error ? 'border-semantic-error focus:border-semantic-error focus:ring-semantic-error/20' : 'border-brand-border',
          className
        )}
        {...props}
      />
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
