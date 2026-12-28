import mongoose from 'mongoose';
import Notification, {
  NOTIFICATION_PRIORITIES,
  NOTIFICATION_TYPES,
} from '../models/Notification.js';
import Order from '../models/Order.js';
import {
  DEFAULT_DEADLINE_TIMEZONE,
  getCalendarDaysDiff,
  getTimePartsInTimezone,
  toCalendarDateString,
} from '../utils/deadline.js';
import { calculateOrderFinanceSummary } from '../utils/finance.js';
import { paiseToRupees } from '../utils/money.js';

const ORDER_DEADLINE_ELIGIBLE_STATUSES = new Set([
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
  'READY_FOR_DELIVERY',
  'DISPATCHED',
  'AWAITING_PICKUP',
]);

const ORDER_TRACK_TYPES = ['ORDER_DEADLINE', 'ORDER_OVERDUE'];
const PAYMENT_TRACK_TYPES = ['PAYMENT_DEADLINE', 'PAYMENT_OVERDUE'];
const PICKUP_TRACK_TYPES = ['CUSTOMER_PICKUP'];

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const validateObjectId = (id, label = 'ID') => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError(`Invalid ${label}`, 400);
  }
};

const formatInr = (paise) => {
  const rupees = paiseToRupees(paise) ?? 0;
  return `INR ${rupees.toFixed(2)}`;
};

const computeOrderProductionPercentage = (order) => {
  const items = order?.items || [];
  let totalOrdered = 0;
  let totalCompleted = 0;
  for (const item of items) {
    totalOrdered += Number(item.quantity) || 0;
    totalCompleted += Number(item.completedQuantity ?? 0);
  }
  if (totalOrdered <= 0) return 0;
  return Math.round((totalCompleted / totalOrdered) * 100);
};

/**
 * Map a calendar-day offset to a reminder stage & priority within the 7/3/1/0/overdue windows.
 */
const resolveWindowStage = (diffDays) => {
  if (diffDays < 0) {
    return { isOverdue: true, stage: 'OVERDUE_DAILY', priority: 'URGENT' };
  }
  if (diffDays === 0) {
    return { isOverdue: false, stage: 'DUE_TODAY', priority: 'URGENT' };
  }
  if (diffDays === 1) {
    return { isOverdue: false, stage: 'DAYS_BEFORE_1', priority: 'HIGH' };
  }
  if (diffDays <= 3) {
    return { isOverdue: false, stage: 'DAYS_BEFORE_3', priority: 'MEDIUM' };
  }
  if (diffDays <= 7) {
    return { isOverdue: false, stage: 'DAYS_BEFORE_7', priority: 'LOW' };
  }
  return null;
};

const formatRelativeDeadlineText = (diffDays, dateStr) => {
  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return `is overdue by ${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} (due ${dateStr})`;
  }
  if (diffDays === 0) {
    return `is due today (${dateStr})`;
  }
  if (diffDays === 1) {
    return `is due tomorrow (${dateStr})`;
  }
  return `is due in ${diffDays} days (${dateStr})`;
};

const buildOrderDeadlineSpec = (order, now, timeZone) => {
  if (
    !ORDER_DEADLINE_ELIGIBLE_STATUSES.has(order.status) ||
    !order.expectedDeliveryDate
  ) {
    return null;
  }

  const diffDays = getCalendarDaysDiff(order.expectedDeliveryDate, now, timeZone);
  const windowInfo = resolveWindowStage(diffDays);
  if (!windowInfo) return null;

  const deadlineDate = new Date(order.expectedDeliveryDate);
  const deadlineCalStr = toCalendarDateString(deadlineDate, timeZone);
  const reminderDate = toCalendarDateString(now, timeZone);
  const type = windowInfo.isOverdue ? 'ORDER_OVERDUE' : 'ORDER_DEADLINE';
  const customerName = order.customerSnapshot?.name || 'Customer';
  const prodPct = computeOrderProductionPercentage(order);

  const dedupBase = `${type}:${order._id.toString()}:${deadlineCalStr}:${windowInfo.stage}`;
  const deduplicationKey = windowInfo.isOverdue
    ? `${dedupBase}:${reminderDate}`
    : dedupBase;

  const title = windowInfo.isOverdue
    ? `Order ${order.orderNumber} Overdue`
    : `Order ${order.orderNumber} Deadline Reminder`;
  const message = `Order ${order.orderNumber} for ${customerName} ${formatRelativeDeadlineText(diffDays, deadlineCalStr)}. Status: ${order.status}. Production is ${prodPct}% complete.`;

  return {
    type,
    title,
    message,
    priority: windowInfo.priority,
    deadlineDate,
    reminderDate,
    reminderStage: windowInfo.stage,
    deduplicationKey,
  };
};

const buildPaymentDeadlineSpec = (order, now, timeZone) => {
  if (order.status === 'CANCELLED' || !order.pricing?.paymentDueDate) {
    return null;
  }

  const finance = calculateOrderFinanceSummary(order, { now, timeZone });
  const { pricingStatus, pendingBalancePaise } = finance.paymentSummary;

  if (pricingStatus !== 'PRICED' || !pendingBalancePaise || pendingBalancePaise <= 0) {
    return null;
  }

  const diffDays = getCalendarDaysDiff(order.pricing.paymentDueDate, now, timeZone);
  const windowInfo = resolveWindowStage(diffDays);
  if (!windowInfo) return null;

  const deadlineDate = new Date(order.pricing.paymentDueDate);
  const dueCalStr = toCalendarDateString(deadlineDate, timeZone);
  const reminderDate = toCalendarDateString(now, timeZone);
  const type = windowInfo.isOverdue ? 'PAYMENT_OVERDUE' : 'PAYMENT_DEADLINE';
  const customerName = order.customerSnapshot?.name || 'Customer';
  const formattedPending = formatInr(pendingBalancePaise);

  const dedupBase = `${type}:${order._id.toString()}:${dueCalStr}:${windowInfo.stage}`;
  const deduplicationKey = windowInfo.isOverdue
    ? `${dedupBase}:${reminderDate}`
    : dedupBase;

  const title = windowInfo.isOverdue
    ? `Payment Overdue for Order ${order.orderNumber}`
    : `Payment Due Reminder for Order ${order.orderNumber}`;
  const message = `Pending payment of ${formattedPending} for order ${order.orderNumber} (${customerName}) ${formatRelativeDeadlineText(diffDays, dueCalStr)}.`;

  return {
    type,
    title,
    message,
    priority: windowInfo.priority,
    deadlineDate,
    reminderDate,
    reminderStage: windowInfo.stage,
    deduplicationKey,
  };
};

const buildPickupSpec = (order, now, timeZone) => {
  if (
    order.fulfilment?.method !== 'CUSTOMER_PICKUP' ||
    order.status !== 'AWAITING_PICKUP' ||
    !order.fulfilment?.scheduledPickupDate
  ) {
    return null;
  }

  const diffDays = getCalendarDaysDiff(order.fulfilment.scheduledPickupDate, now, timeZone);
  let stage = null;
  let priority = null;

  if (diffDays < 0) {
    stage = 'OVERDUE_DAILY';
    priority = 'URGENT';
  } else if (diffDays === 0) {
    stage = 'DUE_TODAY';
    priority = 'URGENT';
  } else if (diffDays === 1) {
    stage = 'DAYS_BEFORE_1';
    priority = 'HIGH';
  } else {
    return null;
  }

  const deadlineDate = new Date(order.fulfilment.scheduledPickupDate);
  const pickupCalStr = toCalendarDateString(deadlineDate, timeZone);
  const reminderDate = toCalendarDateString(now, timeZone);
  const customerName = order.customerSnapshot?.name || 'Customer';
  const location = order.fulfilment.pickupLocation || 'Studio';

  const dedupBase = `CUSTOMER_PICKUP:${order._id.toString()}:${pickupCalStr}:${stage}`;
  const deduplicationKey =
    diffDays < 0 ? `${dedupBase}:${reminderDate}` : dedupBase;

  const title =
    diffDays < 0
      ? `Missed Customer Pickup for Order ${order.orderNumber}`
      : `Customer Pickup Reminder for Order ${order.orderNumber}`;
  const whenText =
    diffDays < 0
      ? `was scheduled ${Math.abs(diffDays)} ${Math.abs(diffDays) === 1 ? 'day' : 'days'} ago (${pickupCalStr})`
      : diffDays === 0
        ? `is scheduled for today (${pickupCalStr})`
        : `is scheduled for tomorrow (${pickupCalStr})`;
  const message = `Customer pickup for order ${order.orderNumber} (${customerName}) at ${location} ${whenText}.`;

  return {
    type: 'CUSTOMER_PICKUP',
    title,
    message,
    priority,
    deadlineDate,
    reminderDate,
    reminderStage: stage,
    deduplicationKey,
  };
};

/**
 * Reconcile a single reminder track (resolve outdated active alerts, create or reopen active alert).
 */
const reconcileTrack = async (
  ownerId,
  orderId,
  trackTypes,
  spec,
  now,
  resolutionReason
) => {
  const resolveFilter = {
    ownerId,
    orderId,
    type: { $in: trackTypes },
    isResolved: false,
    ...(spec ? { deduplicationKey: { $ne: spec.deduplicationKey } } : {}),
  };

  const resolveResult = await Notification.updateMany(resolveFilter, {
    $set: {
      isResolved: true,
      resolvedAt: now,
      resolutionReason: spec
        ? 'Superseded by current reminder stage or updated deadline'
        : resolutionReason,
    },
  });

  if (!spec) {
    return { created: 0, resolved: resolveResult.modifiedCount || 0 };
  }

  const existing = await Notification.findOne({
    ownerId,
    deduplicationKey: spec.deduplicationKey,
  });

  if (existing) {
    if (existing.isResolved) {
      existing.isResolved = false;
      existing.resolvedAt = null;
      existing.resolutionReason = '';
      existing.title = spec.title;
      existing.message = spec.message;
      existing.priority = spec.priority;
      await existing.save();
    }
    return { created: 0, resolved: resolveResult.modifiedCount || 0 };
  }

  try {
    await Notification.create({
      ownerId,
      orderId,
      ...spec,
    });
    return { created: 1, resolved: resolveResult.modifiedCount || 0 };
  } catch (err) {
    // Database-level unique index guards against concurrent creation
    if (err.code === 11000) {
      return { created: 0, resolved: resolveResult.modifiedCount || 0 };
    }
    throw err;
  }
};

/**
 * Evaluate and reconcile order deadline, payment deadline, and pickup notifications for one order.
 */
export const reconcileOrderNotifications = async (
  orderDoc,
  { now = new Date(), timeZone = DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  if (!orderDoc || !orderDoc._id || !orderDoc.ownerId) {
    return { created: 0, resolved: 0 };
  }

  const order =
    typeof orderDoc.toObject === 'function'
      ? orderDoc.toObject({ transform: false })
      : orderDoc;
  const ownerId = order.ownerId;
  const orderId = order._id || order.id;

  const orderSpec = buildOrderDeadlineSpec(order, now, timeZone);
  const paymentSpec = buildPaymentDeadlineSpec(order, now, timeZone);
  const pickupSpec = buildPickupSpec(order, now, timeZone);

  const r1 = await reconcileTrack(
    ownerId,
    orderId,
    ORDER_TRACK_TYPES,
    orderSpec,
    now,
    'Order deadline condition no longer applies'
  );
  const r2 = await reconcileTrack(
    ownerId,
    orderId,
    PAYMENT_TRACK_TYPES,
    paymentSpec,
    now,
    'Payment deadline settled, removed, or no longer applicable'
  );
  const r3 = await reconcileTrack(
    ownerId,
    orderId,
    PICKUP_TRACK_TYPES,
    pickupSpec,
    now,
    'Customer pickup completed, withdrawn, or no longer applicable'
  );

  return {
    created: r1.created + r2.created + r3.created,
    resolved: r1.resolved + r2.resolved + r3.resolved,
  };
};

/**
 * Resolve all active notifications for an order when it is deleted.
 */
export const resolveAllOrderNotifications = async (
  ownerId,
  orderId,
  reason = 'Order permanently deleted',
  now = new Date()
) => {
  await Notification.updateMany(
    { ownerId, orderId, isResolved: false },
    { $set: { isResolved: true, resolvedAt: now, resolutionReason: reason } }
  );
};

const parseReminderTimeMinutes = (timeStr = '09:00') => {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(timeStr).trim());
  if (!match) return 9 * 60;
  return Number(match[1]) * 60 + Number(match[2]);
};

/**
 * Evaluate reminders across eligible orders in batches without scanning unrelated historical orders.
 */
export const evaluateDueReminders = async ({
  now = new Date(),
  timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE,
  respectReminderTime = false,
  reminderTime = process.env.CRAFTFLOW_REMINDER_TIME || '09:00',
  batchSize = 100,
  ownerId = null,
} = {}) => {
  if (respectReminderTime) {
    const { hour, minute } = getTimePartsInTimezone(now, timeZone);
    const currentMinutes = hour * 60 + minute;
    const configuredMinutes = parseReminderTimeMinutes(reminderTime);
    if (currentMinutes < configuredMinutes) {
      return { skippedBeforeReminderTime: true, processed: 0, created: 0, resolved: 0 };
    }
  }

  const unresolvedOrderIds = await Notification.distinct('orderId', {
    isResolved: false,
    ...(ownerId ? { ownerId } : {}),
  });

  const query = {
    ...(ownerId ? { ownerId } : {}),
    $or: [
      {
        status: { $in: Array.from(ORDER_DEADLINE_ELIGIBLE_STATUSES) },
        expectedDeliveryDate: { $ne: null },
      },
      {
        status: { $ne: 'CANCELLED' },
        'pricing.paymentDueDate': { $ne: null },
      },
      {
        status: 'AWAITING_PICKUP',
        'fulfilment.method': 'CUSTOMER_PICKUP',
        'fulfilment.scheduledPickupDate': { $ne: null },
      },
      ...(unresolvedOrderIds.length > 0
        ? [{ _id: { $in: unresolvedOrderIds } }]
        : []),
    ],
  };

  let processed = 0;
  let created = 0;
  let resolved = 0;

  const cursor = Order.find(query).batchSize(batchSize).cursor();
  for await (const order of cursor) {
    const result = await reconcileOrderNotifications(order, { now, timeZone });
    processed += 1;
    created += result.created;
    resolved += result.resolved;
  }

  return { skippedBeforeReminderTime: false, processed, created, resolved };
};

const parseOptionalBooleanFilter = (raw, fieldName) => {
  if (raw === undefined || raw === '') return undefined;
  if (raw === true || raw === 'true') return true;
  if (raw === false || raw === 'false') return false;
  throw createError(`Invalid ${fieldName} filter; expected true or false`, 400);
};

/**
 * List notifications for the authenticated OWNER with filters, newest-first sorting, and pagination.
 */
export const getOwnerNotifications = async (ownerId, filters = {}) => {
  const query = { ownerId };

  const isRead = parseOptionalBooleanFilter(filters.isRead, 'isRead');
  if (isRead !== undefined) query.isRead = isRead;

  const isResolved = parseOptionalBooleanFilter(filters.isResolved, 'isResolved');
  if (isResolved !== undefined) query.isResolved = isResolved;

  if (filters.type !== undefined && String(filters.type).trim() !== '') {
    const type = String(filters.type).trim();
    if (!NOTIFICATION_TYPES.includes(type)) {
      throw createError(
        `Invalid type filter. Supported values: ${NOTIFICATION_TYPES.join(', ')}`,
        400
      );
    }
    query.type = type;
  }

  if (filters.priority !== undefined && String(filters.priority).trim() !== '') {
    const priority = String(filters.priority).trim();
    if (!NOTIFICATION_PRIORITIES.includes(priority)) {
      throw createError(
        `Invalid priority filter. Supported values: ${NOTIFICATION_PRIORITIES.join(', ')}`,
        400
      );
    }
    query.priority = priority;
  }

  if (filters.orderId !== undefined && String(filters.orderId).trim() !== '') {
    const orderId = String(filters.orderId).trim();
    validateObjectId(orderId, 'order ID');
    query.orderId = orderId;
  }

  const page = filters.page !== undefined ? Number(filters.page) : 1;
  const limit = filters.limit !== undefined ? Number(filters.limit) : 20;

  if (!Number.isInteger(page) || page < 1) {
    throw createError('page must be a positive integer', 400);
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw createError('limit must be an integer between 1 and 100', 400);
  }

  const skip = (page - 1) * limit;
  const [total, notifications] = await Promise.all([
    Notification.countDocuments(query),
    Notification.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return {
    notifications: notifications.map((n) => n.toJSON()),
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
};

/**
 * Retrieve notification counts for the authenticated OWNER.
 * All counts represent individual notification documents (one active stage per track per order).
 */
export const getOwnerNotificationSummary = async (ownerId) => {
  const [
    totalUnread,
    activeUnread,
    activeUrgent,
    orderDeadlineCount,
    overdueOrderCount,
    paymentDeadlineCount,
    overduePaymentCount,
    pickupReminderCount,
  ] = await Promise.all([
    Notification.countDocuments({ ownerId, isRead: false }),
    Notification.countDocuments({ ownerId, isRead: false, isResolved: false }),
    Notification.countDocuments({ ownerId, isResolved: false, priority: 'URGENT' }),
    Notification.countDocuments({ ownerId, isResolved: false, type: 'ORDER_DEADLINE' }),
    Notification.countDocuments({ ownerId, isResolved: false, type: 'ORDER_OVERDUE' }),
    Notification.countDocuments({ ownerId, isResolved: false, type: 'PAYMENT_DEADLINE' }),
    Notification.countDocuments({ ownerId, isResolved: false, type: 'PAYMENT_OVERDUE' }),
    Notification.countDocuments({ ownerId, isResolved: false, type: 'CUSTOMER_PICKUP' }),
  ]);

  return {
    countBasis: 'notifications',
    totalUnread,
    activeUnread,
    activeUrgent,
    orderDeadlineCount,
    overdueOrderCount,
    paymentDeadlineCount,
    overduePaymentCount,
    pickupReminderCount,
  };
};

/**
 * Retrieve a single notification belonging to the authenticated OWNER.
 */
export const getOwnerNotificationById = async (ownerId, notificationId) => {
  validateObjectId(notificationId, 'notification ID');
  const notification = await Notification.findOne({ _id: notificationId, ownerId });
  if (!notification) {
    throw createError('Notification not found', 404);
  }
  return notification.toJSON();
};

/**
 * Mark a single notification as read without resolving it.
 */
export const markNotificationReadById = async (ownerId, notificationId) => {
  validateObjectId(notificationId, 'notification ID');
  const notification = await Notification.findOne({ _id: notificationId, ownerId });
  if (!notification) {
    throw createError('Notification not found', 404);
  }

  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();
  }

  return notification.toJSON();
};

/**
 * Mark all unread notifications for the authenticated OWNER as read.
 */
export const markAllOwnerNotificationsRead = async (ownerId) => {
  const result = await Notification.updateMany(
    { ownerId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return { modifiedCount: result.modifiedCount || 0 };
};
