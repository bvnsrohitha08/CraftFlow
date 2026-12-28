import { STATUS_META, SEMANTIC_COLORS } from '../../constants/theme';
import { cn } from '../../utils/cn';

const TONE_CLASSES = {
  success: 'bg-semantic-success-bg text-semantic-success border-[#BDE3D2]',
  warning: 'bg-semantic-warning-bg text-[#9A5409] border-[#F5D6A7]',
  error: 'bg-semantic-error-bg text-[#B02A1E] border-[#F4C2BD]',
  info: 'bg-semantic-info-bg text-[#1F5D73] border-[#BBDCE8]',
  coral: 'bg-brand-coral-bg text-[#B8442F] border-[#F5C4B6]',
  teal: 'bg-brand-teal-light text-brand-teal-hover border-[#B9DED6]',
  neutral: 'bg-[#EEF4F2] text-[#4B5E59] border-brand-border',
};

export function StatusBadge({
  status,
  label,
  tone,
  size = 'sm',
  dot = true,
  className = '',
}) {
  const meta = status ? STATUS_META[status] : null;
  const resolvedTone = tone || meta?.tone || 'neutral';
  const resolvedLabel = label || meta?.label || status || 'Unknown';
  const dotColor = SEMANTIC_COLORS[resolvedTone]?.text || '#4B5E59';

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap',
        size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[11px]',
        TONE_CLASSES[resolvedTone] || TONE_CLASSES.neutral,
        className
      )}
    >
      {dot && (
        <span
          className="h-1.5 w-1.5 rounded-full shrink-0"
          style={{ backgroundColor: dotColor }}
          aria-hidden="true"
        />
      )}
      <span>{resolvedLabel}</span>
    </span>
  );
}
