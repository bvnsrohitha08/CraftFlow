import { MintHeroCurves } from './BotanicalSprig';

/**
 * Reusable artistic page header foundation for CraftFlow modules:
 * Playfair Display heading, Inter subtitle, coral accent rule, subtle mint watercolor
 * background curves, crisp unclipped transparent watercolor artwork, and right-side CTA slot.
 * Mirrors Master Reference 1 (desktop) and Master Reference 7 (mobile).
 */
export function ArtisticPageHeader({
  title,
  emoji = null,
  subtitle = '',
  artworkSrc = null,
  action = null,
  showMintCurves = true,
  className = '',
}) {
  return (
    <section
      className={`relative rounded-2xl px-1 sm:px-2 pt-1 pb-2 md:py-2 ${className}`}
    >
      {showMintCurves && (
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl z-0"
          aria-hidden="true"
        >
          <MintHeroCurves />
        </div>
      )}

      {/* Desktop & Tablet Layout (md+): Greeting ~50-55% left, prominent watercolor center-right, CTA right */}
      <div className="relative z-10 hidden md:flex items-center justify-between gap-5 lg:gap-7">
        <div className="min-w-0 flex-1 max-w-[54%] space-y-1.5">
          <h1 className="font-display text-[32px] lg:text-[38px] font-bold text-brand-ink tracking-tight leading-[1.12]">
            <span>{title}</span>
            {emoji && (
              <span
                aria-hidden="true"
                className="inline-block ml-2 text-[28px] lg:text-[32px] align-baseline"
              >
                {emoji}
              </span>
            )}
          </h1>
          {subtitle && (
            <p className="text-[14px] lg:text-[15.5px] text-brand-muted leading-relaxed">
              {subtitle}
            </p>
          )}
          <div
            className="w-12 h-[3.5px] rounded-full bg-brand-coral mt-1"
            aria-hidden="true"
          />
        </div>

        {(artworkSrc || action) && (
          <div className="flex items-center justify-end gap-5 lg:gap-8 shrink-0">
            {artworkSrc && (
              <div
                className="flex items-center justify-center pointer-events-none select-none shrink-0 -my-2"
                aria-hidden="true"
              >
                <img
                  src={artworkSrc}
                  alt=""
                  className="h-[146px] lg:h-[172px] w-auto max-w-none object-contain drop-shadow-[0_4px_10px_rgba(38,61,59,0.06)]"
                />
              </div>
            )}
            {action && <div className="shrink-0">{action}</div>}
          </div>
        )}
      </div>

      {/* Mobile Layout (< md): Matches Master Reference 7 — Greeting + CTA left, proportionate watercolor right */}
      <div className="relative z-10 flex md:hidden items-center justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <h1 className="font-display text-[23px] min-[390px]:text-[26px] sm:text-[30px] font-bold text-brand-ink tracking-tight leading-[1.14]">
            <span>{title}</span>
            {emoji && (
              <span
                aria-hidden="true"
                className="inline-block ml-1.5 text-[20px] min-[390px]:text-[22px] align-baseline"
              >
                {emoji}
              </span>
            )}
          </h1>
          {subtitle && (
            <p className="text-[12px] min-[390px]:text-[13px] text-brand-muted leading-snug">
              {subtitle}
            </p>
          )}
          <div
            className="w-10 h-[3px] rounded-full bg-brand-coral"
            aria-hidden="true"
          />
          {action && <div className="pt-1.5">{action}</div>}
        </div>

        {artworkSrc && (
          <div
            className="hidden min-[380px]:flex items-center justify-end pointer-events-none select-none shrink-0"
            aria-hidden="true"
          >
            <img
              src={artworkSrc}
              alt=""
              className="h-[116px] min-[410px]:h-[128px] sm:h-[142px] w-auto max-w-[152px] sm:max-w-[205px] object-contain"
            />
          </div>
        )}
      </div>
    </section>
  );
}
