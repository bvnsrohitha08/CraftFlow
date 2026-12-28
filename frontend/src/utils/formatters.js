const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format an INR rupee amount calculated by the backend. Returns placeholder when null/undefined.
 */
export const formatINR = (rupeeAmount, fallback = '—') => {
  if (rupeeAmount === null || rupeeAmount === undefined || Number.isNaN(Number(rupeeAmount))) {
    return fallback;
  }
  return inrFormatter.format(Number(rupeeAmount));
};

/**
 * Convert backend integer paise into formatted INR currency without floating-point drift.
 */
export const formatPaiseINR = (paiseAmount, fallback = '—') => {
  if (paiseAmount === null || paiseAmount === undefined || Number.isNaN(Number(paiseAmount))) {
    return fallback;
  }
  return formatINR(Number(paiseAmount) / 100, fallback);
};

/**
 * Format rupee amounts concisely for chart axes (e.g. ₹0, ₹10k, ₹1.2L).
 */
export const formatCompactINR = (rupeeAmount) => {
  const num = Number(rupeeAmount);
  if (Number.isNaN(num)) return '₹0';
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(1)}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}₹${Math.round(abs)}`;
};

/**
 * Format an ISO timestamp in Asia/Kolkata calendar date format.
 */
export const formatDate = (dateInput, { timeZone = DEFAULT_TIMEZONE, fallback = '—' } = {}) => {
  if (!dateInput) return fallback;
  const parsed = new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
};
