import { apiClient } from './apiClient';
import { ROUTES } from '../constants/routes';

export const NOTIFICATION_TYPES = [
  'ORDER_DEADLINE',
  'ORDER_OVERDUE',
  'PAYMENT_DEADLINE',
  'PAYMENT_OVERDUE',
  'CUSTOMER_PICKUP',
];

export const NOTIFICATION_TYPE_OPTIONS = [
  { value: '', label: 'All Categories' },
  { value: 'ORDER_DEADLINE', label: 'Order Deadlines' },
  { value: 'ORDER_OVERDUE', label: 'Overdue Orders' },
  { value: 'PAYMENT_DEADLINE', label: 'Payment Deadlines' },
  { value: 'PAYMENT_OVERDUE', label: 'Overdue Payments' },
  { value: 'CUSTOMER_PICKUP', label: 'Customer Pickups' },
];

export const NOTIFICATION_TYPE_LABELS = {
  ORDER_DEADLINE: 'Order Deadline',
  ORDER_OVERDUE: 'Overdue Order',
  PAYMENT_DEADLINE: 'Payment Deadline',
  PAYMENT_OVERDUE: 'Overdue Payment',
  CUSTOMER_PICKUP: 'Customer Pickup',
};

export const NOTIFICATION_PRIORITY_OPTIONS = [
  { value: '', label: 'All Priorities' },
  { value: 'URGENT', label: 'Urgent' },
  { value: 'HIGH', label: 'High' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LOW', label: 'Low' },
];

export const NOTIFICATION_PRIORITY_LABELS = {
  URGENT: 'Urgent',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
};

export const NOTIFICATION_READ_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All (Read & Unread)' },
  { value: 'UNREAD', label: 'Unread Only' },
  { value: 'READ', label: 'Read Only' },
];

export const NOTIFICATION_RESOLUTION_FILTER_OPTIONS = [
  { value: 'ALL', label: 'Active & Resolved' },
  { value: 'ACTIVE', label: 'Active Only' },
  { value: 'RESOLVED', label: 'Resolved Only' },
];

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
export const isValidObjectIdString = (val) =>
  typeof val === 'string' && OBJECT_ID_REGEX.test(val.trim());

/**
 * Extract order reference (e.g. CF-20261223-XXXXXX) from title/message if present.
 */
export const extractOrderRefFromNotification = (notification) => {
  const text = `${notification?.title || ''} ${notification?.message || ''}`;
  const match = text.match(/CF-\d{8}-[A-Z0-9]+/i);
  return match ? match[0] : null;
};

/**
 * Resolve safe, validated navigation targets for an in-app notification.
 * Handles deleted or unavailable order records gracefully.
 */
export const getNotificationTargets = (notification) => {
  const orderId = notification?.orderId ? String(notification.orderId) : '';
  const hasValidOrderId = isValidObjectIdString(orderId);
  const isDeletedOrder = Boolean(
    notification?.isResolved &&
      /deleted/i.test(notification?.resolutionReason || '')
  );
  const canOpenOrder = hasValidOrderId && !isDeletedOrder;
  const orderPath = canOpenOrder
    ? ROUTES.ORDER_DETAIL.replace(':id', orderId)
    : null;

  const type = notification?.type;

  if (type === 'PAYMENT_DEADLINE' || type === 'PAYMENT_OVERDUE') {
    return {
      isOrderUnavailable: isDeletedOrder || !hasValidOrderId,
      primary: canOpenOrder
        ? {
            label: 'Order Finances',
            to: orderPath,
            state: { initialTab: 'finances' },
          }
        : { label: 'Open Finances', to: ROUTES.FINANCES },
      secondary: canOpenOrder
        ? { label: 'Finances', to: ROUTES.FINANCES }
        : null,
    };
  }

  if (type === 'CUSTOMER_PICKUP') {
    return {
      isOrderUnavailable: isDeletedOrder || !hasValidOrderId,
      primary: { label: 'Open Deliveries', to: ROUTES.DELIVERIES },
      secondary: canOpenOrder
        ? { label: 'View Order', to: orderPath }
        : { label: 'Calendar', to: ROUTES.CALENDAR },
    };
  }

  // ORDER_DEADLINE / ORDER_OVERDUE / fallback
  return {
    isOrderUnavailable: isDeletedOrder || !hasValidOrderId,
    primary: canOpenOrder
      ? { label: 'View Order', to: orderPath }
      : { label: 'Open Orders', to: ROUTES.ORDERS },
    secondary: { label: 'Calendar', to: ROUTES.CALENDAR },
  };
};

const getCalendarDateStringInTz = (dateObj, timeZone = 'Asia/Kolkata') => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dateObj);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
};

/**
 * Group a notification timestamp into Today, Yesterday, or Earlier in the studio timezone.
 */
export const getNotificationDateGroup = (isoDate, timeZone = 'Asia/Kolkata') => {
  if (!isoDate) return 'Earlier';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return 'Earlier';

  const now = new Date();
  const todayStr = getCalendarDateStringInTz(now, timeZone);
  const itemStr = getCalendarDateStringInTz(dt, timeZone);
  if (itemStr === todayStr) return 'Today';

  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayStr = getCalendarDateStringInTz(yesterday, timeZone);
  if (itemStr === yesterdayStr) return 'Yesterday';

  return 'Earlier';
};

export const formatNotificationRelativeTime = (isoDate) => {
  if (!isoDate) return '';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return '';
  const diffSec = Math.floor((Date.now() - dt.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
};

export const formatNotificationFullTimestamp = (
  isoDate,
  timeZone = 'Asia/Kolkata'
) => {
  if (!isoDate) return '';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone,
  })} IST`;
};

export const getNotificationSummaryQueryKey = (userId) => [
  'notifications',
  'summary',
  userId || 'anonymous',
];

export const getNotificationsListQueryKey = (userId, filters = {}) => [
  'notifications',
  'list',
  userId || 'anonymous',
  {
    isRead: filters.isRead ?? '',
    isResolved: filters.isResolved ?? '',
    type: filters.type || '',
    priority: filters.priority || '',
    orderId: filters.orderId || '',
    page: filters.page || 1,
    limit: filters.limit || 100,
  },
];

/**
 * Fetch unread & active notification summary counts for the authenticated OWNER.
 */
export async function getNotificationSummary() {
  const response = await apiClient.get('/notifications/summary');
  return response.data?.data?.summary ?? null;
}

/**
 * Fetch paginated/filtered notifications for the authenticated OWNER.
 */
export async function getNotifications(filters = {}) {
  const params = {};
  if (filters.isRead !== undefined && filters.isRead !== '') {
    params.isRead = filters.isRead;
  }
  if (filters.isResolved !== undefined && filters.isResolved !== '') {
    params.isResolved = filters.isResolved;
  }
  if (filters.type) params.type = filters.type;
  if (filters.priority) params.priority = filters.priority;
  if (filters.orderId) params.orderId = filters.orderId;
  if (filters.page) params.page = filters.page;
  if (filters.limit) params.limit = filters.limit;

  const response = await apiClient.get('/notifications', { params });
  return {
    notifications: response.data?.data?.notifications ?? [],
    pagination: response.data?.data?.pagination ?? {
      total: 0,
      page: 1,
      limit: filters.limit || 20,
      totalPages: 1,
    },
  };
}

/**
 * Fetch a single notification by ID (owner-scoped).
 */
export async function getNotificationById(notificationId) {
  const response = await apiClient.get(`/notifications/${notificationId}`);
  return response.data?.data?.notification ?? null;
}

/**
 * Mark a single notification as read (does not resolve the underlying task).
 */
export async function markNotificationRead(notificationId) {
  const response = await apiClient.patch(`/notifications/${notificationId}/read`);
  return response.data?.data?.notification ?? null;
}

/**
 * Mark all unread notifications for the authenticated OWNER as read.
 */
export async function markAllNotificationsRead() {
  const response = await apiClient.patch('/notifications/read-all');
  return response.data?.data ?? { modifiedCount: 0 };
}
