import { useId, useState } from 'react';
import { cn } from '../../utils/cn';

export function Tooltip({ content, children, position = 'top', className = '' }) {
  const [visible, setVisible] = useState(false);
  const tooltipId = useId();

  if (!content) return children;

  return (
    <span
      className={cn('relative inline-flex items-center', className)}
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
      aria-describedby={visible ? tooltipId : undefined}
    >
      {children}
      {visible && (
        <span
          id={tooltipId}
          role="tooltip"
          className={cn(
            'pointer-events-none absolute z-50 whitespace-nowrap rounded-lg bg-brand-ink px-2.5 py-1 text-xs font-medium text-white shadow-elevated',
            position === 'bottom'
              ? 'top-full left-1/2 -translate-x-1/2 mt-1.5'
              : 'bottom-full left-1/2 -translate-x-1/2 mb-1.5'
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}
