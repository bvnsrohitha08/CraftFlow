import { apiClient } from './apiClient';

export const DEFAULT_CALENDAR_TIMEZONE = 'Asia/Kolkata';

export const CALENDAR_EVENT_TYPE_META = {
  ORDER_DEADLINE: {
    value: 'ORDER_DEADLINE',
    label: 'Delivery Deadline',
    shortLabel: 'Delivery',
    pillClass: 'bg-[#E6F4F1] text-[#206963] border-[#B9DED6]',
    dotColor: '#287D78',
  },
  CUSTOMER_PICKUP: {
    value: 'CUSTOMER_PICKUP',
    label: 'Customer Pickup',
    shortLabel: 'Pickup',
    pillClass: 'bg-[#FCEBE5] text-[#B8442F] border-[#F5C4B6]',
    dotColor: '#D96B52',
  },
  PRODUCTION_START: {
    value: 'PRODUCTION_START',
    label: 'Production Start',
    shortLabel: 'Prod. Start',
    pillClass: 'bg-[#E8F4F8] text-[#1F5D73] border-[#BBDCE8]',
    dotColor: '#2B7A96',
  },
  PRODUCTION_END: {
    value: 'PRODUCTION_END',
    label: 'Production End',
    shortLabel: 'Prod. End',
    pillClass: 'bg-[#E6F5EE] text-[#1F7A5A] border-[#BDE3D2]',
    dotColor: '#1F7A5A',
  },
  PAYMENT_DUE: {
    value: 'PAYMENT_DUE',
    label: 'Payment Due',
    shortLabel: 'Payment',
    pillClass: 'bg-[#FEF5E7] text-[#9A5409] border-[#F5D6A7]',
    dotColor: '#B86A14',
  },
};

export const CALENDAR_EVENT_TYPE_OPTIONS = [
  { value: '', label: 'All Event Types' },
  { value: 'ORDER_DEADLINE', label: 'Delivery Deadlines' },
  { value: 'CUSTOMER_PICKUP', label: 'Customer Pickups' },
  { value: 'PRODUCTION_START', label: 'Production Start' },
  { value: 'PRODUCTION_END', label: 'Production End' },
  { value: 'PAYMENT_DUE', label: 'Payment Due' },
];

export const CALENDAR_URGENCY_FILTER_OPTIONS = [
  { value: '', label: 'Active (Upcoming & Due)' },
  { value: 'OVERDUE', label: 'Overdue Only' },
  { value: 'DUE_TODAY', label: 'Due Today' },
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'ALL', label: 'All (Incl. Historical & Cancelled)' },
];

export const CALENDAR_ORDER_STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Order Statuses' },
  { value: 'NEW', label: 'New' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'READY_FOR_DELIVERY', label: 'Ready for Delivery' },
  { value: 'DISPATCHED', label: 'Dispatched' },
  { value: 'AWAITING_PICKUP', label: 'Awaiting Pickup' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'PICKED_UP', label: 'Picked Up' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export const HISTORICAL_ORDER_STATUSES = new Set([
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
]);

export const SCHEDULING_ELIGIBLE_ORDER_STATUSES = new Set([
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
]);

export const WEEKDAY_HEADERS = [
  { short: 'M', medium: 'Mon', full: 'Monday' },
  { short: 'T', medium: 'Tue', full: 'Tuesday' },
  { short: 'W', medium: 'Wed', full: 'Wednesday' },
  { short: 'T', medium: 'Thu', full: 'Thursday' },
  { short: 'F', medium: 'Fri', full: 'Friday' },
  { short: 'S', medium: 'Sat', full: 'Saturday' },
  { short: 'S', medium: 'Sun', full: 'Sunday' },
];

/**
 * Return strict YYYY-MM-DD calendar date in the given IANA timezone (default Asia/Kolkata).
 */
export function getCalendarDateString(
  dateInput = new Date(),
  timeZone = DEFAULT_CALENDAR_TIMEZONE
) {
  if (!dateInput) return '';
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) return '';

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(parsed);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Shift a strict YYYY-MM-DD date string across month, year, and leap-year boundaries via UTC.
 */
export function shiftCalendarDateString(calDateStr, offsetDays) {
  if (!calDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(calDateStr)) return '';
  const [y, m, d] = calDateStr.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Shift a YYYY-MM-DD anchor by whole months, clamping day to the last day of target month.
 */
export function shiftCalendarMonth(calDateStr, offsetMonths) {
  if (!calDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(calDateStr)) return '';
  const [y, m, d] = calDateStr.split('-').map(Number);
  const targetFirst = new Date(Date.UTC(y, m - 1 + offsetMonths, 1));
  const ty = targetFirst.getUTCFullYear();
  const tm = targetFirst.getUTCMonth() + 1;
  const maxDay = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDay);
  return `${ty}-${String(tm).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Compute Monday of the week containing calDateStr (matching backend weekStartsOn: MONDAY).
 */
export function getMondayOfWeek(calDateStr) {
  const [y, m, d] = calDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun..6=Sat
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  return shiftCalendarDateString(calDateStr, -daysSinceMonday);
}

/**
 * Compute Sunday of the week containing calDateStr.
 */
export function getSundayOfWeek(calDateStr) {
  return shiftCalendarDateString(getMondayOfWeek(calDateStr), 6);
}

/**
 * Compute full visible Monday-to-Sunday month grid bounds and ordered cell dates.
 */
export function getMonthGridInfo(calDateStr) {
  const [y, m] = calDateStr.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ym = `${y}-${String(m).padStart(2, '0')}`;
  const monthStart = `${ym}-01`;
  const monthEnd = `${ym}-${String(lastDay).padStart(2, '0')}`;
  const gridStart = getMondayOfWeek(monthStart);
  const gridEnd = getSundayOfWeek(monthEnd);

  const cells = [];
  let cursor = gridStart;
  while (cursor <= gridEnd) {
    cells.push({
      date: cursor,
      yearMonth: cursor.slice(0, 7),
      inCurrentMonth: cursor.slice(0, 7) === ym,
      dayNumber: Number(cursor.slice(8, 10)),
    });
    cursor = shiftCalendarDateString(cursor, 1);
  }

  return {
    year: y,
    month: m,
    yearMonth: ym,
    monthStart,
    monthEnd,
    gridStart,
    gridEnd,
    cells,
  };
}

/**
 * Enumerate inclusive YYYY-MM-DD dates from startDate to endDate.
 */
export function enumerateCalendarDates(startDate, endDate) {
  const out = [];
  let cursor = startDate;
  while (cursor && endDate && cursor <= endDate) {
    out.push(cursor);
    cursor = shiftCalendarDateString(cursor, 1);
  }
  return out;
}

/**
 * Format YYYY-MM-DD nicely (e.g., "November 2026", "Mon, 30 Nov", or "30 Nov 2026") in target timezone.
 */
export function formatCalendarDateLabel(
  calDateStr,
  options = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
  timeZone = DEFAULT_CALENDAR_TIMEZONE
) {
  if (!calDateStr || !/^\d{4}-\d{2}-\d{2}$/.test(calDateStr)) return '—';
  const noonUtc = new Date(`${calDateStr}T12:00:00.000Z`);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    ...options,
  }).format(noonUtc);
}

/**
 * Difference in integer days (targetCalStr - refCalStr).
 */
export function diffCalendarDays(targetCalStr, refCalStr) {
  if (!targetCalStr || !refCalStr) return null;
  const [ty, tm, td] = targetCalStr.split('-').map(Number);
  const [ry, rm, rd] = refCalStr.split('-').map(Number);
  const targetMs = Date.UTC(ty, tm - 1, td);
  const refMs = Date.UTC(ry, rm - 1, rd);
  return Math.round((targetMs - refMs) / 86_400_000);
}

export const getCalendarEventsQueryKey = (userId, params = {}) => [
  'calendar',
  'events',
  userId || 'anonymous',
  params,
];

export const getCalendarWorkloadQueryKey = (userId, params = {}) => [
  'calendar',
  'workload',
  userId || 'anonymous',
  params,
];

export const getCalendarUnscheduledQueryKey = (userId) => [
  'calendar',
  'unscheduled',
  userId || 'anonymous',
];

export const getCalendarDeadlinesSummaryQueryKey = (userId) => [
  'calendar',
  'deadlines-summary',
  userId || 'anonymous',
];

export const getOrderScheduleQueryKey = (userId, orderId) => [
  'calendar',
  'order-schedule',
  userId || 'anonymous',
  orderId || '',
];

export async function getCalendarEvents(params = {}) {
  const cleanParams = {};
  for (const key of [
    'view',
    'date',
    'startDate',
    'endDate',
    'eventType',
    'eventStatus',
    'orderStatus',
    'productTemplateId',
  ]) {
    if (params[key] !== undefined && params[key] !== null && String(params[key]).trim() !== '') {
      cleanParams[key] = String(params[key]).trim();
    }
  }
  const response = await apiClient.get('/calendar/events', { params: cleanParams });
  return response.data?.data ?? null;
}

export async function getCalendarWorkload(params = {}) {
  const cleanParams = {};
  for (const key of ['view', 'date', 'startDate', 'endDate']) {
    if (params[key] !== undefined && params[key] !== null && String(params[key]).trim() !== '') {
      cleanParams[key] = String(params[key]).trim();
    }
  }
  const response = await apiClient.get('/calendar/workload', { params: cleanParams });
  return response.data?.data ?? null;
}

export async function getUnscheduledOrders() {
  const response = await apiClient.get('/calendar/unscheduled');
  return response.data?.data ?? { totalUnscheduled: 0, orders: [] };
}

export async function getOrderSchedule(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/schedule`);
  return response.data?.data ?? null;
}

export async function updateOrderSchedule(orderId, payload) {
  const response = await apiClient.patch(`/orders/${orderId}/schedule`, payload);
  return response.data?.data?.order ?? null;
}
