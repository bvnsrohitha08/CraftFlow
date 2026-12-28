import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

const VARIANT_CLASSES = {
  primary:
    'bg-brand-teal text-white hover:bg-brand-teal-hover border border-transparent shadow-[0_2px_8px_rgba(40,125,120,0.18)]',
  secondary:
    'bg-[#EBF6F3] text-brand-ink hover:bg-[#DCF0EB] border border-brand-border',
  coral:
    'bg-[#FDF0EC] text-brand-coral-strong hover:bg-[#FCE2DA] border border-[#F5C4B6]',
  outline:
    'bg-brand-card text-brand-ink hover:bg-brand-mint-subtle border border-brand-border',
  ghost:
    'bg-transparent text-brand-ink hover:bg-brand-mint-subtle border border-transparent',
  danger:
    'bg-semantic-error text-white hover:bg-[#a32e22] border border-transparent shadow-sm',
};

const SIZE_CLASSES = {
  sm: 'h-8 px-3.5 text-xs gap-1.5 rounded-xl',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-11 px-5 text-base gap-2 rounded-xl',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  type = 'button',
  loading = false,
  disabled = false,
  leftIcon = null,
  rightIcon = null,
  className = '',
  ...props
}) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-colors duration-150',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal focus-visible:ring-offset-2',
        'disabled:opacity-55 disabled:pointer-events-none',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon && <span className="shrink-0">{leftIcon}</span>
      )}
      <span>{children}</span>
      {!loading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
    </button>
  );
}
