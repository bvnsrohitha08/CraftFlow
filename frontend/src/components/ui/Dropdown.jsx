import { useEffect, useRef, useState } from 'react';
import { cn } from '../../utils/cn';

export function Dropdown({
  trigger,
  header = null,
  items = [],
  align = 'right',
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={cn('relative inline-block', className)}>
      <div
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        role="button"
        tabIndex={0}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-control"
      >
        {trigger}
      </div>

      {open && (
        <div
          role="menu"
          className={cn(
            'absolute z-40 mt-2 min-w-48 rounded-control border border-brand-border bg-brand-card py-1.5 shadow-elevated',
            align === 'left' ? 'left-0' : 'right-0'
          )}
        >
          {header && (
            <div className="px-3.5 py-2 border-b border-brand-border mb-1">
              {header}
            </div>
          )}
          {items.map((item, idx) => {
            if (item.divider) {
              return (
                <div
                  key={`div-${idx}`}
                  className="my-1 border-t border-brand-border"
                  role="separator"
                />
              );
            }

            return (
              <button
                key={item.key || item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  if (item.onClick) item.onClick();
                }}
                className={cn(
                  'w-full px-3.5 py-2 text-left text-sm flex items-center gap-2.5 transition-colors',
                  'disabled:opacity-50 disabled:pointer-events-none',
                  item.tone === 'danger'
                    ? 'text-semantic-error hover:bg-semantic-error-bg'
                    : 'text-brand-ink hover:bg-brand-mint-subtle'
                )}
              >
                {item.icon && <span className="shrink-0">{item.icon}</span>}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
