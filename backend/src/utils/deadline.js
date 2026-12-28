export const DEFAULT_DEADLINE_TIMEZONE =
  process.env.CRAFTFLOW_TIMEZONE || 'Asia/Kolkata';

export const DEADLINE_STATUSES = [
  'NO_DEADLINE',
  'UPCOMING',
  'DUE_SOON',
  'DUE_TODAY',
  'OVERDUE',
  'CLOSED',
];

export const PAYMENT_DEADLINE_STATUSES = [
  'UNPRICED',
  'NO_DEADLINE',
  'UPCOMING',
  'DUE_SOON',
  'DUE_TODAY',
  'OVERDUE',
  'SETTLED',
  'CANCELLED',
];

const CLOSED_DEADLINE_ORDER_STATUSES = new Set([
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
]);

const DUE_SOON_DAYS = 3;
const MS_PER_DAY = 86_400_000;

/**
 * Convert a Date into UTC midnight corresponding to its calendar date in the given IANA timezone.
 */
export const toCalendarDateUtcMs = (date, timeZone = DEFAULT_DEADLINE_TIMEZONE) => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  return Date.UTC(year, month - 1, day);
};

/**
 * Format a Date as YYYY-MM-DD in the given IANA timezone.
 */
export const toCalendarDateString = (date, timeZone = DEFAULT_DEADLINE_TIMEZONE) => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
};

/**
 * Get calendar day difference (target - ref) in the given IANA timezone.
 */
export const getCalendarDaysDiff = (
  targetDate,
  refDate = new Date(),
  timeZone = DEFAULT_DEADLINE_TIMEZONE
) => {
  const targetMs = toCalendarDateUtcMs(new Date(targetDate), timeZone);
  const refMs = toCalendarDateUtcMs(new Date(refDate), timeZone);
  return Math.round((targetMs - refMs) / MS_PER_DAY);
};

/**
 * Extract 24-hour hour and minute in the given IANA timezone.
 */
export const getTimePartsInTimezone = (
  date = new Date(),
  timeZone = DEFAULT_DEADLINE_TIMEZONE
) => {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return { hour, minute };
};

/**
 * Calculate dynamic deadline readiness fields for an order without persisting derived values.
 */
export const calculateDeadlineSummary = (
  order,
  { now = new Date(), timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const expectedDate = order?.expectedDeliveryDate
    ? new Date(order.expectedDeliveryDate)
    : null;
  const isClosed = CLOSED_DEADLINE_ORDER_STATUSES.has(order?.status);

  if (!expectedDate || Number.isNaN(expectedDate.getTime())) {
    return {
      expectedDeliveryDate: null,
      daysUntilDeadline: null,
      isOverdue: false,
      deadlineStatus: isClosed ? 'CLOSED' : 'NO_DEADLINE',
      timezone: timeZone,
    };
  }

  const deadlineCalendarMs = toCalendarDateUtcMs(expectedDate, timeZone);
  const todayCalendarMs = toCalendarDateUtcMs(now, timeZone);
  const daysUntilDeadline = Math.round(
    (deadlineCalendarMs - todayCalendarMs) / MS_PER_DAY
  );

  if (isClosed) {
    return {
      expectedDeliveryDate: expectedDate.toISOString(),
      daysUntilDeadline,
      isOverdue: false,
      deadlineStatus: 'CLOSED',
      timezone: timeZone,
    };
  }

  let deadlineStatus = 'UPCOMING';
  let isOverdue = false;

  if (daysUntilDeadline < 0) {
    deadlineStatus = 'OVERDUE';
    isOverdue = true;
  } else if (daysUntilDeadline === 0) {
    deadlineStatus = 'DUE_TODAY';
  } else if (daysUntilDeadline <= DUE_SOON_DAYS) {
    deadlineStatus = 'DUE_SOON';
  }

  return {
    expectedDeliveryDate: expectedDate.toISOString(),
    daysUntilDeadline,
    isOverdue,
    deadlineStatus,
    timezone: timeZone,
  };
};

/**
 * Calculate on-time fulfilment performance from deliveredAt/pickedUpAt vs expectedDeliveryDate.
 */
export const calculateFulfilmentPerformance = (
  order,
  { timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const rawFulfilledAt =
    order?.fulfilment?.deliveredAt || order?.fulfilment?.pickedUpAt || null;
  const fulfilledDate = rawFulfilledAt ? new Date(rawFulfilledAt) : null;
  const expectedDate = order?.expectedDeliveryDate
    ? new Date(order.expectedDeliveryDate)
    : null;

  const fulfilledAt =
    fulfilledDate && !Number.isNaN(fulfilledDate.getTime())
      ? fulfilledDate.toISOString()
      : null;
  const expectedDeliveryDate =
    expectedDate && !Number.isNaN(expectedDate.getTime())
      ? expectedDate.toISOString()
      : null;

  if (!fulfilledAt || !expectedDeliveryDate) {
    return {
      fulfilledAt,
      expectedDeliveryDate,
      wasDeliveredOnTime: null,
      daysLate: null,
    };
  }

  const fulfilledCalMs = toCalendarDateUtcMs(fulfilledDate, timeZone);
  const deadlineCalMs = toCalendarDateUtcMs(expectedDate, timeZone);
  const diffDays = Math.round((fulfilledCalMs - deadlineCalMs) / MS_PER_DAY);

  return {
    fulfilledAt,
    expectedDeliveryDate,
    wasDeliveredOnTime: diffDays <= 0,
    daysLate: Math.max(0, diffDays),
  };
};

/**
 * Calculate dynamic payment deadline readiness independently from delivery deadlines.
 */
export const calculatePaymentDeadlineSummary = (
  order,
  paymentSummary,
  { now = new Date(), timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const rawDueDate = order?.pricing?.paymentDueDate
    ? new Date(order.pricing.paymentDueDate)
    : null;
  const paymentDueDate =
    rawDueDate && !Number.isNaN(rawDueDate.getTime())
      ? rawDueDate.toISOString()
      : null;

  const todayCalendarMs = toCalendarDateUtcMs(now, timeZone);
  const dueCalendarMs = paymentDueDate
    ? toCalendarDateUtcMs(new Date(paymentDueDate), timeZone)
    : null;
  const daysUntilPaymentDue =
    dueCalendarMs !== null
      ? Math.round((dueCalendarMs - todayCalendarMs) / MS_PER_DAY)
      : null;

  if (order?.status === 'CANCELLED') {
    return {
      paymentDueDate,
      daysUntilPaymentDue,
      isPaymentOverdue: false,
      paymentDeadlineStatus: 'CANCELLED',
      timezone: timeZone,
    };
  }

  if (paymentSummary?.pricingStatus !== 'PRICED') {
    return {
      paymentDueDate,
      daysUntilPaymentDue: null,
      isPaymentOverdue: false,
      paymentDeadlineStatus: 'UNPRICED',
      timezone: timeZone,
    };
  }

  if (
    paymentSummary?.paymentStatus === 'PAID' ||
    paymentSummary?.paymentStatus === 'OVERPAID'
  ) {
    return {
      paymentDueDate,
      daysUntilPaymentDue,
      isPaymentOverdue: false,
      paymentDeadlineStatus: 'SETTLED',
      timezone: timeZone,
    };
  }

  if (!paymentDueDate) {
    return {
      paymentDueDate: null,
      daysUntilPaymentDue: null,
      isPaymentOverdue: false,
      paymentDeadlineStatus: 'NO_DEADLINE',
      timezone: timeZone,
    };
  }

  let paymentDeadlineStatus = 'UPCOMING';
  let isPaymentOverdue = false;

  if (daysUntilPaymentDue < 0) {
    paymentDeadlineStatus = 'OVERDUE';
    isPaymentOverdue = true;
  } else if (daysUntilPaymentDue === 0) {
    paymentDeadlineStatus = 'DUE_TODAY';
  } else if (daysUntilPaymentDue <= DUE_SOON_DAYS) {
    paymentDeadlineStatus = 'DUE_SOON';
  }

  return {
    paymentDueDate,
    daysUntilPaymentDue,
    isPaymentOverdue,
    paymentDeadlineStatus,
    timezone: timeZone,
  };
};
