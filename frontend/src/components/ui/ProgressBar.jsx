import { cn } from '../../utils/cn';

const BAR_COLORS = {
  teal: 'bg-brand-teal',
  coral: 'bg-brand-coral',
  success: 'bg-semantic-success',
  warning: 'bg-semantic-warning',
};

export function ProgressBar({
  value = 0,
  label = null,
  showPercentage = true,
  tone = 'teal',
  size = 'md',
  className = '',
}) {
  const numericValue =
    value === null || value === undefined || Number.isNaN(Number(value))
      ? 0
      : Math.max(0, Math.min(100, Number(value)));

  return (
    <div className={cn('w-full space-y-1.5', className)}>
      {(label || showPercentage) && (
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-brand-ink">{label || 'Progress'}</span>
          {showPercentage && (
            <span className="font-semibold text-brand-muted">
              {value === null || value === undefined ? '—' : `${Math.round(numericValue)}%`}
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(numericValue)}
        className={cn(
          'w-full overflow-hidden rounded-full bg-brand-mint/70',
          size === 'sm' ? 'h-1.5' : 'h-2.5'
        )}
      >
        <div
          className={cn(
            'h-full rounded-full transition-all duration-300',
            BAR_COLORS[tone] || BAR_COLORS.teal
          )}
          style={{ width: `${numericValue}%` }}
        />
      </div>
    </div>
  );
}
