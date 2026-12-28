import Order from '../models/Order.js';
import {
  DEFAULT_DEADLINE_TIMEZONE,
  calculateDeadlineSummary,
  toCalendarDateString,
} from '../utils/deadline.js';
import {
  assembleCalendarEventsResponse,
  assembleWorkloadResponse,
  evaluateScheduleConflict,
  isStrictCalendarDateString,
  normalizeProductionSchedule,
  parseCalendarQuery,
} from '../utils/calendar.js';
import {
  calculateOrderProductionSummary,
  createError,
  findOwnedOrderOrFail,
  formatOrderResponse,
  normalizeOptionalString,
  saveOrderAtomically,
  validateObjectId,
} from './orderService.js';

const SCHEDULING_BLOCKED_STATUSES = new Set([
  'READY_FOR_DELIVERY',
  'DISPATCHED',
  'AWAITING_PICKUP',
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
]);

const parseScheduleDateInput = (raw, fieldLabel, timeZone) => {
  if (raw === undefined) return undefined;
  if (raw === null || (typeof raw === 'string' && raw.trim() === '')) {
    return null;
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      if (!isStrictCalendarDateString(trimmed)) {
        throw createError(`${fieldLabel} must be a valid calendar date`, 400);
      }
      // Represent YYYY-MM-DD cleanly at noon UTC so calendar date stays deterministic across IANA timezones,
      // or align to IST midday (+05:30) — noon UTC is identical calendar date in UTC and Asia/Kolkata!
      return new Date(`${trimmed}T12:00:00.000Z`);
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed) && !isStrictCalendarDateString(trimmed.slice(0, 10))) {
      throw createError(`${fieldLabel} must be a valid date`, 400);
    }
  }

  const parsed = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw createError(`${fieldLabel} must be a valid date`, 400);
  }

  // Verify calendar string computation succeeds in target timezone
  toCalendarDateString(parsed, timeZone);
  return parsed;
};

const formatScheduleHistoryRecord = (evt) => ({
  id: evt.id ? String(evt.id) : evt._id?.toString(),
  eventType: evt.eventType,
  previousValues: evt.previousValues || {},
  updatedValues: evt.updatedValues || {},
  reason: evt.reason || '',
  updatedBy: evt.updatedBy ? String(evt.updatedBy) : null,
  updatedAt: evt.updatedAt ? new Date(evt.updatedAt).toISOString() : null,
});

/**
 * Retrieve dynamically derived calendar events for an OWNER within a bounded date range.
 */
export const getCalendarEvents = async (
  ownerId,
  query = {},
  {
    now = new Date(),
    timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE,
  } = {}
) => {
  const range = parseCalendarQuery(query, { now, timeZone });
  if (range.productTemplateId) {
    validateObjectId(range.productTemplateId, 'product template ID');
  }

  const mongoQuery = {
    ownerId,
    ...(range.productTemplateId
      ? { productTemplateId: range.productTemplateId }
      : {}),
    ...(range.orderStatuses
      ? { status: { $in: Array.from(range.orderStatuses) } }
      : {}),
    $or: [
      {
        expectedDeliveryDate: {
          $gte: range.queryStartDate,
          $lte: range.queryEndDate,
        },
      },
      {
        'pricing.paymentDueDate': {
          $gte: range.queryStartDate,
          $lte: range.queryEndDate,
        },
      },
      {
        'fulfilment.scheduledPickupDate': {
          $gte: range.queryStartDate,
          $lte: range.queryEndDate,
        },
      },
      {
        'productionSchedule.plannedStartDate': { $lte: range.queryEndDate },
        'productionSchedule.plannedEndDate': { $gte: range.queryStartDate },
      },
      {
        'productionSchedule.plannedStartDate': {
          $gte: range.queryStartDate,
          $lte: range.queryEndDate,
        },
      },
      {
        'productionSchedule.plannedEndDate': {
          $gte: range.queryStartDate,
          $lte: range.queryEndDate,
        },
      },
    ],
  };

  const orders = await Order.find(mongoQuery).lean();
  return assembleCalendarEventsResponse(orders, range, {
    getProductionSummary: calculateOrderProductionSummary,
    now,
  });
};

/**
 * Retrieve daily workload planning metrics across the selected bounded date range.
 */
export const getCalendarWorkload = async (
  ownerId,
  query = {},
  {
    now = new Date(),
    timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE,
  } = {}
) => {
  const range = parseCalendarQuery(query, { now, timeZone });

  const mongoQuery = {
    ownerId,
    status: { $ne: 'CANCELLED' },
    $or: [
      {
        expectedDeliveryDate: {
          $gte: range.queryStartDate,
          $lte: range.queryEndDate,
        },
      },
      {
        'pricing.paymentDueDate': {
          $gte: range.queryStartDate,
          $lte: range.queryEndDate,
        },
      },
      {
        'fulfilment.scheduledPickupDate': {
          $gte: range.queryStartDate,
          $lte: range.queryEndDate,
        },
      },
      {
        'productionSchedule.plannedStartDate': { $lte: range.queryEndDate },
        'productionSchedule.plannedEndDate': { $gte: range.queryStartDate },
      },
    ],
  };

  const orders = await Order.find(mongoQuery).lean();
  return assembleWorkloadResponse(orders, range, {
    getProductionSummary: calculateOrderProductionSummary,
    now,
  });
};

/**
 * Retrieve active orders requiring production that lack a complete production schedule.
 */
export const getUnscheduledOrders = async (
  ownerId,
  {
    now = new Date(),
    timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE,
  } = {}
) => {
  const orders = await Order.find({
    ownerId,
    status: { $in: ['NEW', 'CONFIRMED', 'IN_PROGRESS'] },
    $or: [
      { 'productionSchedule.plannedStartDate': null },
      { 'productionSchedule.plannedEndDate': null },
      { productionSchedule: { $exists: false } },
    ],
  })
    .sort({ expectedDeliveryDate: 1, createdAt: 1 })
    .lean();

  const items = [];
  for (const order of orders) {
    const productionSummary = calculateOrderProductionSummary(order);
    if (productionSummary.productionStatus === 'COMPLETED') {
      continue;
    }

    const deadlineSummary = calculateDeadlineSummary(order, { now, timeZone });
    items.push({
      orderId: String(order._id),
      orderNumber: order.orderNumber,
      customerName: order.customerSnapshot?.name || 'Customer',
      productTemplateId: order.productTemplateId
        ? String(order.productTemplateId)
        : null,
      productTemplateName:
        order.templateSnapshot?.templateName || 'Unknown Template',
      status: order.status,
      expectedDeliveryDate: deadlineSummary.expectedDeliveryDate,
      daysUntilDeadline: deadlineSummary.daysUntilDeadline,
      deadlineStatus: deadlineSummary.deadlineStatus,
      productionSummary,
      productionSchedule: normalizeProductionSchedule(order.productionSchedule),
      scheduleConflict: evaluateScheduleConflict(order, { timeZone }),
    });
  }

  items.sort((a, b) => {
    if (a.expectedDeliveryDate && b.expectedDeliveryDate) {
      return a.expectedDeliveryDate.localeCompare(b.expectedDeliveryDate);
    }
    if (a.expectedDeliveryDate) return -1;
    if (b.expectedDeliveryDate) return 1;
    return a.orderNumber.localeCompare(b.orderNumber);
  });

  return {
    totalUnscheduled: items.length,
    orders: items,
  };
};

/**
 * Retrieve an order's production schedule, conflicts, and schedule audit history.
 */
export const getOrderScheduleById = async (
  ownerId,
  orderId,
  {
    timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE,
  } = {}
) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);

  return {
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    status: order.status,
    approvalStatus: order.approvalStatus,
    expectedDeliveryDate: order.expectedDeliveryDate
      ? new Date(order.expectedDeliveryDate).toISOString()
      : null,
    productionSchedule: normalizeProductionSchedule(order.productionSchedule),
    scheduleConflict: evaluateScheduleConflict(order, { timeZone }),
    productionScheduleHistory: (order.productionScheduleHistory || []).map(
      formatScheduleHistoryRecord
    ),
  };
};

/**
 * Create, update, or explicitly clear planned production schedule on an eligible order
 * without altering order status, customer approval, or actual production timestamps.
 */
export const updateOrderScheduleById = async (
  ownerId,
  orderId,
  payload,
  {
    timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE,
  } = {}
) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid schedule payload', 400);
  }

  if (
    payload.productionStartedAt !== undefined ||
    payload.productionCompletedAt !== undefined ||
    payload.status !== undefined ||
    payload.approvalStatus !== undefined
  ) {
    throw createError(
      'Production schedule endpoint cannot modify actual production timestamps, order status, or approval status',
      400
    );
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);

  if (SCHEDULING_BLOCKED_STATUSES.has(order.status)) {
    throw createError(
      `Cannot modify production schedule when order status is ${order.status}`,
      409
    );
  }

  if (
    payload.expectedRevisionNumber !== undefined &&
    Number(payload.expectedRevisionNumber) !== order.revisionNumber
  ) {
    throw createError(
      `Order revision mismatch. Expected ${payload.expectedRevisionNumber}, current is ${order.revisionNumber}`,
      409
    );
  }

  const currentSchedule = normalizeProductionSchedule(order.productionSchedule);
  const hadSchedule = Boolean(
    currentSchedule.plannedStartDate || currentSchedule.plannedEndDate
  );

  const reason = normalizeOptionalString(payload.reason);
  const isClearing =
    payload.clearSchedule === true ||
    (payload.plannedStartDate === null && payload.plannedEndDate === null);

  let nextStartDate;
  let nextEndDate;
  let nextNotes;

  if (isClearing) {
    if (hadSchedule && !reason) {
      throw createError(
        'A reason is required when clearing an existing production schedule',
        400
      );
    }
    nextStartDate = null;
    nextEndDate = null;
    nextNotes =
      payload.schedulingNotes !== undefined
        ? normalizeOptionalString(payload.schedulingNotes)
        : '';
  } else {
    const parsedStart = parseScheduleDateInput(
      payload.plannedStartDate,
      'plannedStartDate',
      timeZone
    );
    const parsedEnd = parseScheduleDateInput(
      payload.plannedEndDate,
      'plannedEndDate',
      timeZone
    );

    nextStartDate =
      parsedStart !== undefined
        ? parsedStart
        : order.productionSchedule?.plannedStartDate
          ? new Date(order.productionSchedule.plannedStartDate)
          : null;
    nextEndDate =
      parsedEnd !== undefined
        ? parsedEnd
        : order.productionSchedule?.plannedEndDate
          ? new Date(order.productionSchedule.plannedEndDate)
          : null;

    if ((nextStartDate && !nextEndDate) || (!nextStartDate && nextEndDate)) {
      throw createError(
        'Both plannedStartDate and plannedEndDate are required when setting a production schedule',
        400
      );
    }

    if (
      !nextStartDate &&
      !nextEndDate &&
      payload.schedulingNotes === undefined
    ) {
      throw createError(
        'plannedStartDate and plannedEndDate (or clearSchedule: true) are required',
        400
      );
    }

    if (nextStartDate && nextEndDate) {
      const startCal = toCalendarDateString(nextStartDate, timeZone);
      const endCal = toCalendarDateString(nextEndDate, timeZone);
      if (endCal < startCal) {
        throw createError(
          'plannedEndDate cannot precede plannedStartDate',
          400
        );
      }

      if (order.expectedDeliveryDate) {
        const deliveryCal = toCalendarDateString(
          new Date(order.expectedDeliveryDate),
          timeZone
        );
        if (endCal > deliveryCal) {
          throw createError(
            `plannedEndDate (${endCal}) cannot exceed expectedDeliveryDate (${deliveryCal})`,
            400
          );
        }
      }
    }

    nextNotes =
      payload.schedulingNotes !== undefined
        ? normalizeOptionalString(payload.schedulingNotes)
        : currentSchedule.schedulingNotes;
  }

  const prevStartIso = currentSchedule.plannedStartDate;
  const prevEndIso = currentSchedule.plannedEndDate;
  const nextStartIso = nextStartDate ? nextStartDate.toISOString() : null;
  const nextEndIso = nextEndDate ? nextEndDate.toISOString() : null;

  const isNoOp =
    prevStartIso === nextStartIso &&
    prevEndIso === nextEndIso &&
    currentSchedule.schedulingNotes === nextNotes;

  if (isNoOp) {
    return formatOrderResponse(order, { timeZone });
  }

  const now = new Date();
  order.productionSchedule = {
    plannedStartDate: nextStartDate,
    plannedEndDate: nextEndDate,
    schedulingNotes: nextNotes,
    updatedBy: ownerId,
    updatedAt: now,
  };

  if (!order.productionScheduleHistory) {
    order.productionScheduleHistory = [];
  }

  order.productionScheduleHistory.push({
    eventType: isClearing
      ? 'SCHEDULE_CLEARED'
      : hadSchedule
        ? 'SCHEDULE_UPDATED'
        : 'SCHEDULE_CREATED',
    previousValues: {
      plannedStartDate: prevStartIso,
      plannedEndDate: prevEndIso,
      schedulingNotes: currentSchedule.schedulingNotes,
    },
    updatedValues: {
      plannedStartDate: nextStartIso,
      plannedEndDate: nextEndIso,
      schedulingNotes: nextNotes,
    },
    reason,
    updatedBy: ownerId,
    updatedAt: now,
  });

  await saveOrderAtomically(order);
  return formatOrderResponse(order, { timeZone });
};
