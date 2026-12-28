import { cn } from '../../utils/cn';

export function Tabs({
  tabs = [],
  activeTab,
  onChange,
  variant = 'underline',
  className = '',
}) {
  const handleKeyDown = (e, index) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (index + delta + tabs.length) % tabs.length;
    const nextTab = tabs[nextIndex];
    if (nextTab && !nextTab.disabled && onChange) {
      onChange(nextTab.key);
    }
  };

  return (
    <div
      role="tablist"
      className={cn(
        variant === 'pill'
          ? 'inline-flex flex-wrap gap-1 rounded-control bg-brand-mint-subtle p-1 border border-brand-border'
          : 'flex flex-wrap gap-1 border-b border-brand-border',
        className
      )}
    >
      {tabs.map((tab, idx) => {
        const isActive = tab.key === activeTab;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={tab.disabled}
            onClick={() => onChange && onChange(tab.key)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'inline-flex items-center gap-2 text-sm font-medium transition-colors duration-150',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal',
              'disabled:opacity-50 disabled:pointer-events-none',
              variant === 'pill'
                ? cn(
                    'px-3.5 py-1.5 rounded-lg',
                    isActive
                      ? 'bg-brand-card text-brand-teal shadow-sm'
                      : 'text-brand-muted hover:text-brand-ink'
                  )
                : cn(
                    'px-4 py-2.5 -mb-px border-b-2',
                    isActive
                      ? 'border-brand-teal text-brand-teal'
                      : 'border-transparent text-brand-muted hover:text-brand-ink hover:border-brand-border'
                  )
            )}
          >
            {tab.icon && <span className="shrink-0">{tab.icon}</span>}
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={cn(
                  'px-1.5 py-0.5 text-[11px] rounded-full font-semibold',
                  isActive
                    ? 'bg-brand-teal-light text-brand-teal-hover'
                    : 'bg-brand-mint text-brand-ink'
                )}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
