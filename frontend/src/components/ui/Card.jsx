import { cn } from '../../utils/cn';

export function Card({ children, className = '', padding = true, ...props }) {
  return (
    <div
      className={cn(
        'bg-brand-card rounded-2xl border border-brand-border shadow-[0_2px_12px_rgba(38,61,59,0.045)]',
        padding && 'p-5',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className = '', action = null }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 mb-4', className)}>
      <div className="space-y-0.5">{children}</div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function CardTitle({ children, className = '', serif = true }) {
  return (
    <h3
      className={cn(
        'font-bold text-brand-ink tracking-tight',
        serif ? 'font-display text-[17px]' : 'text-base font-semibold',
        className
      )}
    >
      {children}
    </h3>
  );
}

export function CardDescription({ children, className = '' }) {
  return (
    <p className={cn('text-xs text-brand-muted', className)}>{children}</p>
  );
}

export function CardContent({ children, className = '' }) {
  return <div className={cn(className)}>{children}</div>;
}

export function CardFooter({ children, className = '' }) {
  return (
    <div
      className={cn(
        'mt-4 pt-3 border-t border-brand-border flex items-center justify-between gap-3',
        className
      )}
    >
      {children}
    </div>
  );
}
