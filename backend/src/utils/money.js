export const DEFAULT_CURRENCY = 'INR';
export const SUPPORTED_CURRENCIES = ['INR'];

const MAX_SAFE_PAISE = Number.MAX_SAFE_INTEGER;
const MAX_SAFE_RUPEES = Math.floor(MAX_SAFE_PAISE / 100);

const createMoneyError = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

/**
 * Verify a numeric rupee value has at most 2 decimal places.
 */
const hasValidDecimalPrecision = (value) => {
  const str = value.toString();
  if (str.includes('e') || str.includes('E')) {
    const [, expPart] = str.toLowerCase().split('e');
    const exp = Number(expPart);
    if (exp < -2) return false;
    const rounded = Math.round(value * 100);
    return Math.abs(value * 100 - rounded) < 1e-6;
  }
  const dotIdx = str.indexOf('.');
  if (dotIdx === -1) return true;
  return str.length - dotIdx - 1 <= 2;
};

/**
 * Convert an INR rupee number into validated integer paise.
 */
export const parseRupeesToPaise = (
  value,
  fieldLabel = 'amount',
  { allowZero = true, allowNull = false } = {}
) => {
  if (value === undefined || value === null) {
    if (allowNull) return null;
    throw createMoneyError(`${fieldLabel} is required`);
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw createMoneyError(`${fieldLabel} must be a finite number`);
  }

  if (value < 0) {
    throw createMoneyError(`${fieldLabel} cannot be negative`);
  }

  if (!allowZero && value === 0) {
    throw createMoneyError(`${fieldLabel} must be greater than zero`);
  }

  if (!hasValidDecimalPrecision(value)) {
    throw createMoneyError(`${fieldLabel} cannot have more than 2 decimal places`);
  }

  if (value > MAX_SAFE_RUPEES) {
    throw createMoneyError(`${fieldLabel} exceeds maximum safe monetary limit`);
  }

  const paise = Math.round(value * 100);
  if (!Number.isSafeInteger(paise)) {
    throw createMoneyError(`${fieldLabel} exceeds safe integer paise limits`);
  }

  return paise;
};

/**
 * Validate an explicit integer paise value.
 */
export const parsePaise = (
  value,
  fieldLabel = 'amountPaise',
  { allowZero = true, allowNull = false } = {}
) => {
  if (value === undefined || value === null) {
    if (allowNull) return null;
    throw createMoneyError(`${fieldLabel} is required`);
  }

  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw createMoneyError(`${fieldLabel} must be a safe integer in paise`);
  }

  if (value < 0) {
    throw createMoneyError(`${fieldLabel} cannot be negative`);
  }

  if (!allowZero && value === 0) {
    throw createMoneyError(`${fieldLabel} must be greater than zero`);
  }

  return value;
};

/**
 * Parse either a rupee field or an explicit paise field into integer paise.
 */
export const resolveMonetaryInputToPaise = (
  { rupees, paise },
  fieldLabel = 'amount',
  options = {}
) => {
  const hasRupees = rupees !== undefined;
  const hasPaise = paise !== undefined;

  if (hasRupees && hasPaise) {
    if (rupees === null && paise === null && options.allowNull) {
      return null;
    }
    const fromRupees = parseRupeesToPaise(rupees, fieldLabel, options);
    const fromPaise = parsePaise(paise, `${fieldLabel}Paise`, options);
    if (fromRupees !== fromPaise) {
      throw createMoneyError(
        `Conflicting ${fieldLabel} and ${fieldLabel}Paise values supplied`
      );
    }
    return fromPaise;
  }

  if (hasPaise) {
    return parsePaise(paise, `${fieldLabel}Paise`, options);
  }

  return parseRupeesToPaise(rupees, fieldLabel, options);
};

/**
 * Convert integer paise to INR rupees rounded to 2 decimal places.
 */
export const paiseToRupees = (paise) => {
  if (paise === null || paise === undefined) return null;
  return Number((paise / 100).toFixed(2));
};

/**
 * Safely resolve item unit price in integer paise without reinterpreting legacy rupee values as paise.
 */
export const resolveItemUnitPricePaise = (item) => {
  if (item?.unitPricePaise !== undefined && item?.unitPricePaise !== null) {
    return item.unitPricePaise;
  }
  if (item?.unitPrice !== undefined && item?.unitPrice !== null) {
    return Math.round(Number(item.unitPrice) * 100);
  }
  return null;
};

export const validateCurrency = (currency) => {
  if (currency === undefined || currency === null) return DEFAULT_CURRENCY;
  if (typeof currency !== 'string' || !SUPPORTED_CURRENCIES.includes(currency.trim().toUpperCase())) {
    throw createMoneyError(
      `Unsupported currency "${currency}". Supported currencies: ${SUPPORTED_CURRENCIES.join(', ')}`
    );
  }
  return currency.trim().toUpperCase();
};
