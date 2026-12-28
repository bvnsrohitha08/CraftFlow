import { ORDER_STATUSES } from '../models/Order.js';
import {
  DEFAULT_DEADLINE_TIMEZONE,
  getCalendarDaysDiff,
  toCalendarDateString,
  toCalendarDateUtcMs,
} from './deadline.js';
import { calculateOrderFinanceSummary } from './finance.js';

export const CALENDAR_EVENT_TYPES = [
  'ORDER_DEADLINE',
  'PRODUCTION_START',
  'PRODUCTION_END',
  'CUSTOMER_PICKUP',
  'PAYMENT_DUE',
];

export const CALENDAR_EVENT_STATUSES = [
  'UPCOMING',
  'DUE_TODAY',
  'OVERDUE',
  'COMPLETED',
  'CANCELLED',
];

export const CALENDAR_VIEWS = ['day', 'week', 'month', 'custom'];

export const MAX_CALENDAR_RANGE_DAYS = 93;

const ACTIVE_CALENDAR_EVENT_STATUSES = new Set([
  'UPCOMING',
  'DUE_TODAY',
  'OVERDUE',
]);

const DELIVERY_FULFILLED_STATUSES = new Set([
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
]);

const POST_PRODUCTION_STATUSES = new Set([
  'READY_FOR_DELIVERY',
  'DISPATCHED',
  'AWAITING_PICKUP',
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
]);

const DELIVERY_DEADLINE_ACTIVE_STATUSES = new Set([
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
  'READY_FOR_DELIVERY',
  'DISPATCHED',
  'AWAITING_PICKUP',
]);

const ACTIVE_PRODUCTION_WORKLOAD_STATUSES = new Set([
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
]);

const EVENT_TYPE_SORT_ORDER = {
  ORDER_DEADLINE: 1,
  CUSTOMER_PICKUP: 2,
  PRODUCTION_END: 3,
  PRODUCTION_START: 4,
  PAYMENT_DUE: 5,
};

const createCalendarError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const toValidDate = (raw) => {
  if (!raw) return null;
  const parsed = raw instanceof Date ? raw : new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const isStrictCalendarDateString = (raw) => {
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

export const shiftCalendarDateString = (calDateStr, offsetDays) => {
  const [y, m, d] = calDateStr.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const yy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
};

const getMondayOfWeek = (calDateStr) => {
  const [y, m, d] = calDateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun..6=Sat
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  return shiftCalendarDateString(calDateStr, -daysSinceMonday);
};

const getMonthBounds = (calDateStr) => {
  const [y, m] = calDateStr.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const ym = `${y}-${String(m).padStart(2, '0')}`;
  return {
    startDateString: `${ym}-01`,
    endDateString: `${ym}-${String(lastDay).padStart(2, '0')}`,
  };
};

/**
 * Parse a YYYY-MM-DD or ISO timestamp query bound strictly into a YYYY-MM-DD calendar date in timeZone.
 */
const parseCalendarBoundDate = (raw, fieldLabel, timeZone) => {
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    if (!isStrictCalendarDateString(str)) {
      throw createCalendarError(`Invalid ${fieldLabel} calendar date`, 400);
    }
    return str;
  }

  if (/^\d{4}-\d{2}-\d{2}/.test(str) && !isStrictCalendarDateString(str.slice(0, 10))) {
    throw createCalendarError(`Invalid ${fieldLabel} calendar date`, 400);
  }

  const parsed = toValidDate(str);
  if (!parsed) {
    throw createCalendarError(`Invalid ${fieldLabel} format`, 400);
  }
  return toCalendarDateString(parsed, timeZone);
};

/**
 * Generate ordered inclusive list of YYYY-MM-DD strings between startDateString and endDateString.
 */
export const enumerateCalendarDates = (startDateString, endDateString) => {
  const dates = [];
  let cursor = startDateString;
  while (cursor <= endDateString) {
    dates.push(cursor);
    cursor = shiftCalendarDateString(cursor, 1);
  }
  return dates;
};

const parseMultiValueParam = (raw, allowedValues, label) => {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return null;
  }
  const items = String(raw)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  if (items.length === 0) return null;

  for (const val of items) {
    if (!allowedValues.includes(val)) {
      throw createCalendarError(
        `Invalid ${label} "${val}". Supported values: ${allowedValues.join(', ')}`,
        400
      );
    }
  }
  return new Set(items);
};

/**
 * Parse and validate calendar view, date range (Monday-start weeks), and filters.
 */
export const parseCalendarQuery = (
  query = {},
  { now = new Date(), timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const hasStart =
    query.startDate !== undefined && String(query.startDate).trim() !== '';
  const hasEnd =
    query.endDate !== undefined && String(query.endDate).trim() !== '';
  const hasAnchorDate =
    query.date !== undefined && String(query.date).trim() !== '';

  let view = hasStart || hasEnd ? 'custom' : 'week';
  if (query.view !== undefined && String(query.view).trim() !== '') {
    const normalized = String(query.view).trim().toLowerCase();
    if (!CALENDAR_VIEWS.includes(normalized)) {
      throw createCalendarError(
        `Invalid view "${query.view}". Supported values: ${CALENDAR_VIEWS.join(', ')}`,
        400
      );
    }
    view = normalized;
  }

  let startDateString;
  let endDateString;

  if (view === 'custom') {
    if (!hasStart || !hasEnd) {
      throw createCalendarError(
        'startDate and endDate are required for custom view',
        400
      );
    }
    startDateString = parseCalendarBoundDate(query.startDate, 'startDate', timeZone);
    endDateString = parseCalendarBoundDate(query.endDate, 'endDate', timeZone);
  } else {
    const anchorStr = hasStart
      ? parseCalendarBoundDate(query.startDate, 'startDate', timeZone)
      : hasAnchorDate
        ? parseCalendarBoundDate(query.date, 'date', timeZone)
        : toCalendarDateString(now, timeZone);

    if (view === 'day') {
      startDateString = anchorStr;
      endDateString = anchorStr;
    } else if (view === 'week') {
      startDateString = getMondayOfWeek(anchorStr);
      endDateString = shiftCalendarDateString(startDateString, 6);
    } else {
      const bounds = getMonthBounds(anchorStr);
      startDateString = bounds.startDateString;
      endDateString = bounds.endDateString;
    }
  }

  if (startDateString > endDateString) {
    throw createCalendarError('startDate cannot be after endDate', 400);
  }

  const startUtcMs = toCalendarDateUtcMs(
    new Date(`${startDateString}T00:00:00Z`),
    'UTC'
  );
  const endUtcMs = toCalendarDateUtcMs(
    new Date(`${endDateString}T00:00:00Z`),
    'UTC'
  );
  const rangeDays = Math.round((endUtcMs - startUtcMs) / 86_400_000) + 1;

  if (rangeDays > MAX_CALENDAR_RANGE_DAYS) {
    throw createCalendarError(
      `Date range cannot exceed ${MAX_CALENDAR_RANGE_DAYS} days`,
      400
    );
  }

  const eventTypes = parseMultiValueParam(
    query.eventType,
    CALENDAR_EVENT_TYPES,
    'eventType'
  );
  const eventStatuses = parseMultiValueParam(
    query.eventStatus,
    CALENDAR_EVENT_STATUSES,
    'eventStatus'
  );
  const orderStatuses = parseMultiValueParam(
    query.orderStatus,
    ORDER_STATUSES,
    'orderStatus'
  );

  // Padded UTC query window (+/- 1 day) safely accommodates any IANA timezone offset during Mongo filtering
  const queryStartDate = new Date(startUtcMs - 86_400_000);
  const queryEndDate = new Date(endUtcMs + 2 * 86_400_000 - 1);

  return {
    view,
    startDate: startDateString,
    endDate: endDateString,
    rangeDays,
    timezone: timeZone,
    weekStartsOn: 'MONDAY',
    queryStartDate,
    queryEndDate,
    eventTypes,
    eventStatuses,
    orderStatuses,
    productTemplateId:
      query.productTemplateId !== undefined &&
      String(query.productTemplateId).trim() !== ''
        ? String(query.productTemplateId).trim()
        : null,
  };
};

/**
 * Normalize productionSchedule object for responses and legacy compatibility.
 */
export const normalizeProductionSchedule = (schedule) => ({
  plannedStartDate: schedule?.plannedStartDate
    ? new Date(schedule.plannedStartDate).toISOString()
    : null,
  plannedEndDate: schedule?.plannedEndDate
    ? new Date(schedule.plannedEndDate).toISOString()
    : null,
  schedulingNotes: schedule?.schedulingNotes ?? '',
  updatedBy: schedule?.updatedBy ? String(schedule.updatedBy) : null,
  updatedAt: schedule?.updatedAt
    ? new Date(schedule.updatedAt).toISOString()
    : null,
});

/**
 * Detect schedule conflicts (e.g., plannedEndDate exceeding expectedDeliveryDate)
 * without automatically mutating artisan schedule dates.
 */
export const evaluateScheduleConflict = (
  order,
  { timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const sched = order?.productionSchedule || {};
  const plannedStart = toValidDate(sched.plannedStartDate);
  const plannedEnd = toValidDate(sched.plannedEndDate);
  const expectedDelivery = toValidDate(order?.expectedDeliveryDate);

  const isScheduled = Boolean(plannedStart || plannedEnd);
  const isScheduleComplete = Boolean(plannedStart && plannedEnd);
  const conflicts = [];

  if (plannedStart && plannedEnd) {
    const startCal = toCalendarDateString(plannedStart, timeZone);
    const endCal = toCalendarDateString(plannedEnd, timeZone);
    if (endCal < startCal) {
      conflicts.push({
        code: 'END_BEFORE_START',
        message: 'Planned production end date precedes planned start date',
        plannedStartDate: plannedStart.toISOString(),
        plannedEndDate: plannedEnd.toISOString(),
      });
    }
  }

  if (
    plannedEnd &&
    expectedDelivery &&
    order?.status !== 'CANCELLED' &&
    !DELIVERY_FULFILLED_STATUSES.has(order?.status)
  ) {
    const endCal = toCalendarDateString(plannedEnd, timeZone);
    const deliveryCal = toCalendarDateString(expectedDelivery, timeZone);
    if (endCal > deliveryCal) {
      const daysAfterDeadline = getCalendarDaysDiff(
        plannedEnd,
        expectedDelivery,
        timeZone
      );
      conflicts.push({
        code: 'END_AFTER_EXPECTED_DELIVERY',
        message: `Planned production end date (${endCal}) exceeds expected delivery date (${deliveryCal}) by ${daysAfterDeadline} ${daysAfterDeadline === 1 ? 'day' : 'days'}`,
        plannedEndDate: plannedEnd.toISOString(),
        expectedDeliveryDate: expectedDelivery.toISOString(),
        daysAfterDeadline,
      });
    }
  }

  return {
    isScheduled,
    isScheduleComplete,
    hasConflict: conflicts.length > 0,
    conflicts,
  };
};

const classifyDateEventStatus = (targetDate, now, timeZone) => {
  const diffDays = getCalendarDaysDiff(targetDate, now, timeZone);
  if (diffDays < 0) return 'OVERDUE';
  if (diffDays === 0) return 'DUE_TODAY';
  return 'UPCOMING';
};

/**
 * Derive all calendar events dynamically from a single Order document without persisting duplicates.
 */
export const buildOrderCalendarEvents = (
  order,
  {
    productionSummary,
    now = new Date(),
    timeZone = DEFAULT_DEADLINE_TIMEZONE,
  } = {}
) => {
  const orderId = String(order._id || order.id);
  const orderNumber = order.orderNumber;
  const customerName = order.customerSnapshot?.name || 'Customer';
  const productTemplateName =
    order.templateSnapshot?.templateName || 'Unknown Template';
  const productTemplateId = order.productTemplateId
    ? String(order.productTemplateId)
    : null;
  const status = order.status || 'NEW';
  const isCancelled = status === 'CANCELLED';

  const finance = calculateOrderFinanceSummary(order, { now, timeZone });
  const pendingPayment = finance.paymentSummary.pendingBalance;
  const pendingPaymentPaise = finance.paymentSummary.pendingBalancePaise;
  const productionProgress =
    productionSummary && productionSummary.totalOrderedQuantity > 0
      ? productionSummary.productionProgressPercentage
      : null;
  const conflict = evaluateScheduleConflict(order, { timeZone });

  const makeEvent = ({
    eventType,
    eventTitle,
    scheduledDate,
    eventStatus,
  }) => {
    const calendarDate = toCalendarDateString(scheduledDate, timeZone);
    return {
      eventId: `${eventType}:${orderId}:${calendarDate}`,
      orderId,
      orderNumber,
      customerName,
      productTemplateId,
      productTemplateName,
      eventType,
      eventTitle,
      scheduledDate: scheduledDate.toISOString(),
      calendarDate,
      currentOrderStatus: status,
      eventStatus,
      productionProgress,
      pendingPayment: pendingPayment !== undefined ? pendingPayment : null,
      pendingPaymentPaise:
        pendingPaymentPaise !== undefined ? pendingPaymentPaise : null,
      hasScheduleConflict: conflict.hasConflict,
    };
  };

  const events = [];

  // 1. ORDER_DEADLINE
  const expectedDeliveryDate = toValidDate(order.expectedDeliveryDate);
  if (expectedDeliveryDate) {
    let eventStatus;
    if (isCancelled) {
      eventStatus = 'CANCELLED';
    } else if (DELIVERY_FULFILLED_STATUSES.has(status)) {
      eventStatus = 'COMPLETED';
    } else {
      eventStatus = classifyDateEventStatus(expectedDeliveryDate, now, timeZone);
    }
    events.push(
      makeEvent({
        eventType: 'ORDER_DEADLINE',
        eventTitle: `Delivery Deadline: ${orderNumber} (${customerName})`,
        scheduledDate: expectedDeliveryDate,
        eventStatus,
      })
    );
  }

  // 2. PRODUCTION_START & PRODUCTION_END
  const prodCompleted =
    productionSummary?.productionStatus === 'COMPLETED' ||
    POST_PRODUCTION_STATUSES.has(status);
  const prodStarted =
    prodCompleted || productionSummary?.productionStatus === 'IN_PROGRESS';

  const plannedStartDate = toValidDate(order.productionSchedule?.plannedStartDate);
  if (plannedStartDate) {
    let eventStatus;
    if (isCancelled) {
      eventStatus = 'CANCELLED';
    } else if (prodStarted) {
      eventStatus = 'COMPLETED';
    } else {
      eventStatus = classifyDateEventStatus(plannedStartDate, now, timeZone);
    }
    events.push(
      makeEvent({
        eventType: 'PRODUCTION_START',
        eventTitle: `Production Start: ${orderNumber} (${productTemplateName})`,
        scheduledDate: plannedStartDate,
        eventStatus,
      })
    );
  }

  const plannedEndDate = toValidDate(order.productionSchedule?.plannedEndDate);
  if (plannedEndDate) {
    let eventStatus;
    if (isCancelled) {
      eventStatus = 'CANCELLED';
    } else if (prodCompleted) {
      eventStatus = 'COMPLETED';
    } else {
      eventStatus = classifyDateEventStatus(plannedEndDate, now, timeZone);
    }
    events.push(
      makeEvent({
        eventType: 'PRODUCTION_END',
        eventTitle: `Production End: ${orderNumber} (${productTemplateName})`,
        scheduledDate: plannedEndDate,
        eventStatus,
      })
    );
  }

  // 3. CUSTOMER_PICKUP (reflects current fulfilment method & status)
  const scheduledPickupDate = toValidDate(order.fulfilment?.scheduledPickupDate);
  if (order.fulfilment?.method === 'CUSTOMER_PICKUP' && scheduledPickupDate) {
    let eventStatus;
    if (isCancelled) {
      eventStatus = 'CANCELLED';
    } else if (DELIVERY_FULFILLED_STATUSES.has(status) || order.fulfilment?.pickedUpAt) {
      eventStatus = 'COMPLETED';
    } else {
      eventStatus = classifyDateEventStatus(scheduledPickupDate, now, timeZone);
    }
    events.push(
      makeEvent({
        eventType: 'CUSTOMER_PICKUP',
        eventTitle: `Customer Pickup: ${orderNumber} (${customerName})`,
        scheduledDate: scheduledPickupDate,
        eventStatus,
      })
    );
  }

  // 4. PAYMENT_DUE (active for COMPLETED orders with pending balances; completed when settled)
  const paymentDueDate = toValidDate(order.pricing?.paymentDueDate);
  if (paymentDueDate) {
    const payStatus = finance.paymentSummary.paymentStatus;
    const isSettled = payStatus === 'PAID' || payStatus === 'OVERPAID';
    let eventStatus;
    if (isCancelled) {
      eventStatus = 'CANCELLED';
    } else if (isSettled) {
      eventStatus = 'COMPLETED';
    } else {
      eventStatus = classifyDateEventStatus(paymentDueDate, now, timeZone);
    }
    events.push(
      makeEvent({
        eventType: 'PAYMENT_DUE',
        eventTitle: `Payment Due: ${orderNumber} (${customerName})`,
        scheduledDate: paymentDueDate,
        eventStatus,
      })
    );
  }

  return events;
};

/**
 * Determine if an event matches the calendar view filters and default active visibility rules.
 */
export const doesCalendarEventMatch = (event, range) => {
  if (event.calendarDate < range.startDate || event.calendarDate > range.endDate) {
    return false;
  }

  if (range.eventTypes && !range.eventTypes.has(event.eventType)) {
    return false;
  }

  if (range.orderStatuses && !range.orderStatuses.has(event.currentOrderStatus)) {
    return false;
  }

  if (range.productTemplateId && event.productTemplateId !== range.productTemplateId) {
    return false;
  }

  if (range.eventStatuses) {
    return range.eventStatuses.has(event.eventStatus);
  }

  // Default active calendar view excludes cancelled events and completed milestones unless explicitly requested.
  return ACTIVE_CALENDAR_EVENT_STATUSES.has(event.eventStatus);
};

/**
 * Build consistent date-grouped events response plus overlapping production schedules.
 */
export const assembleCalendarEventsResponse = (
  orders,
  range,
  {
    getProductionSummary,
    now = new Date(),
  } = {}
) => {
  const timeZone = range.timezone;
  const dateBuckets = new Map();
  const overlappingProductionSchedules = [];
  let totalEvents = 0;

  for (const order of orders) {
    const productionSummary = getProductionSummary(order);
    const events = buildOrderCalendarEvents(order, {
      productionSummary,
      now,
      timeZone,
    });

    for (const ev of events) {
      if (!doesCalendarEventMatch(ev, range)) continue;

      if (!dateBuckets.has(ev.calendarDate)) {
        dateBuckets.set(ev.calendarDate, []);
      }
      dateBuckets.get(ev.calendarDate).push(ev);
      totalEvents += 1;
    }

    // Check production schedule overlap across [range.startDate, range.endDate]
    const plannedStart = toValidDate(order.productionSchedule?.plannedStartDate);
    const plannedEnd = toValidDate(order.productionSchedule?.plannedEndDate);
    if (plannedStart && plannedEnd) {
      if (range.productTemplateId && String(order.productTemplateId) !== range.productTemplateId) {
        continue;
      }
      if (range.orderStatuses && !range.orderStatuses.has(order.status)) {
        continue;
      }

      const startCal = toCalendarDateString(plannedStart, timeZone);
      const endCal = toCalendarDateString(plannedEnd, timeZone);
      const overlaps = startCal <= range.endDate && endCal >= range.startDate;
      const isCancelled = order.status === 'CANCELLED';
      const isCompletedProd =
        productionSummary.productionStatus === 'COMPLETED' ||
        POST_PRODUCTION_STATUSES.has(order.status);

      const effectiveSchedStatus = isCancelled
        ? 'CANCELLED'
        : isCompletedProd
          ? 'COMPLETED'
          : endCal < toCalendarDateString(now, timeZone)
            ? 'OVERDUE'
            : 'UPCOMING';

      const includeSchedule = range.eventStatuses
        ? range.eventStatuses.has(effectiveSchedStatus)
        : !isCancelled && !isCompletedProd;

      if (overlaps && includeSchedule) {
        const conflict = evaluateScheduleConflict(order, { timeZone });
        overlappingProductionSchedules.push({
          orderId: String(order._id || order.id),
          orderNumber: order.orderNumber,
          customerName: order.customerSnapshot?.name || 'Customer',
          productTemplateId: order.productTemplateId
            ? String(order.productTemplateId)
            : null,
          productTemplateName:
            order.templateSnapshot?.templateName || 'Unknown Template',
          currentOrderStatus: order.status,
          plannedStartDate: plannedStart.toISOString(),
          plannedEndDate: plannedEnd.toISOString(),
          plannedStartCalendarDate: startCal,
          plannedEndCalendarDate: endCal,
          remainingQuantity: productionSummary.remainingQuantity,
          productionProgress:
            productionSummary.totalOrderedQuantity > 0
              ? productionSummary.productionProgressPercentage
              : null,
          hasScheduleConflict: conflict.hasConflict,
          conflicts: conflict.conflicts,
        });
      }
    }
  }

  const days = Array.from(dateBuckets.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, events]) => {
      events.sort((a, b) => {
        const orderA = EVENT_TYPE_SORT_ORDER[a.eventType] || 99;
        const orderB = EVENT_TYPE_SORT_ORDER[b.eventType] || 99;
        if (orderA !== orderB) return orderA - orderB;
        if (a.scheduledDate !== b.scheduledDate) {
          return a.scheduledDate.localeCompare(b.scheduledDate);
        }
        return a.orderNumber.localeCompare(b.orderNumber);
      });

      return {
        date,
        eventCount: events.length,
        events,
      };
    });

  overlappingProductionSchedules.sort((a, b) => {
    if (a.plannedStartDate !== b.plannedStartDate) {
      return a.plannedStartDate.localeCompare(b.plannedStartDate);
    }
    return a.orderNumber.localeCompare(b.orderNumber);
  });

  return {
    view: range.view,
    startDate: range.startDate,
    endDate: range.endDate,
    timezone: timeZone,
    weekStartsOn: range.weekStartsOn,
    totalEvents,
    days,
    overlappingProductionSchedules,
  };
};

/**
 * Compute daily workload summaries without artificially dividing quantities across days
 * or assuming daily artisan production capacities.
 */
export const assembleWorkloadResponse = (
  orders,
  range,
  { getProductionSummary, now = new Date() } = {}
) => {
  const timeZone = range.timezone;
  const dateList = enumerateCalendarDates(range.startDate, range.endDate);

  const dayMap = new Map();
  for (const date of dateList) {
    dayMap.set(date, {
      date,
      scheduledProductionOrdersCount: 0,
      hasMultipleScheduledOrders: false,
      deliveriesDueCount: 0,
      scheduledPickupsCount: 0,
      paymentsDueCount: 0,
      scheduledOrdersRemainingQuantity: 0,
      conflictingOrdersCount: 0,
      scheduledOrderIds: [],
    });
  }

  const conflictOrdersMap = new Map();

  for (const order of orders) {
    const orderId = String(order._id || order.id);
    const status = order.status || 'NEW';
    if (status === 'CANCELLED') continue;

    const productionSummary = getProductionSummary(order);
    const finance = calculateOrderFinanceSummary(order, { now, timeZone });
    const conflict = evaluateScheduleConflict(order, { timeZone });

    if (conflict.hasConflict && !conflictOrdersMap.has(orderId)) {
      conflictOrdersMap.set(orderId, {
        orderId,
        orderNumber: order.orderNumber,
        customerName: order.customerSnapshot?.name || 'Customer',
        productTemplateName:
          order.templateSnapshot?.templateName || 'Unknown Template',
        currentStatus: status,
        expectedDeliveryDate: order.expectedDeliveryDate
          ? new Date(order.expectedDeliveryDate).toISOString()
          : null,
        plannedStartDate: order.productionSchedule?.plannedStartDate
          ? new Date(order.productionSchedule.plannedStartDate).toISOString()
          : null,
        plannedEndDate: order.productionSchedule?.plannedEndDate
          ? new Date(order.productionSchedule.plannedEndDate).toISOString()
          : null,
        conflicts: conflict.conflicts,
      });
    }

    // Delivery deadlines due per day
    const expectedDelivery = toValidDate(order.expectedDeliveryDate);
    if (expectedDelivery && DELIVERY_DEADLINE_ACTIVE_STATUSES.has(status)) {
      const delCal = toCalendarDateString(expectedDelivery, timeZone);
      const bucket = dayMap.get(delCal);
      if (bucket) bucket.deliveriesDueCount += 1;
    }

    // Scheduled customer pickups per day
    const pickupDate = toValidDate(order.fulfilment?.scheduledPickupDate);
    if (
      pickupDate &&
      order.fulfilment?.method === 'CUSTOMER_PICKUP' &&
      !DELIVERY_FULFILLED_STATUSES.has(status) &&
      !order.fulfilment?.pickedUpAt
    ) {
      const pickCal = toCalendarDateString(pickupDate, timeZone);
      const bucket = dayMap.get(pickCal);
      if (bucket) bucket.scheduledPickupsCount += 1;
    }

    // Payment due dates per day (active even for COMPLETED orders with pending balances)
    const payDue = toValidDate(order.pricing?.paymentDueDate);
    if (
      payDue &&
      finance.paymentSummary.pricingStatus === 'PRICED' &&
      finance.paymentSummary.pendingBalancePaise > 0
    ) {
      const payCal = toCalendarDateString(payDue, timeZone);
      const bucket = dayMap.get(payCal);
      if (bucket) bucket.paymentsDueCount += 1;
    }

    // Scheduled production orders overlapping days in the selected range
    const plannedStart = toValidDate(order.productionSchedule?.plannedStartDate);
    const plannedEnd = toValidDate(order.productionSchedule?.plannedEndDate);
    if (
      plannedStart &&
      plannedEnd &&
      ACTIVE_PRODUCTION_WORKLOAD_STATUSES.has(status) &&
      productionSummary.productionStatus !== 'COMPLETED'
    ) {
      const startCal = toCalendarDateString(plannedStart, timeZone);
      const endCal = toCalendarDateString(plannedEnd, timeZone);
      if (startCal <= range.endDate && endCal >= range.startDate) {
        const effectiveStart = startCal < range.startDate ? range.startDate : startCal;
        const effectiveEnd = endCal > range.endDate ? range.endDate : endCal;
        for (const d of enumerateCalendarDates(effectiveStart, effectiveEnd)) {
          const bucket = dayMap.get(d);
          if (!bucket) continue;
          bucket.scheduledProductionOrdersCount += 1;
          bucket.hasMultipleScheduledOrders =
            bucket.scheduledProductionOrdersCount > 1;
          bucket.scheduledOrdersRemainingQuantity +=
            productionSummary.remainingQuantity;
          if (conflict.hasConflict) {
            bucket.conflictingOrdersCount += 1;
          }
          bucket.scheduledOrderIds.push(orderId);
        }
      }
    }
  }

  const days = Array.from(dayMap.values());
  const multiOrderDays = days.filter((d) => d.hasMultipleScheduledOrders).map((d) => d.date);
  const daysWithConflicts = days.filter((d) => d.conflictingOrdersCount > 0).map((d) => d.date);
  const ordersWithConflicts = Array.from(conflictOrdersMap.values());

  return {
    view: range.view,
    startDate: range.startDate,
    endDate: range.endDate,
    timezone: timeZone,
    weekStartsOn: range.weekStartsOn,
    quantitySemanticNote:
      'scheduledOrdersRemainingQuantity represents total remaining units across active scheduled orders overlapping each day, not auto-distributed daily production targets.',
    summary: {
      totalDays: days.length,
      multiOrderDaysCount: multiOrderDays.length,
      multiOrderDays,
      daysWithConflictsCount: daysWithConflicts.length,
      daysWithConflicts,
      ordersWithConflictsCount: ordersWithConflicts.length,
    },
    ordersWithConflicts,
    days,
  };
};
