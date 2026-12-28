import {
  EXPENSE_CATEGORIES,
  FULFILMENT_METHODS,
  ORDER_STATUSES,
} from '../models/Order.js';
import {
  DEFAULT_DEADLINE_TIMEZONE,
  calculateDeadlineSummary,
  calculateFulfilmentPerformance,
  calculatePaymentDeadlineSummary,
  getCalendarDaysDiff,
  toCalendarDateString,
  toCalendarDateUtcMs,
} from './deadline.js';
import { calculateOrderFinanceSummary } from './finance.js';
import { DEFAULT_CURRENCY, paiseToRupees } from './money.js';
import {
  calculateOrderProductionSummary,
  isCurrentRevisionApproved,
} from '../services/orderService.js';

export const ACTIVE_ORDER_STATUSES = [
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
  'READY_FOR_DELIVERY',
  'DISPATCHED',
  'AWAITING_PICKUP',
];

export const ACTIVE_ORDER_STATUS_SET = new Set(ACTIVE_ORDER_STATUSES);

export const FULFILLED_AWAITING_CLOSURE_STATUS_SET = new Set([
  'DELIVERED',
  'PICKED_UP',
]);

export const FULFILLED_OR_COMPLETED_STATUS_SET = new Set([
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
]);

export const VALID_PERIOD_PRESETS = [
  'TODAY',
  'LAST_7_DAYS',
  'LAST_30_DAYS',
  'THIS_MONTH',
  'ALL_TIME',
];

export const VALID_TREND_GRANULARITIES = ['DAY', 'WEEK', 'MONTH'];

const createAnalyticsError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

/**
 * Validate aggregated monetary integer paise remains within IEEE-754 safe integer bounds.
 */
export const assertSafeIntegerPaise = (value, label = 'monetary total') => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw createAnalyticsError(
      `Aggregated ${label} exceeds safe integer paise limits`,
      400
    );
  }
  return value;
};

const safeAddPaise = (acc, delta, label) => {
  const increment = delta ?? 0;
  assertSafeIntegerPaise(increment, label);
  return assertSafeIntegerPaise(acc + increment, label);
};

const toPlainOrder = (orderDoc) => {
  if (!orderDoc) return null;
  return typeof orderDoc.toObject === 'function'
    ? orderDoc.toObject({ transform: false })
    : orderDoc;
};

const toValidDate = (raw) => {
  if (!raw) return null;
  const parsed = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const isStrictCalendarDateString = (raw) => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  return (
    utc.getUTCFullYear() === y &&
    utc.getUTCMonth() === m - 1 &&
    utc.getUTCDate() === d
  );
};

const shiftCalendarDateString = (calDateStr, offsetDays) => {
  const [y, m, d] = calDateStr.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

const getWeekStartCalendarDate = (calDateStr) => {
  const [y, m, d] = calDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun..6=Sat
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  return shiftCalendarDateString(calDateStr, -daysSinceMonday);
};

/**
 * Parse dashboard period, trend granularity, and deadline list cap with strict validation.
 */
export const parseAnalyticsQuery = (
  query = {},
  { now = new Date(), timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const hasStart =
    query.startDate !== undefined && String(query.startDate).trim() !== '';
  const hasEnd =
    query.endDate !== undefined && String(query.endDate).trim() !== '';
  const hasPreset =
    query.preset !== undefined && String(query.preset).trim() !== '';

  let preset = 'ALL_TIME';
  if (hasPreset) {
    const normalizedPreset = String(query.preset).trim().toUpperCase();
    if (!VALID_PERIOD_PRESETS.includes(normalizedPreset)) {
      throw createAnalyticsError(
        `Invalid preset "${query.preset}". Supported values: ${VALID_PERIOD_PRESETS.join(', ')}`,
        400
      );
    }
    preset = normalizedPreset;
  }

  let trendGranularity = 'DAY';
  if (
    query.trendGranularity !== undefined &&
    String(query.trendGranularity).trim() !== ''
  ) {
    const normalizedGranularity = String(query.trendGranularity)
      .trim()
      .toUpperCase();
    if (!VALID_TREND_GRANULARITIES.includes(normalizedGranularity)) {
      throw createAnalyticsError(
        `Invalid trendGranularity "${query.trendGranularity}". Supported values: ${VALID_TREND_GRANULARITIES.join(', ')}`,
        400
      );
    }
    trendGranularity = normalizedGranularity;
  }

  let deadlineLimit = 20;
  if (
    query.deadlineLimit !== undefined &&
    String(query.deadlineLimit).trim() !== ''
  ) {
    const parsedLimit = Number(query.deadlineLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
      throw createAnalyticsError(
        'deadlineLimit must be an integer between 1 and 100',
        400
      );
    }
    deadlineLimit = parsedLimit;
  }

  const todayStr = toCalendarDateString(now, timeZone);

  if (hasStart || hasEnd) {
    const rawStart = hasStart ? String(query.startDate).trim() : null;
    const rawEnd = hasEnd ? String(query.endDate).trim() : null;

    const startIsCal = rawStart ? isStrictCalendarDateString(rawStart) : false;
    const endIsCal = rawEnd ? isStrictCalendarDateString(rawEnd) : false;

    if (rawStart && /^\d{4}-\d{2}-\d{2}/.test(rawStart) && !isStrictCalendarDateString(rawStart.slice(0, 10))) {
      throw createAnalyticsError('Invalid startDate format', 400);
    }
    if (rawEnd && /^\d{4}-\d{2}-\d{2}/.test(rawEnd) && !isStrictCalendarDateString(rawEnd.slice(0, 10))) {
      throw createAnalyticsError('Invalid endDate format', 400);
    }

    const startParsed = rawStart
      ? startIsCal
        ? null
        : toValidDate(rawStart)
      : null;
    const endParsed = rawEnd ? (endIsCal ? null : toValidDate(rawEnd)) : null;

    if (rawStart && !startIsCal && !startParsed) {
      throw createAnalyticsError('Invalid startDate format', 400);
    }
    if (rawEnd && !endIsCal && !endParsed) {
      throw createAnalyticsError('Invalid endDate format', 400);
    }

    // Use calendar-date comparison when inputs are YYYY-MM-DD (or mixed with single bound);
    // use exact UTC instant bounds when ISO timestamps with times are supplied.
    if ((!rawStart || startIsCal) && (!rawEnd || endIsCal)) {
      const startDateString = rawStart || null;
      const endDateString = rawEnd || null;
      if (
        startDateString &&
        endDateString &&
        startDateString > endDateString
      ) {
        throw createAnalyticsError('startDate cannot be after endDate', 400);
      }

      return {
        isFiltered: true,
        mode: 'CALENDAR',
        preset: 'CUSTOM',
        startDateString,
        endDateString,
        startMs: startDateString
          ? toCalendarDateUtcMs(new Date(`${startDateString}T00:00:00Z`), 'UTC')
          : null,
        endMs: endDateString
          ? toCalendarDateUtcMs(new Date(`${endDateString}T00:00:00Z`), 'UTC')
          : null,
        startDate: startDateString,
        endDate: endDateString,
        timezone: timeZone,
        trendGranularity,
        deadlineLimit,
      };
    }

    const startMs = startParsed
      ? startParsed.getTime()
      : startIsCal
        ? Date.parse(`${rawStart}T00:00:00Z`) - 330 * 60 * 1000
        : null;
    const endMs = endParsed
      ? endParsed.getTime()
      : endIsCal
        ? Date.parse(`${rawEnd}T23:59:59.999Z`) - 330 * 60 * 1000
        : null;

    if (startMs !== null && endMs !== null && startMs > endMs) {
      throw createAnalyticsError('startDate cannot be after endDate', 400);
    }

    return {
      isFiltered: true,
      mode: 'TIMESTAMP',
      preset: 'CUSTOM',
      startDateString: startParsed
        ? toCalendarDateString(startParsed, timeZone)
        : rawStart,
      endDateString: endParsed
        ? toCalendarDateString(endParsed, timeZone)
        : rawEnd,
      startMs,
      endMs,
      startDate: startParsed ? startParsed.toISOString() : rawStart,
      endDate: endParsed ? endParsed.toISOString() : rawEnd,
      timezone: timeZone,
      trendGranularity,
      deadlineLimit,
    };
  }

  if (preset !== 'ALL_TIME') {
    let startDateString = todayStr;
    if (preset === 'LAST_7_DAYS') {
      startDateString = shiftCalendarDateString(todayStr, -6);
    } else if (preset === 'LAST_30_DAYS') {
      startDateString = shiftCalendarDateString(todayStr, -29);
    } else if (preset === 'THIS_MONTH') {
      startDateString = `${todayStr.slice(0, 7)}-01`;
    }

    return {
      isFiltered: true,
      mode: 'CALENDAR',
      preset,
      startDateString,
      endDateString: todayStr,
      startDate: startDateString,
      endDate: todayStr,
      timezone: timeZone,
      trendGranularity,
      deadlineLimit,
    };
  }

  return {
    isFiltered: false,
    mode: 'ALL_TIME',
    preset: 'ALL_TIME',
    startDateString: null,
    endDateString: null,
    startMs: null,
    endMs: null,
    startDate: null,
    endDate: null,
    timezone: timeZone,
    trendGranularity,
    deadlineLimit,
  };
};

/**
 * Evaluate whether an actual event Date falls within the parsed period.
 */
export const isDateInPeriod = (
  eventDate,
  period,
  timeZone = DEFAULT_DEADLINE_TIMEZONE
) => {
  const valid = toValidDate(eventDate);
  if (!valid) return false;
  if (!period || !period.isFiltered) return true;

  if (period.mode === 'TIMESTAMP') {
    const ms = valid.getTime();
    if (period.startMs !== null && ms < period.startMs) return false;
    if (period.endMs !== null && ms > period.endMs) return false;
    return true;
  }

  const calStr = toCalendarDateString(valid, timeZone);
  if (period.startDateString && calStr < period.startDateString) return false;
  if (period.endDateString && calStr > period.endDateString) return false;
  return true;
};

/**
 * Extract actual completion event date without falling back to Order.updatedAt.
 */
export const getOrderCompletionDate = (order) => {
  const direct = toValidDate(order?.fulfilment?.completedAt);
  if (direct) return direct;

  const history = Array.isArray(order?.fulfilmentHistory)
    ? order.fulfilmentHistory
    : [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const evt = history[i];
    if (evt?.eventType === 'ORDER_COMPLETED' || evt?.updatedStatus === 'COMPLETED') {
      const fromValues = toValidDate(evt?.updatedValues?.completedAt);
      if (fromValues) return fromValues;
      const recorded = toValidDate(evt?.recordedAt);
      if (recorded) return recorded;
    }
  }

  return null;
};

/**
 * Extract actual cancellation event date without falling back to Order.updatedAt.
 */
export const getOrderCancellationDate = (order) => {
  const direct = toValidDate(order?.cancelledAt);
  if (direct) return direct;

  const history = Array.isArray(order?.fulfilmentHistory)
    ? order.fulfilmentHistory
    : [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const evt = history[i];
    if (evt?.eventType === 'ORDER_CANCELLED' || evt?.updatedStatus === 'CANCELLED') {
      const recorded = toValidDate(evt?.recordedAt);
      if (recorded) return recorded;
    }
  }

  return null;
};

/**
 * Section 1: Build centralized Dashboard Overview metrics.
 */
export const buildDashboardOverview = (
  orders,
  {
    totalCustomers = 0,
    activeProductTemplates = 0,
    notificationSummary = null,
    now = new Date(),
    timeZone = DEFAULT_DEADLINE_TIMEZONE,
  } = {}
) => {
  const statusCounts = {};
  for (const status of ORDER_STATUSES) {
    statusCounts[status] = 0;
  }

  let totalActiveOrders = 0;
  let ordersDueToday = 0;
  let upcomingDeadlines = 0;
  let overdueOrders = 0;
  let totalPendingPaymentsPaise = 0;

  for (const rawOrder of orders) {
    const order = toPlainOrder(rawOrder);
    const status = ORDER_STATUSES.includes(order.status) ? order.status : 'NEW';
    statusCounts[status] += 1;

    if (ACTIVE_ORDER_STATUS_SET.has(status)) {
      totalActiveOrders += 1;
      const deadlineSummary = calculateDeadlineSummary(order, { now, timeZone });
      if (deadlineSummary.deadlineStatus === 'DUE_TODAY') {
        ordersDueToday += 1;
      } else if (
        deadlineSummary.deadlineStatus === 'DUE_SOON' ||
        deadlineSummary.deadlineStatus === 'UPCOMING'
      ) {
        upcomingDeadlines += 1;
      } else if (deadlineSummary.deadlineStatus === 'OVERDUE') {
        overdueOrders += 1;
      }
    }

    if (status !== 'CANCELLED') {
      const finance = calculateOrderFinanceSummary(order, { now, timeZone });
      if (
        finance.paymentSummary.pricingStatus === 'PRICED' &&
        finance.paymentSummary.pendingBalancePaise
      ) {
        totalPendingPaymentsPaise = safeAddPaise(
          totalPendingPaymentsPaise,
          finance.paymentSummary.pendingBalancePaise,
          'totalPendingPayments'
        );
      }
    }
  }

  const deliveredOrders = statusCounts.DELIVERED;
  const pickedUpOrders = statusCounts.PICKED_UP;
  const completedOrders = statusCounts.COMPLETED;

  return {
    totalOrders: orders.length,
    newOrders: statusCounts.NEW,
    confirmedOrders: statusCounts.CONFIRMED,
    inProgressOrders: statusCounts.IN_PROGRESS,
    readyForDeliveryOrders: statusCounts.READY_FOR_DELIVERY,
    dispatchedOrders: statusCounts.DISPATCHED,
    awaitingPickupOrders: statusCounts.AWAITING_PICKUP,
    deliveredOrders,
    pickedUpOrders,
    completedOrders,
    cancelledOrders: statusCounts.CANCELLED,
    totalActiveOrders,
    fulfilledAwaitingCompletionOrders: deliveredOrders + pickedUpOrders,
    fulfilledOrders: deliveredOrders + pickedUpOrders + completedOrders,
    ordersDueToday,
    upcomingDeadlines,
    overdueOrders,
    totalCustomers,
    activeProductTemplates,
    totalPendingPayments: paiseToRupees(totalPendingPaymentsPaise),
    totalPendingPaymentsPaise,
    currency: DEFAULT_CURRENCY,
    unreadNotifications: notificationSummary?.totalUnread ?? 0,
    activeUnreadNotifications: notificationSummary?.activeUnread ?? 0,
    activeUrgentNotifications: notificationSummary?.activeUrgent ?? 0,
    statusDefinitions: {
      activeStatuses: [...ACTIVE_ORDER_STATUSES],
      fulfilledAwaitingCompletionStatuses: ['DELIVERED', 'PICKED_UP'],
      explicitCompletedStatus: 'COMPLETED',
      cancelledStatus: 'CANCELLED',
    },
  };
};

/**
 * Section 2: Build Order Analytics (status, template, method, period counts, trends & rates).
 */
export const buildOrderAnalytics = (
  orders,
  period,
  { timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const countByStatus = {};
  for (const status of ORDER_STATUSES) {
    countByStatus[status] = 0;
  }

  const countByFulfilmentMethod = {};
  for (const method of FULFILMENT_METHODS) {
    countByFulfilmentMethod[method] = 0;
  }
  countByFulfilmentMethod.UNASSIGNED = 0;

  const templateMap = new Map();
  const trendMap = new Map();

  let ordersCreatedInPeriod = 0;
  let ordersCompletedInPeriod = 0;
  let ordersCancelledInPeriod = 0;
  let cohortCompletedCount = 0;
  let cohortCancelledCount = 0;
  let overallCompletedCount = 0;
  let overallCancelledCount = 0;
  let unknownCompletionDateCount = 0;
  let unknownCancellationDateCount = 0;

  const granularity = period?.trendGranularity || 'DAY';

  for (const rawOrder of orders) {
    const order = toPlainOrder(rawOrder);
    const status = ORDER_STATUSES.includes(order.status) ? order.status : 'NEW';
    countByStatus[status] += 1;

    const method = order.fulfilment?.method;
    if (method && FULFILMENT_METHODS.includes(method)) {
      countByFulfilmentMethod[method] += 1;
    } else {
      countByFulfilmentMethod.UNASSIGNED += 1;
    }

    const templateId = order.productTemplateId
      ? String(order.productTemplateId)
      : 'UNKNOWN';
    const templateName = order.templateSnapshot?.templateName || 'Unknown Template';
    const category = order.templateSnapshot?.category || 'Uncategorized';

    if (!templateMap.has(templateId)) {
      templateMap.set(templateId, {
        productTemplateId: templateId === 'UNKNOWN' ? null : templateId,
        templateName,
        category,
        orderCount: 0,
        activeOrderCount: 0,
        completedOrderCount: 0,
        cancelledOrderCount: 0,
      });
    }
    const tplEntry = templateMap.get(templateId);
    tplEntry.orderCount += 1;
    if (ACTIVE_ORDER_STATUS_SET.has(status)) tplEntry.activeOrderCount += 1;
    if (status === 'COMPLETED') tplEntry.completedOrderCount += 1;
    if (status === 'CANCELLED') tplEntry.cancelledOrderCount += 1;

    const createdInPeriod = isDateInPeriod(order.createdAt, period, timeZone);
    if (createdInPeriod) {
      ordersCreatedInPeriod += 1;
      if (status === 'COMPLETED') cohortCompletedCount += 1;
      if (status === 'CANCELLED') cohortCancelledCount += 1;

      const createdDate = toValidDate(order.createdAt);
      if (createdDate) {
        const calDate = toCalendarDateString(createdDate, timeZone);
        let bucketKey = calDate;
        if (granularity === 'MONTH') {
          bucketKey = calDate.slice(0, 7);
        } else if (granularity === 'WEEK') {
          bucketKey = getWeekStartCalendarDate(calDate);
        }
        trendMap.set(bucketKey, (trendMap.get(bucketKey) || 0) + 1);
      }
    }

    if (status === 'COMPLETED') {
      overallCompletedCount += 1;
      const completedAt = getOrderCompletionDate(order);
      if (!completedAt) {
        unknownCompletionDateCount += 1;
      }
      if (!period?.isFiltered) {
        ordersCompletedInPeriod += 1;
      } else if (completedAt && isDateInPeriod(completedAt, period, timeZone)) {
        ordersCompletedInPeriod += 1;
      }
    }

    if (status === 'CANCELLED') {
      overallCancelledCount += 1;
      const cancelledAt = getOrderCancellationDate(order);
      if (!cancelledAt) {
        unknownCancellationDateCount += 1;
      }
      if (!period?.isFiltered) {
        ordersCancelledInPeriod += 1;
      } else if (cancelledAt && isDateInPeriod(cancelledAt, period, timeZone)) {
        ordersCancelledInPeriod += 1;
      }
    }
  }

  const countByProductTemplate = Array.from(templateMap.values()).sort((a, b) => {
    if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
    return a.templateName.localeCompare(b.templateName);
  });

  const orderCreationTrends = Array.from(trendMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([periodKey, count]) => ({ period: periodKey, count }));

  const totalOrders = orders.length;
  const overallCompletionRate =
    totalOrders > 0
      ? Number(((overallCompletedCount / totalOrders) * 100).toFixed(2))
      : null;
  const overallCancellationRate =
    totalOrders > 0
      ? Number(((overallCancelledCount / totalOrders) * 100).toFixed(2))
      : null;

  const periodCompletionRate = period?.isFiltered
    ? ordersCreatedInPeriod > 0
      ? Number(((cohortCompletedCount / ordersCreatedInPeriod) * 100).toFixed(2))
      : null
    : overallCompletionRate;

  const periodCancellationRate = period?.isFiltered
    ? ordersCreatedInPeriod > 0
      ? Number(((cohortCancelledCount / ordersCreatedInPeriod) * 100).toFixed(2))
      : null
    : overallCancellationRate;

  return {
    countByStatus,
    countByProductTemplate,
    countByFulfilmentMethod,
    ordersCreatedInPeriod,
    ordersCompletedInPeriod,
    ordersCancelledInPeriod,
    unknownCompletionDateCount,
    unknownCancellationDateCount,
    trendGranularity: granularity,
    orderCreationTrends,
    completionRate: periodCompletionRate,
    cancellationRate: periodCancellationRate,
    overallCompletionRate,
    overallCancellationRate,
    rateBasis: period?.isFiltered
      ? 'COHORT_CREATED_IN_PERIOD (overall rates also provided)'
      : 'ALL_ORDERS',
  };
};

/**
 * Section 3: Build Production Analytics reusing calculateOrderProductionSummary.
 * Excludes cancelled orders (and fulfilled/completed post-production closures) from active workload.
 */
export const buildProductionAnalytics = (orders) => {
  let totalOrderedQuantity = 0;
  let totalCompletedQuantity = 0;
  let remainingQuantity = 0;
  let ordersAwaitingProduction = 0;
  let ordersInProduction = 0;
  let ordersCompletedProduction = 0;
  let activeProductionOrderCount = 0;

  const templateWorkloadMap = new Map();

  for (const rawOrder of orders) {
    const order = toPlainOrder(rawOrder);
    if (!ACTIVE_ORDER_STATUS_SET.has(order.status)) {
      continue;
    }

    activeProductionOrderCount += 1;
    const summary = calculateOrderProductionSummary(order);
    totalOrderedQuantity += summary.totalOrderedQuantity;
    totalCompletedQuantity += summary.totalCompletedQuantity;
    remainingQuantity += summary.remainingQuantity;

    if (summary.productionStatus === 'NOT_STARTED') {
      ordersAwaitingProduction += 1;
    } else if (summary.productionStatus === 'IN_PROGRESS') {
      ordersInProduction += 1;
    } else if (summary.productionStatus === 'COMPLETED') {
      ordersCompletedProduction += 1;
    }

    const templateId = order.productTemplateId
      ? String(order.productTemplateId)
      : 'UNKNOWN';
    const templateName = order.templateSnapshot?.templateName || 'Unknown Template';
    const category = order.templateSnapshot?.category || 'Uncategorized';

    if (!templateWorkloadMap.has(templateId)) {
      templateWorkloadMap.set(templateId, {
        productTemplateId: templateId === 'UNKNOWN' ? null : templateId,
        templateName,
        category,
        activeOrderCount: 0,
        totalOrderedQuantity: 0,
        totalCompletedQuantity: 0,
        remainingQuantity: 0,
        progressPercentage: null,
      });
    }

    const entry = templateWorkloadMap.get(templateId);
    entry.activeOrderCount += 1;
    entry.totalOrderedQuantity += summary.totalOrderedQuantity;
    entry.totalCompletedQuantity += summary.totalCompletedQuantity;
    entry.remainingQuantity += summary.remainingQuantity;
  }

  const workloadByProductTemplate = Array.from(templateWorkloadMap.values())
    .map((entry) => ({
      ...entry,
      progressPercentage:
        entry.totalOrderedQuantity > 0
          ? Number(
              ((entry.totalCompletedQuantity / entry.totalOrderedQuantity) * 100).toFixed(2)
            )
          : null,
    }))
    .sort((a, b) => {
      if (b.remainingQuantity !== a.remainingQuantity) {
        return b.remainingQuantity - a.remainingQuantity;
      }
      return b.totalOrderedQuantity - a.totalOrderedQuantity;
    });

  const overallProgressPercentage =
    totalOrderedQuantity > 0
      ? Number(((totalCompletedQuantity / totalOrderedQuantity) * 100).toFixed(2))
      : null;

  return {
    scope: 'ACTIVE_NON_CANCELLED_ORDERS',
    activeProductionOrderCount,
    totalOrderedQuantity,
    totalCompletedQuantity,
    remainingQuantity,
    ordersAwaitingProduction,
    ordersInProduction,
    ordersCompletedProduction,
    overallProgressPercentage,
    workloadByProductTemplate,
  };
};

const toLightweightOrderCard = (
  order,
  {
    daysRemaining = null,
    productionProgress = 0,
    pendingPayment = null,
    pendingPaymentPaise = null,
    extra = {},
  } = {}
) => ({
  orderId: String(order._id || order.id),
  orderNumber: order.orderNumber,
  customerName: order.customerSnapshot?.name || 'Customer',
  productTemplateName: order.templateSnapshot?.templateName || 'Unknown Template',
  currentStatus: order.status,
  expectedDeliveryDate: order.expectedDeliveryDate
    ? new Date(order.expectedDeliveryDate).toISOString()
    : null,
  daysRemaining,
  daysOverdue:
    daysRemaining !== null && daysRemaining < 0 ? Math.abs(daysRemaining) : 0,
  productionProgress,
  pendingPayment,
  pendingPaymentPaise,
  ...extra,
});

const sortByUrgencyThenDeadline = (a, b) => {
  const aDays = a.daysRemaining ?? Number.MAX_SAFE_INTEGER;
  const bDays = b.daysRemaining ?? Number.MAX_SAFE_INTEGER;
  if (aDays !== bDays) return aDays - bDays;
  return String(a.orderNumber || '').localeCompare(String(b.orderNumber || ''));
};

/**
 * Section 4: Build current live Deadline Analytics (independent of historical period filters).
 */
export const buildDeadlineAnalytics = (
  orders,
  {
    now = new Date(),
    timeZone = DEFAULT_DEADLINE_TIMEZONE,
    limit = 20,
  } = {}
) => {
  const dueTodayList = [];
  const dueTomorrowList = [];
  const dueWithinNext7DaysList = [];
  const overdueOrdersList = [];
  const ordersWithoutDeadlinesList = [];
  const upcomingOrderDeadlinesList = [];
  const upcomingPaymentDeadlinesList = [];
  const overduePaymentOrdersList = [];
  const upcomingCustomerPickupsList = [];

  for (const rawOrder of orders) {
    const order = toPlainOrder(rawOrder);
    const prodSummary = calculateOrderProductionSummary(order);
    const finance = calculateOrderFinanceSummary(order, { now, timeZone });
    const deadlineSummary = calculateDeadlineSummary(order, { now, timeZone });

    const pendingPayment = finance.paymentSummary.pendingBalance;
    const pendingPaymentPaise = finance.paymentSummary.pendingBalancePaise;
    const productionProgress =
      prodSummary.totalOrderedQuantity > 0
        ? prodSummary.productionProgressPercentage
        : null;

    // Delivery / production deadline analytics exclude DELIVERED, PICKED_UP, COMPLETED, CANCELLED
    if (deadlineSummary.deadlineStatus !== 'CLOSED') {
      if (deadlineSummary.deadlineStatus === 'NO_DEADLINE') {
        ordersWithoutDeadlinesList.push(
          toLightweightOrderCard(order, {
            daysRemaining: null,
            productionProgress,
            pendingPayment,
            pendingPaymentPaise,
          })
        );
      } else {
        const diff = deadlineSummary.daysUntilDeadline;
        const card = toLightweightOrderCard(order, {
          daysRemaining: diff,
          productionProgress,
          pendingPayment,
          pendingPaymentPaise,
        });

        if (diff < 0) {
          overdueOrdersList.push(card);
        } else {
          upcomingOrderDeadlinesList.push(card);
          if (diff === 0) {
            dueTodayList.push(card);
          } else if (diff === 1) {
            dueTomorrowList.push(card);
          }
          if (diff >= 0 && diff <= 7) {
            dueWithinNext7DaysList.push(card);
          }
        }
      }
    }

    // Payment deadline analytics include COMPLETED (and DELIVERED/PICKED_UP) orders with pending balances
    const payDeadline = finance.paymentDeadlineSummary;
    if (
      order.status !== 'CANCELLED' &&
      finance.paymentSummary.pricingStatus === 'PRICED' &&
      pendingPaymentPaise > 0 &&
      payDeadline.paymentDueDate
    ) {
      const payDiff = payDeadline.daysUntilPaymentDue;
      const payCard = toLightweightOrderCard(order, {
        daysRemaining: payDiff,
        productionProgress,
        pendingPayment,
        pendingPaymentPaise,
        extra: {
          paymentDueDate: payDeadline.paymentDueDate,
          paymentDeadlineStatus: payDeadline.paymentDeadlineStatus,
        },
      });

      if (payDeadline.isPaymentOverdue) {
        overduePaymentOrdersList.push(payCard);
      } else {
        upcomingPaymentDeadlinesList.push(payCard);
      }
    }

    // Upcoming & overdue customer pickups for AWAITING_PICKUP orders
    if (
      order.status === 'AWAITING_PICKUP' &&
      order.fulfilment?.method === 'CUSTOMER_PICKUP' &&
      order.fulfilment?.scheduledPickupDate
    ) {
      const pickupDiff = getCalendarDaysDiff(
        order.fulfilment.scheduledPickupDate,
        now,
        timeZone
      );
      upcomingCustomerPickupsList.push(
        toLightweightOrderCard(order, {
          daysRemaining: pickupDiff,
          productionProgress,
          pendingPayment,
          pendingPaymentPaise,
          extra: {
            scheduledPickupDate: new Date(
              order.fulfilment.scheduledPickupDate
            ).toISOString(),
            pickupLocation: order.fulfilment.pickupLocation || '',
          },
        })
      );
    }
  }

  dueTodayList.sort(sortByUrgencyThenDeadline);
  dueTomorrowList.sort(sortByUrgencyThenDeadline);
  dueWithinNext7DaysList.sort(sortByUrgencyThenDeadline);
  overdueOrdersList.sort(sortByUrgencyThenDeadline);
  upcomingOrderDeadlinesList.sort(sortByUrgencyThenDeadline);
  upcomingPaymentDeadlinesList.sort(sortByUrgencyThenDeadline);
  overduePaymentOrdersList.sort(sortByUrgencyThenDeadline);
  upcomingCustomerPickupsList.sort(sortByUrgencyThenDeadline);

  const sliceList = (arr) => arr.slice(0, limit);

  return {
    timezone: timeZone,
    limitPerList: limit,
    counts: {
      dueToday: dueTodayList.length,
      dueTomorrow: dueTomorrowList.length,
      dueWithinNext7Days: dueWithinNext7DaysList.length,
      overdueOrders: overdueOrdersList.length,
      ordersWithoutDeadlines: ordersWithoutDeadlinesList.length,
      upcomingOrderDeadlines: upcomingOrderDeadlinesList.length,
      upcomingPaymentDeadlines: upcomingPaymentDeadlinesList.length,
      overduePaymentOrders: overduePaymentOrdersList.length,
      upcomingCustomerPickups: upcomingCustomerPickupsList.length,
    },
    dueToday: sliceList(dueTodayList),
    dueTomorrow: sliceList(dueTomorrowList),
    dueWithinNext7Days: sliceList(dueWithinNext7DaysList),
    overdueOrders: sliceList(overdueOrdersList),
    ordersWithoutDeadlines: sliceList(ordersWithoutDeadlinesList),
    upcomingOrderDeadlines: sliceList(upcomingOrderDeadlinesList),
    upcomingPaymentDeadlines: sliceList(upcomingPaymentDeadlinesList),
    overduePaymentOrders: sliceList(overduePaymentOrdersList),
    upcomingCustomerPickups: sliceList(upcomingCustomerPickupsList),
  };
};

/**
 * Section 5: Build Financial Analytics using integer paise with safe-integer bounds checking.
 */
export const buildFinancialAnalytics = (
  orders,
  period,
  { now = new Date(), timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  let totalPricedOrderValuePaise = 0;
  let approvedOrderValuePaise = 0;
  let fulfilledOrderValuePaise = 0;
  let completedOrderValuePaise = 0;

  let pricedOrderCount = 0;
  let unpricedOrderCount = 0;
  let partiallyPricedOrderCount = 0;
  let approvedPricedOrderCount = 0;
  let fulfilledPricedOrderCount = 0;
  let cancelledOrderCount = 0;

  let totalPaymentsReceivedPaise = 0;
  let totalPendingPaymentsPaise = 0;
  let totalOverpaidAmountPaise = 0;
  let totalRecordedExpensesPaise = 0;
  let retainedCustomerFundsPaise = 0;
  let estimatedOrderProfitPaise = 0;
  let expensesOnCancelledOrUnpricedPaise = 0;

  let paymentsReceivedInPeriodPaise = 0;
  let expensesRecordedInPeriodPaise = 0;
  let voidedPaymentCount = 0;
  let voidedExpenseCount = 0;

  const expensesByCategoryPaise = {};
  for (const cat of EXPENSE_CATEGORIES) {
    expensesByCategoryPaise[cat] = 0;
  }

  for (const rawOrder of orders) {
    const order = toPlainOrder(rawOrder);
    const isCancelled = order.status === 'CANCELLED';
    const finance = calculateOrderFinanceSummary(order, { now, timeZone });
    const pricingStatus = finance.paymentSummary.pricingStatus;

    // Count voided records for audit transparency while excluding them from sums
    for (const payment of order.payments || []) {
      if ((payment.status || 'ACTIVE') === 'VOIDED') {
        voidedPaymentCount += 1;
        continue;
      }
      const amt = payment.amountPaise || 0;
      totalPaymentsReceivedPaise = safeAddPaise(
        totalPaymentsReceivedPaise,
        amt,
        'totalPaymentsReceived'
      );
      if (isDateInPeriod(payment.paymentDate, period, timeZone)) {
        paymentsReceivedInPeriodPaise = safeAddPaise(
          paymentsReceivedInPeriodPaise,
          amt,
          'paymentsReceivedInPeriod'
        );
      }
    }

    for (const expense of order.expenses || []) {
      if ((expense.status || 'ACTIVE') === 'VOIDED') {
        voidedExpenseCount += 1;
        continue;
      }
      const amt = expense.amountPaise || 0;
      totalRecordedExpensesPaise = safeAddPaise(
        totalRecordedExpensesPaise,
        amt,
        'totalRecordedExpenses'
      );
      if (expensesByCategoryPaise[expense.category] !== undefined) {
        expensesByCategoryPaise[expense.category] = safeAddPaise(
          expensesByCategoryPaise[expense.category],
          amt,
          `expensesByCategory.${expense.category}`
        );
      }
      if (isDateInPeriod(expense.expenseDate, period, timeZone)) {
        expensesRecordedInPeriodPaise = safeAddPaise(
          expensesRecordedInPeriodPaise,
          amt,
          'expensesRecordedInPeriod'
        );
      }
    }

    if (isCancelled) {
      cancelledOrderCount += 1;
      retainedCustomerFundsPaise = safeAddPaise(
        retainedCustomerFundsPaise,
        finance.paymentSummary.retainedCustomerFundsPaise,
        'retainedCustomerFunds'
      );
      expensesOnCancelledOrUnpricedPaise = safeAddPaise(
        expensesOnCancelledOrUnpricedPaise,
        finance.expenseSummary.totalExpensesPaise,
        'expensesOnCancelledOrUnpriced'
      );
      continue;
    }

    if (pricingStatus === 'UNPRICED') {
      unpricedOrderCount += 1;
      expensesOnCancelledOrUnpricedPaise = safeAddPaise(
        expensesOnCancelledOrUnpricedPaise,
        finance.expenseSummary.totalExpensesPaise,
        'expensesOnCancelledOrUnpriced'
      );
      continue;
    }

    if (pricingStatus === 'PARTIALLY_PRICED') {
      partiallyPricedOrderCount += 1;
      expensesOnCancelledOrUnpricedPaise = safeAddPaise(
        expensesOnCancelledOrUnpricedPaise,
        finance.expenseSummary.totalExpensesPaise,
        'expensesOnCancelledOrUnpriced'
      );
      continue;
    }

    // Non-cancelled & fully PRICED order
    pricedOrderCount += 1;
    const orderAmountPaise = finance.paymentSummary.finalOrderAmountPaise;
    totalPricedOrderValuePaise = safeAddPaise(
      totalPricedOrderValuePaise,
      orderAmountPaise,
      'totalPricedOrderValue'
    );

    if (isCurrentRevisionApproved(order)) {
      approvedPricedOrderCount += 1;
      approvedOrderValuePaise = safeAddPaise(
        approvedOrderValuePaise,
        orderAmountPaise,
        'approvedOrderValue'
      );
    }

    if (FULFILLED_OR_COMPLETED_STATUS_SET.has(order.status)) {
      fulfilledPricedOrderCount += 1;
      fulfilledOrderValuePaise = safeAddPaise(
        fulfilledOrderValuePaise,
        orderAmountPaise,
        'fulfilledOrderValue'
      );
    }

    if (order.status === 'COMPLETED') {
      completedOrderValuePaise = safeAddPaise(
        completedOrderValuePaise,
        orderAmountPaise,
        'completedOrderValue'
      );
    }

    totalPendingPaymentsPaise = safeAddPaise(
      totalPendingPaymentsPaise,
      finance.paymentSummary.pendingBalancePaise,
      'totalPendingPayments'
    );
    totalOverpaidAmountPaise = safeAddPaise(
      totalOverpaidAmountPaise,
      finance.paymentSummary.overpaidAmountPaise,
      'totalOverpaidAmount'
    );
    estimatedOrderProfitPaise = safeAddPaise(
      estimatedOrderProfitPaise,
      finance.profitability.estimatedOrderProfitPaise,
      'estimatedOrderProfit'
    );
  }

  const netRecordedCashFlowPaise = assertSafeIntegerPaise(
    totalPaymentsReceivedPaise - totalRecordedExpensesPaise,
    'netRecordedCashFlow'
  );
  const netCashFlowInPeriodPaise = assertSafeIntegerPaise(
    paymentsReceivedInPeriodPaise - expensesRecordedInPeriodPaise,
    'netCashFlowInPeriod'
  );

  const expensesByCategory = {};
  for (const cat of EXPENSE_CATEGORIES) {
    expensesByCategory[cat] = paiseToRupees(expensesByCategoryPaise[cat]);
  }

  const estimatedProfitMargin =
    pricedOrderCount > 0 && totalPricedOrderValuePaise > 0
      ? Number(
          ((estimatedOrderProfitPaise / totalPricedOrderValuePaise) * 100).toFixed(2)
        )
      : null;

  return {
    currency: DEFAULT_CURRENCY,
    pricedOrderCount,
    unpricedOrderCount,
    partiallyPricedOrderCount,
    approvedPricedOrderCount,
    fulfilledPricedOrderCount,
    cancelledOrderCount,
    totalPricedOrderValue: paiseToRupees(totalPricedOrderValuePaise),
    totalPricedOrderValuePaise,
    approvedOrderValue: paiseToRupees(approvedOrderValuePaise),
    approvedOrderValuePaise,
    fulfilledOrderValue: paiseToRupees(fulfilledOrderValuePaise),
    fulfilledOrderValuePaise,
    completedOrderValue: paiseToRupees(completedOrderValuePaise),
    completedOrderValuePaise,
    totalPaymentsReceived: paiseToRupees(totalPaymentsReceivedPaise),
    totalPaymentsReceivedPaise,
    totalPendingPayments: paiseToRupees(totalPendingPaymentsPaise),
    totalPendingPaymentsPaise,
    totalOverpaidAmount: paiseToRupees(totalOverpaidAmountPaise),
    totalOverpaidAmountPaise,
    totalRecordedExpenses: paiseToRupees(totalRecordedExpensesPaise),
    totalRecordedExpensesPaise,
    expensesByCategory,
    expensesByCategoryPaise,
    estimatedOrderProfit:
      pricedOrderCount > 0 ? paiseToRupees(estimatedOrderProfitPaise) : null,
    estimatedOrderProfitPaise: pricedOrderCount > 0 ? estimatedOrderProfitPaise : null,
    estimatedProfitMargin,
    netRecordedCashFlow: paiseToRupees(netRecordedCashFlowPaise),
    netRecordedCashFlowPaise,
    retainedCustomerFunds: paiseToRupees(retainedCustomerFundsPaise),
    retainedCustomerFundsPaise,
    expensesOnCancelledOrUnpriced: paiseToRupees(expensesOnCancelledOrUnpricedPaise),
    expensesOnCancelledOrUnpricedPaise,
    periodCashFlow: {
      paymentsReceived: paiseToRupees(paymentsReceivedInPeriodPaise),
      paymentsReceivedPaise: paymentsReceivedInPeriodPaise,
      expensesRecorded: paiseToRupees(expensesRecordedInPeriodPaise),
      expensesRecordedPaise: expensesRecordedInPeriodPaise,
      netCashFlow: paiseToRupees(netCashFlowInPeriodPaise),
      netCashFlowPaise: netCashFlowInPeriodPaise,
    },
    excludedRecords: {
      voidedPaymentCount,
      voidedExpenseCount,
    },
  };
};

/**
 * Fulfilment & On-Time Performance Analytics reusing calculateFulfilmentPerformance.
 */
export const buildFulfilmentAnalytics = (
  orders,
  period,
  { timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const byMethod = {};
  for (const m of FULFILMENT_METHODS) {
    byMethod[m] = 0;
  }
  byMethod.UNASSIGNED = 0;

  let fulfilledCount = 0;
  let deliveredCount = 0;
  let pickedUpCount = 0;
  let completedCount = 0;
  let dispatchedCount = 0;
  let awaitingPickupCount = 0;
  let onTimeCount = 0;
  let lateCount = 0;
  let unknownPerformanceCount = 0;
  let totalDaysLate = 0;

  for (const rawOrder of orders) {
    const order = toPlainOrder(rawOrder);
    const method = order.fulfilment?.method;
    if (method && FULFILMENT_METHODS.includes(method)) {
      byMethod[method] += 1;
    } else {
      byMethod.UNASSIGNED += 1;
    }

    if (order.status === 'DISPATCHED') dispatchedCount += 1;
    if (order.status === 'AWAITING_PICKUP') awaitingPickupCount += 1;

    if (!FULFILLED_OR_COMPLETED_STATUS_SET.has(order.status)) {
      continue;
    }

    const perf = calculateFulfilmentPerformance(order, { timeZone });
    if (period?.isFiltered && (!perf.fulfilledAt || !isDateInPeriod(perf.fulfilledAt, period, timeZone))) {
      continue;
    }

    fulfilledCount += 1;
    if (order.status === 'DELIVERED') deliveredCount += 1;
    if (order.status === 'PICKED_UP') pickedUpCount += 1;
    if (order.status === 'COMPLETED') completedCount += 1;

    if (perf.wasDeliveredOnTime === true) {
      onTimeCount += 1;
    } else if (perf.wasDeliveredOnTime === false) {
      lateCount += 1;
      totalDaysLate += perf.daysLate || 0;
    } else {
      unknownPerformanceCount += 1;
    }
  }

  const evaluatedCount = onTimeCount + lateCount;
  const onTimeDeliveryRate =
    evaluatedCount > 0
      ? Number(((onTimeCount / evaluatedCount) * 100).toFixed(2))
      : null;
  const averageDaysLate =
    lateCount > 0 ? Number((totalDaysLate / lateCount).toFixed(2)) : null;

  return {
    timezone: timeZone,
    byMethod,
    fulfilledCount,
    deliveredCount,
    pickedUpCount,
    completedCount,
    dispatchedCount,
    awaitingPickupCount,
    onTimeCount,
    lateCount,
    unknownPerformanceCount,
    onTimeDeliveryRate,
    averageDaysLate,
  };
};
