import { Sparkles } from 'lucide-react';
import { cn } from '../../utils/cn';

export function EmptyState({
  icon = null,
  title = 'Nothing here yet',
  description = '',
  action = null,
  className = '',
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center py-12 px-6 rounded-card border border-dashed border-brand-border bg-brand-card',
        className
      )}
    >
      <div className="mb-3 p-3.5 rounded-full bg-brand-mint-subtle text-brand-teal">
        {icon || <Sparkles className="h-6 w-6" aria-hidden="true" />}
      </div>
      <h3 className="text-base font-semibold text-brand-ink">{title}</h3>
      {description && (
        <p className="mt-1 max-w-md text-sm text-brand-muted">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
