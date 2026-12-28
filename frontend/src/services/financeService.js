import { apiClient } from './apiClient';
import { getFinancialAnalytics as getDashboardFinancialAnalytics } from './dashboardService';

export const PAYMENT_METHOD_OPTIONS = [
  { value: 'UPI', label: 'UPI' },
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { value: 'CARD', label: 'Card' },
  { value: 'OTHER', label: 'Other' },
];

export const PAYMENT_METHOD_LABELS = {
  UPI: 'UPI',
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer',
  CARD: 'Card',
  OTHER: 'Other',
};

export const PAYMENT_TYPE_OPTIONS = [
  { value: 'ADVANCE', label: 'Advance Payment' },
  { value: 'INSTALLMENT', label: 'Instalment' },
  { value: 'FINAL', label: 'Final Payment' },
  { value: 'OTHER', label: 'Other' },
];

export const PAYMENT_TYPE_LABELS = {
  ADVANCE: 'Advance',
  INSTALLMENT: 'Instalment',
  FINAL: 'Final',
  OTHER: 'Other',
};

export const EXPENSE_CATEGORY_OPTIONS = [
  { value: 'MATERIAL', label: 'Raw Materials' },
  { value: 'PACKAGING', label: 'Packaging' },
  { value: 'LABOUR', label: 'Labour' },
  { value: 'DELIVERY', label: 'Delivery' },
  { value: 'OTHER', label: 'Other' },
];

export const EXPENSE_CATEGORY_LABELS = {
  MATERIAL: 'Raw Materials',
  PACKAGING: 'Packaging',
  LABOUR: 'Labour',
  DELIVERY: 'Delivery',
  OTHER: 'Other',
};

export const PAYMENT_STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Payment Statuses' },
  { value: 'UNPAID', label: 'Unpaid' },
  { value: 'PARTIALLY_PAID', label: 'Partially Paid' },
  { value: 'PAID', label: 'Paid' },
  { value: 'OVERPAID', label: 'Overpaid' },
  { value: 'UNPRICED', label: 'Unpriced' },
];

export const FINANCE_PERIOD_OPTIONS = [
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'LAST_MONTH', label: 'Last Month' },
  { value: 'THIS_YEAR', label: 'This Year' },
  { value: 'ALL_TIME', label: 'All Time' },
  { value: 'CUSTOM', label: 'Custom Range' },
];

export const generateIdempotencyKey = (prefix = 'fin') => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

/**
 * Return current calendar date in Asia/Kolkata as YYYY-MM-DD.
 */
export const getTodayIstDateString = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
};

/**
 * Convert a YYYY-MM-DD date string into an IST midnight ISO string (YYYY-MM-DDT00:00:00+05:30).
 * Ensures today's IST date is never rejected as future by backend validateNonFutureDate,
 * while future dates (tomorrow+) are strictly > Date.now() and properly rejected by backend.
 */
export const toIstTransactionDateIso = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const trimmed = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return `${trimmed}T00:00:00+05:30`;
};

/**
 * Extract YYYY-MM-DD in Asia/Kolkata from any ISO date or Date object.
 */
export const toIstCalendarDateString = (dateVal) => {
  if (!dateVal) return '';
  const dt = new Date(dateVal);
  if (Number.isNaN(dt.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dt);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return y && m && d ? `${y}-${m}-${d}` : '';
};

/**
 * Resolve UI finance period selection into backend GET /api/dashboard/finance query params
 * plus inclusive YYYY-MM-DD bounds for aligning charts/history with the selected period.
 */
export const resolveFinancePeriodQuery = (
  periodKey = 'ALL_TIME',
  customStart = '',
  customEnd = ''
) => {
  const today = getTodayIstDateString();
  const [yStr, mStr] = today.split('-');
  const year = Number(yStr);
  const month = Number(mStr);

  if (periodKey === 'THIS_MONTH') {
    const start = `${yStr}-${mStr}-01`;
    return {
      periodKey,
      label: 'This Month',
      isFiltered: true,
      startDate: start,
      endDate: today,
      apiFilters: { preset: 'THIS_MONTH' },
    };
  }

  if (periodKey === 'LAST_MONTH') {
    const prevMonthYear = month === 1 ? year - 1 : year;
    const prevMonth = month === 1 ? 12 : month - 1;
    const lastDayPrevMonth = new Date(Date.UTC(prevMonthYear, prevMonth, 0)).getUTCDate();
    const mm = String(prevMonth).padStart(2, '0');
    const dd = String(lastDayPrevMonth).padStart(2, '0');
    const start = `${prevMonthYear}-${mm}-01`;
    const end = `${prevMonthYear}-${mm}-${dd}`;
    return {
      periodKey,
      label: 'Last Month',
      isFiltered: true,
      startDate: start,
      endDate: end,
      apiFilters: { preset: 'CUSTOM', startDate: start, endDate: end },
    };
  }

  if (periodKey === 'THIS_YEAR') {
    const start = `${year}-01-01`;
    return {
      periodKey,
      label: 'This Year',
      isFiltered: true,
      startDate: start,
      endDate: today,
      apiFilters: { preset: 'CUSTOM', startDate: start, endDate: today },
    };
  }

  if (periodKey === 'CUSTOM') {
    const hasRange = Boolean(customStart || customEnd);
    return {
      periodKey,
      label: 'Custom Range',
      isFiltered: hasRange,
      startDate: customStart || '',
      endDate: customEnd || '',
      apiFilters: hasRange
        ? { preset: 'CUSTOM', startDate: customStart || undefined, endDate: customEnd || undefined }
        : { preset: 'ALL_TIME' },
    };
  }

  return {
    periodKey: 'ALL_TIME',
    label: 'All Time',
    isFiltered: false,
    startDate: '',
    endDate: '',
    apiFilters: { preset: 'ALL_TIME' },
  };
};

export const isDateStringInResolvedPeriod = (calDateStr, resolvedPeriod) => {
  if (!resolvedPeriod?.isFiltered) return true;
  if (!calDateStr) return false;
  if (resolvedPeriod.startDate && calDateStr < resolvedPeriod.startDate) return false;
  if (resolvedPeriod.endDate && calDateStr > resolvedPeriod.endDate) return false;
  return true;
};

export const getFinancialAnalyticsQueryKey = (userId, resolvedPeriod) => [
  'finances',
  'analytics',
  userId || 'anonymous',
  resolvedPeriod?.periodKey || 'ALL_TIME',
  resolvedPeriod?.startDate || '',
  resolvedPeriod?.endDate || '',
];

export const getOrderFinanceQueryKey = (userId, orderId) => [
  'finances',
  'order',
  userId || 'anonymous',
  orderId || '',
];

export const getOrderPaymentsQueryKey = (userId, orderId) => [
  'finances',
  'payments',
  userId || 'anonymous',
  orderId || '',
];

export const getOrderExpensesQueryKey = (userId, orderId) => [
  'finances',
  'expenses',
  userId || 'anonymous',
  orderId || '',
];

export const getOrderFinancialHistoryQueryKey = (userId, orderId) => [
  'finances',
  'history',
  userId || 'anonymous',
  orderId || '',
];

export async function fetchFinancialAnalytics(resolvedPeriod) {
  return getDashboardFinancialAnalytics(resolvedPeriod?.apiFilters || { preset: 'ALL_TIME' });
}

export async function getOrderFinance(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/finance`);
  return response.data?.data ?? null;
}

export async function updateOrderPricing(orderId, payload) {
  const response = await apiClient.patch(`/orders/${orderId}/pricing`, payload);
  return response.data?.data?.order ?? null;
}

export async function getOrderPayments(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/payments`);
  return response.data?.data ?? null;
}

export async function recordOrderPayment(orderId, payload, { idempotencyKey } = {}) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const response = await apiClient.post(`/orders/${orderId}/payments`, payload, { headers });
  return response.data?.data ?? null;
}

export async function voidOrderPayment(orderId, paymentId, payload) {
  const response = await apiClient.patch(
    `/orders/${orderId}/payments/${paymentId}/void`,
    payload
  );
  return response.data?.data ?? null;
}

export async function getOrderExpenses(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/expenses`);
  return response.data?.data ?? null;
}

export async function recordOrderExpense(orderId, payload, { idempotencyKey } = {}) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const response = await apiClient.post(`/orders/${orderId}/expenses`, payload, { headers });
  return response.data?.data ?? null;
}

export async function voidOrderExpense(orderId, expenseId, payload) {
  const response = await apiClient.patch(
    `/orders/${orderId}/expenses/${expenseId}/void`,
    payload
  );
  return response.data?.data ?? null;
}

export async function getOrderFinancialHistory(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/finance/history`);
  return response.data?.data ?? null;
}
