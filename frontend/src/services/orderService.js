import { apiClient } from './apiClient';

export const MAX_ORDER_REFERENCE_IMAGES = 10;
export const MAX_ITEM_REFERENCE_IMAGES = 5;
export const MAX_REFERENCE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_REFERENCE_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSION_REGEX = /\.(jpe?g|png|webp)$/i;

export const ORDER_STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Statuses' },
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

export const FULFILMENT_METHOD_OPTIONS = [
  { value: 'COURIER', label: 'Courier Shipping' },
  { value: 'LOCAL_DELIVERY', label: 'Local Delivery' },
  { value: 'CUSTOMER_PICKUP', label: 'Customer Pickup' },
];

export const FULFILMENT_METHOD_LABELS = {
  COURIER: 'Courier Shipping',
  LOCAL_DELIVERY: 'Local Delivery',
  CUSTOMER_PICKUP: 'Customer Pickup',
};

export const POST_DISPATCH_LOCKED_ORDER_STATUSES = new Set([
  'DISPATCHED',
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
]);

export const APPROVAL_CHANNEL_OPTIONS = [
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'INSTAGRAM', label: 'Instagram' },
  { value: 'PHONE', label: 'Phone Call' },
  { value: 'IN_PERSON', label: 'In Person' },
  { value: 'OTHER', label: 'Other' },
];

export const APPROVAL_DECISION_OPTIONS = [
  { value: 'APPROVED', label: 'Customer Approved' },
  { value: 'REJECTED', label: 'Customer Rejected' },
];

export const DEADLINE_STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Deadlines' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'DUE_TODAY', label: 'Due Today' },
  { value: 'DUE_SOON', label: 'Due Soon' },
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'NO_DEADLINE', label: 'No Deadline' },
];

export const getOrdersListQueryKey = (userId, filters = {}) => [
  'orders',
  'list',
  userId || 'anonymous',
  {
    status: filters.status || '',
    customerId: filters.customerId || '',
    productTemplateId: filters.productTemplateId || '',
    orderNumber: filters.orderNumber || '',
    deadlineStatus: filters.deadlineStatus || '',
    fulfilmentMethod: filters.fulfilmentMethod || '',
  },
];

export const getOrderDetailQueryKey = (userId, orderId) => [
  'orders',
  'detail',
  userId || 'anonymous',
  orderId || '',
];

export const getOrderHistoryQueryKey = (userId, orderId) => [
  'orders',
  'history',
  userId || 'anonymous',
  orderId || '',
];

export const getOrderProductionHistoryQueryKey = (userId, orderId) => [
  'orders',
  'production-history',
  userId || 'anonymous',
  orderId || '',
];

export const getOrderProductionQueryKey = (userId, orderId) => [
  'orders',
  'production',
  userId || 'anonymous',
  orderId || '',
];

export const getOrderFulfilmentQueryKey = (userId, orderId) => [
  'orders',
  'fulfilment',
  userId || 'anonymous',
  orderId || '',
];

export const getOrderFulfilmentHistoryQueryKey = (userId, orderId) => [
  'orders',
  'fulfilment-history',
  userId || 'anonymous',
  orderId || '',
];

/**
 * Format an ISO/Date value into YYYY-MM-DD in Asia/Kolkata (or target timezone) for <input type="date">.
 */
export const toOrderDateInputValue = (dateVal, timeZone = 'Asia/Kolkata') => {
  if (!dateVal) return '';
  const dt = new Date(dateVal);
  if (Number.isNaN(dt.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(dt);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return year && month && day ? `${year}-${month}-${day}` : '';
};

/**
 * Return the trimmed URL if it is a safe http(s) URL, otherwise null.
 */
export const getSafeTrackingUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
};

/**
 * Compute minimal PATCH /fulfilment payload containing only fields modified relative to current order state,
 * avoiding unnecessary resets to customerRevisionNumber / approvalStatus.
 */
export const buildChangedFulfilmentPatch = (
  order,
  {
    targetMethod,
    courierName = '',
    trackingNumber = '',
    trackingUrl = '',
    deliveryPersonName = '',
    deliveryPersonPhone = '',
    pickupLocation = '',
    scheduledPickupDate = '',
    pickupInstructions = '',
    fulfilmentNotes = '',
    receivedBy = '',
    includeNotes = false,
    includeReceivedBy = false,
  }
) => {
  const current = order?.fulfilment || {};
  const patch = {};

  if (targetMethod && current.method !== targetMethod) {
    patch.method = targetMethod;
  }

  if (targetMethod === 'COURIER') {
    if (courierName.trim() !== (current.courierName || '')) {
      patch.courierName = courierName.trim();
    }
    if (trackingNumber.trim() !== (current.trackingNumber || '')) {
      patch.trackingNumber = trackingNumber.trim();
    }
    if (trackingUrl.trim() !== (current.trackingUrl || '')) {
      patch.trackingUrl = trackingUrl.trim();
    }
  } else if (targetMethod === 'LOCAL_DELIVERY') {
    if (deliveryPersonName.trim() !== (current.deliveryPersonName || '')) {
      patch.deliveryPersonName = deliveryPersonName.trim();
    }
    if (deliveryPersonPhone.trim() !== (current.deliveryPersonPhone || '')) {
      patch.deliveryPersonPhone = deliveryPersonPhone.trim();
    }
  } else if (targetMethod === 'CUSTOMER_PICKUP') {
    if (pickupLocation.trim() !== (current.pickupLocation || '')) {
      patch.pickupLocation = pickupLocation.trim();
    }
    const prevDate = toOrderDateInputValue(current.scheduledPickupDate);
    if ((scheduledPickupDate || '') !== prevDate) {
      patch.scheduledPickupDate = scheduledPickupDate || null;
    }
    if (
      pickupInstructions !== undefined &&
      pickupInstructions.trim() !== (current.pickupInstructions || '')
    ) {
      patch.pickupInstructions = pickupInstructions.trim();
    }
  }

  if (includeNotes && fulfilmentNotes.trim() !== (current.fulfilmentNotes || '')) {
    patch.fulfilmentNotes = fulfilmentNotes.trim();
  }

  if (includeReceivedBy && receivedBy.trim() !== (current.receivedBy || '')) {
    patch.receivedBy = receivedBy.trim();
  }

  return patch;
};

/**
 * Determine whether the order's current customer-facing revision is explicitly approved.
 */
export const isOrderCurrentRevisionApproved = (order) => {
  if (!order || order.approvalStatus !== 'APPROVED') return false;
  const currentCustRev = order.customerRevisionNumber ?? order.revisionNumber ?? 1;
  const approvedCustRev =
    order.approvedCustomerRevisionNumber ?? order.approvedRevisionNumber;
  return approvedCustRev === currentCustRev;
};

/**
 * Format a historical customization field value against its snapshot field definition.
 */
export const formatCustomizationValue = (field, rawVal, dateFormatter) => {
  if (rawVal === undefined || rawVal === null || rawVal === '') return '—';
  if (field?.type === 'checkbox') return rawVal ? 'Yes' : 'No';
  if (field?.type === 'date') {
    return typeof dateFormatter === 'function' ? dateFormatter(rawVal) : String(rawVal);
  }
  if (field?.type === 'number' && field?.unit) return `${rawVal} ${field.unit}`;
  return String(rawVal);
};

export const formatFileSize = (bytes) => {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '0 B';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * Client-side pre-validation matching backend rules (JPG/PNG/WEBP, <=5 MB, max capacity).
 */
export const validateImageFilesForSelection = (
  fileList,
  { existingCount = 0, maxCount = MAX_ORDER_REFERENCE_IMAGES } = {}
) => {
  const incoming = Array.from(fileList || []);
  const acceptedFiles = [];
  const rejectedReasons = [];

  let remainingSlots = Math.max(0, maxCount - existingCount);

  for (const file of incoming) {
    const mime = String(file.type || '').toLowerCase();
    const hasAllowedMime = mime ? ALLOWED_REFERENCE_IMAGE_MIMES.has(mime) : false;
    const hasAllowedExt = ALLOWED_EXTENSION_REGEX.test(file.name || '');

    if (!hasAllowedMime && !hasAllowedExt) {
      rejectedReasons.push(`"${file.name}" skipped: only JPG, PNG, and WEBP images are supported.`);
      continue;
    }

    if (file.size === 0) {
      rejectedReasons.push(`"${file.name}" skipped: file is empty.`);
      continue;
    }

    if (file.size > MAX_REFERENCE_IMAGE_SIZE_BYTES) {
      rejectedReasons.push(`"${file.name}" skipped: exceeds 5 MB limit.`);
      continue;
    }

    if (remainingSlots <= 0) {
      rejectedReasons.push(`Maximum limit of ${maxCount} reference pictures reached.`);
      continue;
    }

    acceptedFiles.push(file);
    remainingSlots -= 1;
  }

  return { acceptedFiles, rejectedReasons };
};

export async function getOrders(filters = {}) {
  const params = {};
  for (const key of [
    'status',
    'customerId',
    'productTemplateId',
    'orderNumber',
    'deadlineStatus',
    'fulfilmentMethod',
    'paymentStatus',
  ]) {
    const val = filters[key];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      params[key] = String(val).trim();
    }
  }

  const response = await apiClient.get('/orders', { params });
  return {
    orders: response.data?.data?.orders ?? [],
    count: response.data?.data?.count ?? 0,
  };
}

export async function getOrderById(orderId) {
  const response = await apiClient.get(`/orders/${orderId}`);
  return response.data?.data?.order ?? null;
}

export async function getOrderHistory(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/history`);
  return response.data?.data ?? null;
}

export async function createOrder(
  orderPayload,
  { orderImages = [], itemImagesByIndex = {}, idempotencyKey = null, onUploadProgress } = {}
) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const hasOrderImages = Array.isArray(orderImages) && orderImages.length > 0;
  const itemEntries = Object.entries(itemImagesByIndex || {}).filter(
    ([, imgs]) => Array.isArray(imgs) && imgs.length > 0
  );
  const hasAnyImages = hasOrderImages || itemEntries.length > 0;

  if (!hasAnyImages) {
    const response = await apiClient.post('/orders', orderPayload, { headers });
    return response.data?.data?.order ?? null;
  }

  const formData = new FormData();
  const itemImageCaptionsByIndex = {};
  for (const [idxStr, imgs] of itemEntries) {
    itemImageCaptionsByIndex[idxStr] = imgs.map((entry) => entry.caption || '');
  }

  formData.append(
    'payload',
    JSON.stringify({
      ...orderPayload,
      orderImageCaptions: orderImages.map((entry) => entry.caption || ''),
      itemImageCaptionsByIndex,
    })
  );

  for (const entry of orderImages) {
    formData.append('orderImages', entry.file);
  }

  for (const [idxStr, imgs] of itemEntries) {
    for (const entry of imgs) {
      formData.append(`itemImages_${idxStr}`, entry.file);
    }
  }

  const response = await apiClient.post('/orders', formData, {
    headers,
    timeout: 60000,
    onUploadProgress: (progressEvent) => {
      if (typeof onUploadProgress === 'function' && progressEvent.total) {
        const pct = Math.min(100, Math.round((progressEvent.loaded * 100) / progressEvent.total));
        onUploadProgress(pct);
      }
    },
  });

  return response.data?.data?.order ?? null;
}

export async function updateOrder(orderId, payload) {
  const response = await apiClient.patch(`/orders/${orderId}`, payload);
  return response.data?.data?.order ?? null;
}

export async function updateOrderStatus(orderId, payload) {
  const response = await apiClient.patch(`/orders/${orderId}/status`, payload);
  return response.data?.data?.order ?? null;
}

export async function recordOrderApproval(orderId, payload) {
  const response = await apiClient.patch(`/orders/${orderId}/approval`, payload);
  return response.data?.data?.order ?? null;
}

export async function getOrderProduction(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/production`);
  return response.data?.data ?? null;
}

export async function getOrderProductionHistory(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/production/history`);
  return response.data?.data ?? null;
}

export async function updateItemProduction(orderId, itemId, payload) {
  const response = await apiClient.patch(
    `/orders/${orderId}/items/${itemId}/production`,
    payload
  );
  return response.data?.data?.order ?? null;
}

export async function getOrderFulfilment(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/fulfilment`);
  return response.data?.data ?? null;
}

export async function getOrderFulfilmentHistory(orderId) {
  const response = await apiClient.get(`/orders/${orderId}/fulfilment/history`);
  return response.data?.data ?? null;
}

export async function updateOrderFulfilment(orderId, payload) {
  const response = await apiClient.patch(`/orders/${orderId}/fulfilment`, payload);
  return response.data?.data?.order ?? null;
}

export async function addOrderReferenceImages(
  orderId,
  { scope = 'ORDER', itemId = null, images = [], reason = '', onUploadProgress } = {}
) {
  const formData = new FormData();
  formData.append('scope', scope);
  if (scope === 'ITEM' && itemId) {
    formData.append('itemId', itemId);
  }
  formData.append(
    'captions',
    JSON.stringify(images.map((entry) => entry.caption || ''))
  );
  if (reason && String(reason).trim()) {
    formData.append('reason', String(reason).trim());
  }
  for (const entry of images) {
    formData.append('images', entry.file);
  }

  const response = await apiClient.post(`/orders/${orderId}/reference-images`, formData, {
    timeout: 60000,
    onUploadProgress: (progressEvent) => {
      if (typeof onUploadProgress === 'function' && progressEvent.total) {
        const pct = Math.min(100, Math.round((progressEvent.loaded * 100) / progressEvent.total));
        onUploadProgress(pct);
      }
    },
  });

  return response.data?.data?.order ?? null;
}

export async function removeOrderReferenceImage(orderId, imageId, reason = '') {
  const response = await apiClient.delete(`/orders/${orderId}/reference-images/${imageId}`, {
    data: reason ? { reason } : {},
  });
  return response.data?.data?.order ?? null;
}

export async function deleteOrder(orderId) {
  const response = await apiClient.delete(`/orders/${orderId}`);
  return response.data?.data ?? null;
}

/**
 * Fetch an authenticated image resource using the Axios Bearer token and return a local Blob URL.
 */
export async function fetchProtectedImageBlobUrl(imageUrl, signal) {
  const normalizedPath = String(imageUrl || '').replace(/^\/api(?=\/)/, '');
  const response = await apiClient.get(normalizedPath, {
    responseType: 'blob',
    signal,
  });
  return URL.createObjectURL(response.data);
}
