import { cn } from '../../utils/cn';
import { Skeleton } from './Skeleton';

export function Table({
  columns = [],
  data = [],
  rowKey = (row, idx) => row.id || row._id || idx,
  onRowClick = null,
  loading = false,
  skeletonRows = 5,
  emptyState = null,
  className = '',
}) {
  if (!loading && data.length === 0 && emptyState) {
    return emptyState;
  }

  return (
    <div
      className={cn(
        'w-full overflow-x-auto rounded-card border border-brand-border bg-brand-card shadow-card cf-scrollbar',
        className
      )}
    >
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-brand-border bg-[#F7FBF9]">
            {columns.map((col) => (
              <th
                key={col.key}
                className={cn(
                  'px-4 py-3 text-xs font-semibold uppercase tracking-wider text-brand-muted whitespace-nowrap',
                  col.align === 'right' && 'text-right',
                  col.align === 'center' && 'text-center',
                  col.headerClassName
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-border">
          {loading
            ? Array.from({ length: skeletonRows }).map((_, rIdx) => (
                <tr key={`skeleton-${rIdx}`}>
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-3.5">
                      <Skeleton variant="text" className="w-24" />
                    </td>
                  ))}
                </tr>
              ))
            : data.map((row, idx) => {
                const key = typeof rowKey === 'function' ? rowKey(row, idx) : row[rowKey];
                return (
                  <tr
                    key={key}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={cn(
                      'transition-colors',
                      onRowClick
                        ? 'cursor-pointer hover:bg-brand-mint-subtle/60'
                        : 'hover:bg-brand-bg/50'
                    )}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={cn(
                          'px-4 py-3.5 text-sm text-brand-ink',
                          col.align === 'right' && 'text-right',
                          col.align === 'center' && 'text-center',
                          col.cellClassName
                        )}
                      >
                        {col.render ? col.render(row, idx) : row[col.key]}
                      </td>
                    ))}
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}
