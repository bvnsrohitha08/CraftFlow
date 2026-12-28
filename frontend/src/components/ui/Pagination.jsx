import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../utils/cn';

export function Pagination({
  page = 1,
  totalPages = 1,
  totalItems = null,
  onPageChange,
  className = '',
}) {
  const safeTotal = Math.max(1, totalPages);
  if (safeTotal <= 1 && !totalItems) return null;

  const canPrev = page > 1;
  const canNext = page < safeTotal;

  const pageNumbers = [];
  const start = Math.max(1, page - 1);
  const end = Math.min(safeTotal, page + 1);
  for (let p = start; p <= end; p += 1) {
    pageNumbers.push(p);
  }

  return (
    <nav
      aria-label="Pagination"
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 pt-2 text-sm',
        className
      )}
    >
      <p className="text-xs text-brand-muted">
        Page <span className="font-semibold text-brand-ink">{page}</span> of{' '}
        <span className="font-semibold text-brand-ink">{safeTotal}</span>
        {totalItems !== null && <span> ({totalItems} total items)</span>}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={!canPrev}
          aria-label="Previous page"
          onClick={() => onPageChange && onPageChange(page - 1)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-brand-border bg-brand-card text-brand-ink hover:bg-brand-mint-subtle disabled:opacity-45 disabled:pointer-events-none transition-colors"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>

        {start > 1 && (
          <>
            <button
              type="button"
              onClick={() => onPageChange && onPageChange(1)}
              className="inline-flex h-8 min-w-8 px-2 items-center justify-center rounded-lg text-xs font-medium text-brand-ink hover:bg-brand-mint-subtle transition-colors"
            >
              1
            </button>
            {start > 2 && <span className="px-1 text-xs text-brand-muted">…</span>}
          </>
        )}

        {pageNumbers.map((num) => {
          const isCurrent = num === page;
          return (
            <button
              key={num}
              type="button"
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => onPageChange && onPageChange(num)}
              className={cn(
                'inline-flex h-8 min-w-8 px-2 items-center justify-center rounded-lg text-xs font-semibold transition-colors',
                isCurrent
                  ? 'bg-brand-teal text-white shadow-sm'
                  : 'text-brand-ink hover:bg-brand-mint-subtle'
              )}
            >
              {num}
            </button>
          );
        })}

        {end < safeTotal && (
          <>
            {end < safeTotal - 1 && (
              <span className="px-1 text-xs text-brand-muted">…</span>
            )}
            <button
              type="button"
              onClick={() => onPageChange && onPageChange(safeTotal)}
              className="inline-flex h-8 min-w-8 px-2 items-center justify-center rounded-lg text-xs font-medium text-brand-ink hover:bg-brand-mint-subtle transition-colors"
            >
              {safeTotal}
            </button>
          </>
        )}

        <button
          type="button"
          disabled={!canNext}
          aria-label="Next page"
          onClick={() => onPageChange && onPageChange(page + 1)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-brand-border bg-brand-card text-brand-ink hover:bg-brand-mint-subtle disabled:opacity-45 disabled:pointer-events-none transition-colors"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
