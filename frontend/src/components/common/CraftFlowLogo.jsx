import { cn } from '../../utils/cn';

/**
 * Artisan lotus-petal emblem matching the approved CraftFlow visual reference.
 */
export function CraftFlowLogo({
  showText = true,
  subtitle = 'Artisan Business Workspace',
  size = 'md',
  className = '',
}) {
  const iconBox =
    size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-12 w-12' : 'h-10 w-10';

  return (
    <div className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <div
        className={cn('flex items-center justify-center shrink-0', iconBox)}
        aria-hidden="true"
      >
        <svg viewBox="0 0 48 44" fill="none" className="w-full h-full">
          {/* Outer cradling sage-teal leaves */}
          <path
            d="M24 38C15 36.5 7 31 4 21.5C11.5 22.5 18 26.5 24 38Z"
            fill="#6FB4A6"
          />
          <path
            d="M24 38C33 36.5 41 31 44 21.5C36.5 22.5 30 26.5 24 38Z"
            fill="#287D78"
          />
          {/* Mid teal-mint petals */}
          <path
            d="M24 36.5C17 31 11.5 22.5 12.5 13C18.5 17 22.5 25 24 36.5Z"
            fill="#9FD1C5"
          />
          <path
            d="M24 36.5C31 31 36.5 22.5 35.5 13C29.5 17 25.5 25 24 36.5Z"
            fill="#56A698"
          />
          {/* Inner warm coral-peach lotus crown */}
          <path
            d="M24 34.5C19 26.5 17.5 17 24 6C30.5 17 29 26.5 24 34.5Z"
            fill="#ED947E"
          />
          <path
            d="M24 34.5C21 26.5 20.5 18 24 10.5C26 16.5 26 26 24 34.5Z"
            fill="#F6B8A8"
          />
          {/* Delicate stem base */}
          <path
            d="M15 38.5C19.5 37.5 28.5 37.5 33 38.5"
            stroke="#287D78"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {showText && (
        <div className="leading-tight">
          <span className="block font-display text-[21px] font-bold text-brand-ink tracking-tight">
            CraftFlow
          </span>
          {subtitle && (
            <span className="hidden sm:block text-[10.5px] font-medium text-brand-muted tracking-[0.01em]">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
