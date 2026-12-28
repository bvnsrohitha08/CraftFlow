import { cn } from '../../utils/cn';

export function Skeleton({
  variant = 'rect',
  className = '',
  width,
  height,
}) {
  return (
    <div
      aria-hidden="true"
      style={{ width, height }}
      className={cn(
        'animate-pulse bg-brand-mint/60',
        variant === 'circle'
          ? 'rounded-full'
          : variant === 'text'
            ? 'h-4 rounded-md'
            : 'rounded-control',
        className
      )}
    />
  );
}
