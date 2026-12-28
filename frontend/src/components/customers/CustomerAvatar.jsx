import { cn } from '../../utils/cn';

const PALETTES = [
  'bg-[#DDF0EA] text-brand-teal',
  'bg-[#FCEBE5] text-[#B8442F]',
  'bg-[#E4F3EF] text-[#1F6A63]',
  'bg-[#F9EDE7] text-[#A8533D]',
];

const getInitials = (name) => {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
};

const pickTone = (name) => {
  const text = String(name || '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % PALETTES.length;
  }
  return PALETTES[Math.abs(hash) % PALETTES.length];
};

export function CustomerAvatar({ name = '', size = 'md', className = '' }) {
  const sizeClass =
    size === 'lg'
      ? 'h-14 w-14 text-lg'
      : size === 'sm'
        ? 'h-8 w-8 text-xs'
        : 'h-9 w-9 text-xs';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex items-center justify-center rounded-full font-semibold shrink-0 select-none',
        sizeClass,
        pickTone(name),
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
