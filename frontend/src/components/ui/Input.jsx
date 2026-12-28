import { useId } from 'react';
import { cn } from '../../utils/cn';

export function Input({
  label,
  id,
  error,
  hint,
  required = false,
  leftIcon = null,
  rightElement = null,
  className = '',
  wrapperClassName = '',
  disabled = false,
  ...props
}) {
  const autoId = useId();
  const inputId = id || autoId;
  const feedbackId = `${inputId}-feedback`;

  return (
    <div className={cn('space-y-1.5', wrapperClassName)}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-brand-ink"
        >
          {label}
          {required && <span className="ml-1 text-brand-coral-strong" aria-hidden="true">*</span>}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="pointer-events-none absolute left-3 text-brand-muted">
            {leftIcon}
          </span>
        )}
        <input
          id={inputId}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error || hint ? feedbackId : undefined}
          className={cn(
            'w-full h-10 rounded-control border bg-brand-card px-3.5 text-sm text-brand-ink placeholder:text-brand-muted/80',
            'transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-brand-teal/25 focus:border-brand-teal',
            'disabled:bg-brand-bg disabled:text-brand-muted disabled:cursor-not-allowed',
            error ? 'border-semantic-error focus:border-semantic-error focus:ring-semantic-error/20' : 'border-brand-border',
            leftIcon && 'pl-9',
            rightElement && 'pr-9',
            className
          )}
          {...props}
        />
        {rightElement && (
          <div className="absolute right-2 flex items-center">{rightElement}</div>
        )}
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
