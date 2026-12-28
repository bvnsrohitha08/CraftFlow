import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

const SIZE_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-9 w-9',
};

export function LoadingSpinner({
  size = 'md',
  label = null,
  className = '',
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('inline-flex items-center gap-2.5 text-brand-teal', className)}
    >
      <Loader2
        className={cn('animate-spin shrink-0', SIZE_CLASSES[size] || SIZE_CLASSES.md)}
        aria-hidden="true"
      />
      {label ? (
        <span className="text-sm font-medium text-brand-muted">{label}</span>
      ) : (
        <span className="sr-only">Loading...</span>
      )}
    </div>
  );
}
