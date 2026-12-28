import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

const VARIANT_CLASSES = {
  ghost: 'bg-transparent text-brand-ink hover:bg-brand-mint-subtle border border-transparent',
  subtle: 'bg-brand-mint-subtle text-brand-ink hover:bg-brand-mint border border-brand-border',
  primary: 'bg-brand-teal text-white hover:bg-brand-teal-hover border border-transparent',
  coral: 'bg-brand-coral-bg text-brand-coral-strong hover:bg-[#fadcd1] border border-[#f5c4b6]',
  danger: 'bg-semantic-error-bg text-semantic-error hover:bg-[#fadbd8] border border-[#f4c2bd]',
};

const SIZE_CLASSES = {
  sm: 'h-8 w-8 rounded-lg',
  md: 'h-9 w-9 rounded-control',
  lg: 'h-10 w-10 rounded-control',
};

export const IconButton = forwardRef(function IconButton(
  {
    icon,
    label,
    variant = 'ghost',
    size = 'md',
    type = 'button',
    loading = false,
    disabled = false,
    className = '',
    ...props
  },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center transition-colors duration-150 shrink-0',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal focus-visible:ring-offset-2',
        'disabled:opacity-55 disabled:pointer-events-none',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.ghost,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className
      )}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
    </button>
  );
});
