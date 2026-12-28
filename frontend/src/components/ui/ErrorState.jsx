import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { cn } from '../../utils/cn';

export function ErrorState({
  title = 'Something went wrong',
  message = 'Unable to load the requested information. Please try again.',
  onRetry = null,
  retryLabel = 'Try Again',
  className = '',
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center text-center py-10 px-6 rounded-card border border-[#F4C2BD] bg-semantic-error-bg/50',
        className
      )}
    >
      <div className="mb-3 p-3 rounded-full bg-semantic-error-bg text-semantic-error">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-brand-ink">{title}</h3>
      {message && (
        <p className="mt-1 max-w-md text-sm text-brand-muted">{message}</p>
      )}
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
          className="mt-4"
        >
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
