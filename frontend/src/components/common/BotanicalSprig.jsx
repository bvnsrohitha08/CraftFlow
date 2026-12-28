/**
 * Original CraftFlow sage-mint botanical eucalyptus sprigs
 * matching the Modern Teal & Coral design specification.
 */

export function BotanicalHeaderSprig({ className = '' }) {
  return (
    <svg
      viewBox="0 0 220 96"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none w-52 h-24 opacity-45 ${className}`}
    >
      <path d="M110 2C102 28 84 56 54 84" stroke="#8BB9AC" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M95 26C80 22 68 25 62 33C72 37 85 35 95 26Z" fill="#B8DDD2" />
      <path d="M101 18C115 10 129 10 137 18C127 25 113 24 101 18Z" fill="#9CC9BC" />
      <path d="M84 44C68 41 55 46 49 55C60 58 74 54 84 44Z" fill="#A4CFC3" />
      <path d="M89 41C103 37 115 41 122 49C110 53 98 50 89 41Z" fill="#C6E4DB" />
      <path d="M70 63C54 62 42 68 38 78C50 79 62 73 70 63Z" fill="#B8DDD2" />
      <path d="M75 61C88 60 99 66 104 75C92 77 82 71 75 61Z" fill="#9CC9BC" />
    </svg>
  );
}

export function BotanicalCornerSprig({ className = '' }) {
  return (
    <svg
      viewBox="0 0 180 120"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none w-40 h-28 opacity-40 ${className}`}
    >
      <path d="M174 116C148 92 128 64 114 26" stroke="#84B5A7" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M126 52C110 47 98 36 96 22C110 26 121 38 126 52Z" fill="#A9D4C8" />
      <path d="M133 62C146 50 160 44 174 46C165 59 150 65 133 62Z" fill="#C3E2D8" />
      <path d="M144 82C125 80 109 71 101 58C118 59 133 68 144 82Z" fill="#93C4B6" />
      <path d="M153 92C162 80 172 74 180 74C178 86 168 93 153 92Z" fill="#B6DBD0" />
    </svg>
  );
}

/**
 * Lightweight botanical leaf accent for selected Modern Teal & Coral KPI cards.
 */
export function BotanicalCardSprig({ tone = 'teal', className = '' }) {
  const stem = tone === 'coral' ? '#DF9E8D' : '#73AB9C';
  const leafA = tone === 'coral' ? '#F5C4B6' : '#B7DFD3';
  const leafB = tone === 'coral' ? '#EEAA98' : '#93C7B9';

  return (
    <svg
      viewBox="0 0 88 64"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none select-none w-[74px] h-[52px] opacity-85 ${className}`}
    >
      <path d="M84 62C68 47 56 32 45 10" stroke={stem} strokeWidth="1.5" strokeLinecap="round" />
      <path d="M56 26C44 23 36 16 34 7C44 9 52 16 56 26Z" fill={leafB} />
      <path d="M62 35C73 27 82 24 88 26C83 35 73 39 62 35Z" fill={leafA} />
      <path d="M69 47C56 46 46 40 41 31C52 32 62 38 69 47Z" fill={leafA} />
    </svg>
  );
}

/**
 * Very subtle mint watercolor-inspired curves behind the hero greeting section.
 */
export function MintHeroCurves() {
  return (
    <svg
      viewBox="0 0 1360 170"
      fill="none"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 w-full h-full"
    >
      <path
        d="M0 0H210C135 28 62 72 0 108V0Z"
        fill="#E8F5F0"
        fillOpacity="0.6"
      />
      <path
        d="M640 170C775 94 960 36 1165 32C1255 30 1315 44 1360 58V170H640Z"
        fill="#EBF6F2"
        fillOpacity="0.65"
      />
    </svg>
  );
}
