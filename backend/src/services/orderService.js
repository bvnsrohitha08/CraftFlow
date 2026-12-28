import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Order, {
  ORDER_STATUSES,
  APPROVAL_CHANNELS,
  FULFILMENT_METHODS,
} from '../models/Order.js';
import Customer from '../models/Customer.js';
import ProductTemplate from '../models/ProductTemplate.js';
import {
  addCustomerAddress,
  normalizeAndValidateCustomerInput,
} from './customerService.js';
import {
  calculateDeadlineSummary,
  calculateFulfilmentPerformance,
  DEADLINE_STATUSES,
  PAYMENT_DEADLINE_STATUSES,
} from '../utils/deadline.js';
import {
  paiseToRupees,
  resolveItemUnitPricePaise,
  resolveMonetaryInputToPaise,
  validateCurrency,
} from '../utils/money.js';
import {
  calculateOrderFinanceSummary,
  formatExpenseForResponse,
  formatPaymentForResponse,
  validateOrderPricingTotals,
} from '../utils/finance.js';
import { PAYMENT_STATUSES } from '../models/Order.js';
import {
  reconcileOrderNotifications,
  resolveAllOrderNotifications,
} from './notificationService.js';
import {
  evaluateScheduleConflict,
  normalizeProductionSchedule,
} from '../utils/calendar.js';
import { storageAdapter } from '../storage/storageAdapter.js';
import {
  MAX_ITEM_REFERENCE_IMAGES,
  MAX_ORDER_REFERENCE_IMAGES,
  sanitizeImageCaption,
  validateReferenceImageFile,
} from '../utils/imageValidation.js';

const safeReconcileOrderNotifications = async (order) => {
  try {
    await reconcileOrderNotifications(order);
  } catch (error) {
    console.error(`Notification reconciliation failed for order ${order?._id}: ${error.message}`);
  }
};

const safeResolveAllOrderNotifications = async (ownerId, orderId, reason) => {
  try {
    await resolveAllOrderNotifications(ownerId, orderId, reason);
  } catch (error) {
    console.error(`Notification resolution failed for deleted order ${orderId}: ${error.message}`);
  }
};

const ALLOWED_STATUS_TRANSITIONS = {
  NEW: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['READY_FOR_DELIVERY', 'CANCELLED'],
  READY_FOR_DELIVERY: ['DISPATCHED', 'AWAITING_PICKUP', 'IN_PROGRESS', 'CANCELLED'],
  DISPATCHED: ['DELIVERED'],
  AWAITING_PICKUP: ['PICKED_UP', 'READY_FOR_DELIVERY', 'CANCELLED'],
  DELIVERED: ['COMPLETED'],
  PICKED_UP: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

const APPROVAL_DECISIONS = ['APPROVED', 'REJECTED'];
const CUSTOMER_FACING_ORDER_FIELDS = new Set([
  'items',
  'deliveryAddress',
  'expectedDeliveryDate',
  'referenceImages',
]);
const CUSTOMER_FACING_FULFILMENT_FIELDS = new Set([
  'method',
  'pickupLocation',
  'scheduledPickupDate',
]);

const COURIER_FIELDS = ['courierName', 'trackingNumber', 'trackingUrl'];
const LOCAL_DELIVERY_FIELDS = ['deliveryPersonName', 'deliveryPersonPhone'];
const PICKUP_FIELDS = ['scheduledPickupDate', 'pickupLocation', 'pickupInstructions'];
const ALL_METHOD_SPECIFIC_FIELDS = [
  ...COURIER_FIELDS,
  ...LOCAL_DELIVERY_FIELDS,
  ...PICKUP_FIELDS,
];

const POST_DISPATCH_LOCKED_STATUSES = new Set([
  'DISPATCHED',
  'DELIVERED',
  'PICKED_UP',
]);

export const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

export const validateObjectId = (id, label = 'ID') => {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError(`Invalid ${label}`, 400);
  }
};

const normalizeRequiredString = (value, fieldLabel) => {
  if (value === undefined || value === null || typeof value !== 'string' || !value.trim()) {
    throw createError(`${fieldLabel} is required`, 400);
  }
  return value.trim();
};

export const normalizeOptionalString = (value) => {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') {
    throw createError('Expected string value for optional text field', 400);
  }
  return value.trim();
};

const validatePhone = (phone) => {
  if (!phone) return false;
  const trimmed = String(phone).trim();
  const phoneRegex = /^[+]?[\d\s().-]{7,20}$/;
  const digitCount = trimmed.replace(/\D/g, '').length;
  return phoneRegex.test(trimmed) && digitCount >= 7;
};

const validateHttpUrl = (url) => {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const canonicalizeValue = (val) => {
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) return val.map(canonicalizeValue);
  if (val && typeof val === 'object') {
    const sorted = {};
    for (const key of Object.keys(val).sort()) {
      sorted[key] = canonicalizeValue(val[key]);
    }
    return sorted;
  }
  return val;
};

const areEqual = (a, b) =>
  JSON.stringify(canonicalizeValue(a)) === JSON.stringify(canonicalizeValue(b));

const generateOrderNumber = async () => {
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const candidate = `CF-${datePart}-${suffix}`;
    const exists = await Order.exists({ orderNumber: candidate });
    if (!exists) return candidate;
  }

  return `CF-${datePart}-${Date.now()}`;
};

export const saveOrderAtomically = async (order) => {
  try {
    await order.save();
  } catch (err) {
    if (err.name === 'VersionError') {
      throw createError(
        'Concurrent modification detected. Please refresh the order and try again.',
        409
      );
    }
    throw err;
  }
};

export const parseOptionalDate = (value, fieldLabel = 'expectedDeliveryDate') => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (
    (typeof value !== 'string' && !(value instanceof Date)) ||
    Number.isNaN(Date.parse(value))
  ) {
    throw createError(`Invalid ${fieldLabel}`, 400);
  }
  return new Date(value);
};

/**
 * Derive item-level production status from completed vs ordered quantity.
 */
const deriveItemProductionStatus = (completedQuantity, quantity) => {
  const completed = completedQuantity ?? 0;
  if (completed <= 0) return 'NOT_STARTED';
  if (completed >= quantity) return 'COMPLETED';
  return 'IN_PROGRESS';
};

/**
 * Calculate lightweight order-level production summary without persisting redundant values.
 */
export const calculateOrderProductionSummary = (order) => {
  const items = order?.items || [];
  let totalOrderedQuantity = 0;
  let totalCompletedQuantity = 0;
  let completedItems = 0;

  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    const completed = Number(item.completedQuantity ?? 0);
    totalOrderedQuantity += qty;
    totalCompletedQuantity += completed;
    if (qty > 0 && completed >= qty) {
      completedItems += 1;
    }
  }

  const totalItems = items.length;
  const remainingQuantity = Math.max(0, totalOrderedQuantity - totalCompletedQuantity);
  const productionProgressPercentage =
    totalOrderedQuantity > 0
      ? Number(((totalCompletedQuantity / totalOrderedQuantity) * 100).toFixed(2))
      : 0;

  let productionStatus = 'NOT_STARTED';
  if (
    totalCompletedQuantity > 0 &&
    totalCompletedQuantity >= totalOrderedQuantity &&
    totalItems > 0
  ) {
    productionStatus = 'COMPLETED';
  } else if (totalCompletedQuantity > 0) {
    productionStatus = 'IN_PROGRESS';
  }

  return {
    totalOrderedQuantity,
    totalCompletedQuantity,
    remainingQuantity,
    totalItems,
    completedItems,
    productionProgressPercentage,
    productionStatus,
  };
};

/**
 * Calculate lightweight order-level fulfilment summary dynamically without storing redundant fields.
 */
export const calculateOrderFulfilmentSummary = (order, { timeZone } = {}) => {
  const productionSummary = calculateOrderProductionSummary(order);
  const performance = calculateFulfilmentPerformance(order, { timeZone });
  const fulfilment = order?.fulfilment || {};

  return {
    fulfilmentMethod: fulfilment.method ?? null,
    currentStatus: order?.status ?? 'NEW',
    isProductionReady: productionSummary.productionStatus === 'COMPLETED',
    isDispatched: Boolean(fulfilment.dispatchedAt),
    isFulfilled: Boolean(fulfilment.deliveredAt || fulfilment.pickedUpAt),
    fulfilledAt: performance.fulfilledAt,
    expectedDeliveryDate: performance.expectedDeliveryDate,
    wasDeliveredOnTime: performance.wasDeliveredOnTime,
    daysLate: performance.daysLate,
  };
};

const normalizeFulfilmentForResponse = (fulfilment) => ({
  method: fulfilment?.method ?? null,
  fulfilmentNotes: fulfilment?.fulfilmentNotes ?? '',
  dispatchedAt: fulfilment?.dispatchedAt ?? null,
  deliveredAt: fulfilment?.deliveredAt ?? null,
  pickedUpAt: fulfilment?.pickedUpAt ?? null,
  completedAt: fulfilment?.completedAt ?? null,
  receivedBy: fulfilment?.receivedBy ?? '',
  courierName: fulfilment?.courierName ?? '',
  trackingNumber: fulfilment?.trackingNumber ?? '',
  trackingUrl: fulfilment?.trackingUrl ?? '',
  deliveryPersonName: fulfilment?.deliveryPersonName ?? '',
  deliveryPersonPhone: fulfilment?.deliveryPersonPhone ?? '',
  scheduledPickupDate: fulfilment?.scheduledPickupDate ?? null,
  pickupLocation: fulfilment?.pickupLocation ?? '',
  pickupInstructions: fulfilment?.pickupInstructions ?? '',
});

const formatReferenceImageForResponse = (img, orderId) => {
  const imageId = String(img.id || img._id);
  const resolvedOrderId = String(orderId);
  return {
    id: imageId,
    originalFilename: img.originalFilename,
    mimeType: img.mimeType,
    sizeBytes: img.sizeBytes,
    caption: img.caption || '',
    uploadedBy: img.uploadedBy,
    uploadedAt: img.uploadedAt,
    url: `/api/orders/${resolvedOrderId}/reference-images/${imageId}/file`,
  };
};

/**
 * Normalize order JSON output with safe defaults and computed summaries.
 */
export const formatOrderResponse = (orderDoc, { timeZone } = {}) => {
  const json = typeof orderDoc.toJSON === 'function' ? orderDoc.toJSON() : { ...orderDoc };
  const resolvedOrderId = String(json.id || json._id);

  const finance = calculateOrderFinanceSummary(json, { timeZone });
  const itemPricingMap = new Map(
    finance.pricing.items.map((pi) => [String(pi.itemId), pi])
  );

  json.referenceImages = (json.referenceImages || []).map((img) =>
    formatReferenceImageForResponse(img, resolvedOrderId)
  );

  json.items = (json.items || []).map((item) => {
    const completedQuantity = item.completedQuantity ?? 0;
    const itemIdStr = String(item.id || item._id);
    const priced = itemPricingMap.get(itemIdStr);
    const unitPricePaise = priced?.unitPricePaise ?? resolveItemUnitPricePaise(item);
    const unitPrice = paiseToRupees(unitPricePaise);
    return {
      ...item,
      unitPrice,
      unitPricePaise,
      itemTotal: priced?.itemTotal ?? null,
      itemTotalPaise: priced?.itemTotalPaise ?? null,
      completedQuantity,
      productionStatus: deriveItemProductionStatus(completedQuantity, item.quantity),
      productionStartedAt: item.productionStartedAt ?? null,
      productionCompletedAt: item.productionCompletedAt ?? null,
      productionNotes: item.productionNotes ?? '',
      referenceImages: (item.referenceImages || []).map((img) =>
        formatReferenceImageForResponse(img, resolvedOrderId)
      ),
    };
  });

  json.productionHistory = json.productionHistory || [];
  json.fulfilment = normalizeFulfilmentForResponse(json.fulfilment);
  json.fulfilmentHistory = json.fulfilmentHistory || [];
  json.pricing = {
    currency: finance.pricing.currency,
    pricingStatus: finance.pricing.pricingStatus,
    subtotal: finance.pricing.subtotal,
    subtotalPaise: finance.pricing.subtotalPaise,
    deliveryCharges: finance.pricing.deliveryCharges,
    deliveryChargesPaise: finance.pricing.deliveryChargesPaise,
    discount: finance.pricing.discount,
    discountPaise: finance.pricing.discountPaise,
    finalOrderAmount: finance.pricing.finalOrderAmount,
    finalOrderAmountPaise: finance.pricing.finalOrderAmountPaise,
    paymentDueDate: finance.pricing.paymentDueDate,
    financialNotes: finance.pricing.financialNotes,
  };
  json.payments = (json.payments || []).map(formatPaymentForResponse);
  json.expenses = (json.expenses || []).map(formatExpenseForResponse);
  json.financialHistory = json.financialHistory || [];
  json.productionSchedule = normalizeProductionSchedule(json.productionSchedule);
  json.productionScheduleHistory = json.productionScheduleHistory || [];
  json.scheduleConflict = evaluateScheduleConflict(json, { timeZone });

  json.productionSummary = calculateOrderProductionSummary(json);
  json.deadlineSummary = calculateDeadlineSummary(json, { timeZone });
  json.fulfilmentSummary = calculateOrderFulfilmentSummary(json, { timeZone });
  json.financeSummary = {
    paymentSummary: finance.paymentSummary,
    expenseSummary: finance.expenseSummary,
    profitability: finance.profitability,
    paymentDeadlineSummary: finance.paymentDeadlineSummary,
  };

  return json;
};

/**
 * Validate a single customization field value against its template field definition.
 */
const validateCustomizationFieldValue = (field, rawValue) => {
  const isUndefinedOrNull = rawValue === undefined || rawValue === null;
  const isEmptyString = typeof rawValue === 'string' && rawValue.trim() === '';

  const isMissing =
    field.type === 'checkbox'
      ? isUndefinedOrNull
      : isUndefinedOrNull || isEmptyString;

  if (isMissing) {
    if (field.required) {
      throw createError(`Required customization field "${field.label}" is missing`, 400);
    }
    return undefined;
  }

  switch (field.type) {
    case 'text':
    case 'textarea': {
      if (typeof rawValue !== 'string') {
        throw createError(`Field "${field.label}" must be a text string`, 400);
      }
      return rawValue.trim();
    }
    case 'number': {
      if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
        throw createError(`Field "${field.label}" must be a valid number`, 400);
      }
      return rawValue;
    }
    case 'select': {
      if (typeof rawValue !== 'string') {
        throw createError(`Field "${field.label}" must be a string option`, 400);
      }
      const trimmed = rawValue.trim();
      if (!field.options.includes(trimmed)) {
        throw createError(
          `Invalid option "${trimmed}" for field "${field.label}". Allowed options: ${field.options.join(', ')}`,
          400
        );
      }
      return trimmed;
    }
    case 'checkbox': {
      if (typeof rawValue !== 'boolean') {
        throw createError(`Field "${field.label}" must be a boolean`, 400);
      }
      return rawValue;
    }
    case 'date': {
      if (
        (typeof rawValue !== 'string' && !(rawValue instanceof Date)) ||
        Number.isNaN(Date.parse(rawValue))
      ) {
        throw createError(`Field "${field.label}" must be a valid date`, 400);
      }
      return typeof rawValue === 'string' ? rawValue.trim() : rawValue.toISOString();
    }
    default:
      throw createError(`Unsupported field type "${field.type}"`, 400);
  }
};

/**
 * Guard against direct tampering with production metadata in general order creation/PATCH calls.
 */
const assertNoDirectProductionTampering = (item, existingItem, index) => {
  const currCompleted = existingItem ? (existingItem.completedQuantity ?? 0) : 0;
  const currStatus = existingItem
    ? deriveItemProductionStatus(currCompleted, existingItem.quantity)
    : 'NOT_STARTED';
  const currStartedAt = existingItem?.productionStartedAt
    ? new Date(existingItem.productionStartedAt).toISOString()
    : null;
  const currCompletedAt = existingItem?.productionCompletedAt
    ? new Date(existingItem.productionCompletedAt).toISOString()
    : null;
  const currProdNotes = existingItem?.productionNotes || '';

  if (item.completedQuantity !== undefined && item.completedQuantity !== currCompleted) {
    throw createError(
      `Item #${index + 1} completedQuantity cannot be modified directly via general order updates`,
      400
    );
  }
  if (item.productionStatus !== undefined && item.productionStatus !== currStatus) {
    throw createError(
      `Item #${index + 1} productionStatus cannot be set or overridden directly`,
      400
    );
  }
  if (item.productionStartedAt !== undefined) {
    const incomingStarted = item.productionStartedAt
      ? new Date(item.productionStartedAt).toISOString()
      : null;
    if (incomingStarted !== currStartedAt) {
      throw createError(
        `Item #${index + 1} productionStartedAt cannot be modified directly`,
        400
      );
    }
  }
  if (item.productionCompletedAt !== undefined) {
    const incomingCompleted = item.productionCompletedAt
      ? new Date(item.productionCompletedAt).toISOString()
      : null;
    if (incomingCompleted !== currCompletedAt) {
      throw createError(
        `Item #${index + 1} productionCompletedAt cannot be modified directly`,
        400
      );
    }
  }
  if (
    item.productionNotes !== undefined &&
    String(item.productionNotes ?? '').trim() !== currProdNotes
  ) {
    throw createError(
      `Item #${index + 1} productionNotes cannot be modified via general order updates`,
      400
    );
  }
};

/**
 * Validate and normalize order items against template fields, preserving stable item IDs
 * and enforcing production integration rules on updates.
 */
const validateAndNormalizeOrderItems = (
  items,
  expectedTemplateId,
  templateFields,
  { existingItems = null, resetProduction = false, resetReason = '', actorId = null } = {}
) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw createError('Order must contain at least one item', 400);
  }

  const fieldMap = new Map(templateFields.map((field) => [field.label, field]));
  const existingMap = new Map(
    (existingItems || []).map((item) => [item._id.toString(), item])
  );
  const seenItemIds = new Set();
  const productionResetEvents = [];
  const now = new Date();

  const normalizedItems = items.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw createError(`Order item #${index + 1} must be an object`, 400);
    }

    const itemTemplateId = item.productTemplateId || item.templateId;
    if (
      itemTemplateId !== undefined &&
      String(itemTemplateId) !== String(expectedTemplateId)
    ) {
      throw createError('All order items must belong to the same selected product template', 400);
    }

    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw createError(`Item #${index + 1} quantity must be a positive integer`, 400);
    }

    let unitPricePaise = null;
    if (item.unitPrice !== undefined || item.unitPricePaise !== undefined) {
      unitPricePaise = resolveMonetaryInputToPaise(
        { rupees: item.unitPrice, paise: item.unitPricePaise },
        `Item #${index + 1} unitPrice`,
        { allowZero: true, allowNull: true }
      );
    }
    const unitPrice = paiseToRupees(unitPricePaise);

    const rawValues =
      item.customizationValues === undefined ? {} : item.customizationValues;
    if (!rawValues || typeof rawValues !== 'object' || Array.isArray(rawValues)) {
      throw createError(`Item #${index + 1} customizationValues must be an object`, 400);
    }

    for (const key of Object.keys(rawValues)) {
      if (!fieldMap.has(key)) {
        throw createError(
          `Unknown customization field "${key}" for the selected product template`,
          400
        );
      }
    }

    const normalizedValues = {};
    for (const field of templateFields) {
      const validated = validateCustomizationFieldValue(field, rawValues[field.label]);
      if (validated !== undefined) {
        normalizedValues[field.label] = validated;
      }
    }

    const suppliedId = item.id ?? item._id;
    let existingItem = null;
    let resolvedId;

    if (suppliedId !== undefined && suppliedId !== null) {
      const idStr = String(suppliedId);
      if (!mongoose.Types.ObjectId.isValid(idStr)) {
        throw createError(`Invalid item identifier "${idStr}"`, 400);
      }
      if (seenItemIds.has(idStr)) {
        throw createError(`Duplicate item identifier "${idStr}" is not allowed`, 400);
      }
      seenItemIds.add(idStr);

      if (!existingItems) {
        throw createError(
          'Custom item identifiers cannot be supplied during order creation',
          400
        );
      }

      existingItem = existingMap.get(idStr);
      if (!existingItem) {
        throw createError(`Unknown item identifier "${idStr}"`, 400);
      }
      resolvedId = existingItem._id;
    } else {
      resolvedId = new mongoose.Types.ObjectId();
    }

    assertNoDirectProductionTampering(item, existingItem, index);

    let completedQuantity = existingItem ? (existingItem.completedQuantity ?? 0) : 0;
    let productionStartedAt = existingItem?.productionStartedAt ?? null;
    let productionCompletedAt = existingItem?.productionCompletedAt ?? null;
    const productionNotes = existingItem?.productionNotes ?? '';

    if (existingItem) {
      const designChanged = !areEqual(
        existingItem.customizationValues || {},
        normalizedValues
      );

      if (designChanged && completedQuantity > 0) {
        if (!resetProduction || !resetReason) {
          throw createError(
            `Changing customization values on item ${resolvedId} with completed quantity (${completedQuantity}) requires resetProduction: true and a reason`,
            409
          );
        }
        productionResetEvents.push({
          itemId: resolvedId,
          previousCompletedQuantity: completedQuantity,
          updatedCompletedQuantity: 0,
          notes: `Production reset due to design change: ${resetReason}`,
          updatedBy: actorId,
          updatedAt: now,
        });
        completedQuantity = 0;
        productionStartedAt = null;
        productionCompletedAt = null;
      } else if (item.quantity < completedQuantity) {
        throw createError(
          `Cannot reduce ordered quantity (${item.quantity}) below completedQuantity (${completedQuantity}) on item ${resolvedId}. Record a production correction first.`,
          409
        );
      } else if (completedQuantity < item.quantity) {
        productionCompletedAt = null;
      }
    }

    return {
      _id: resolvedId,
      itemNumber: index + 1,
      customizationValues: normalizedValues,
      quantity: item.quantity,
      unitPrice,
      unitPricePaise,
      itemNotes: normalizeOptionalString(item.itemNotes),
      completedQuantity,
      productionStatus: deriveItemProductionStatus(completedQuantity, item.quantity),
      productionStartedAt,
      productionCompletedAt,
      productionNotes,
      referenceImages: existingItem ? [...(existingItem.referenceImages || [])] : [],
    };
  });

  if (existingItems) {
    for (const prevItem of existingItems) {
      const prevIdStr = prevItem._id.toString();
      if (!seenItemIds.has(prevIdStr)) {
        const prevCompleted = prevItem.completedQuantity ?? 0;
        if (prevCompleted > 0) {
          if (!resetProduction || !resetReason) {
            throw createError(
              `Cannot remove item ${prevIdStr} with completed quantity (${prevCompleted}) without resetProduction: true and a reason`,
              409
            );
          }
          productionResetEvents.push({
            itemId: prevItem._id,
            previousCompletedQuantity: prevCompleted,
            updatedCompletedQuantity: 0,
            notes: `Production reset before item removal: ${resetReason}`,
            updatedBy: actorId,
            updatedAt: now,
          });
        }
      }
    }
  }

  return { normalizedItems, productionResetEvents };
};

/**
 * Copy a saved customer address or validate a newly supplied delivery address snapshot,
 * optionally saving a new inline address to the customer's address list via customerService.
 */
const buildDeliveryAddressSnapshot = async (
  ownerId,
  customer,
  payload,
  canPersistToCustomer = true
) => {
  const savedAddressId =
    payload.deliveryAddressId ||
    payload.selectedAddressId ||
    payload.deliveryAddress?.addressId;

  if (savedAddressId) {
    validateObjectId(savedAddressId, 'delivery address ID');
    const saved = customer.addresses.find(
      (addr) => addr._id.toString() === String(savedAddressId)
    );
    if (!saved) {
      throw createError('Selected delivery address not found for this customer', 404);
    }

    const snapshotPhone = saved.phone || customer.phone;
    return {
      sourceAddressId: saved._id,
      label: saved.label || '',
      recipientName: saved.recipientName || customer.name,
      phone: snapshotPhone,
      addressLine1: saved.addressLine1,
      addressLine2: saved.addressLine2 || '',
      city: saved.city,
      state: saved.state,
      postalCode: saved.postalCode,
      country: saved.country,
    };
  }

  const addr = payload.deliveryAddress;
  if (!addr || typeof addr !== 'object' || Array.isArray(addr)) {
    throw createError('Delivery address or saved deliveryAddressId is required', 400);
  }

  const postalCode =
    addr.postalCode !== undefined && addr.postalCode !== null
      ? String(addr.postalCode).trim()
      : '';
  if (!postalCode) {
    throw createError('Delivery postalCode is required', 400);
  }

  const phone =
    addr.phone !== undefined && addr.phone !== null && String(addr.phone).trim() !== ''
      ? String(addr.phone).trim()
      : customer.phone;
  if (!validatePhone(phone)) {
    throw createError('Please provide a valid delivery phone number', 400);
  }

  const snapshot = {
    sourceAddressId: null,
    label: normalizeOptionalString(addr.label),
    recipientName: normalizeOptionalString(addr.recipientName) || customer.name,
    phone,
    addressLine1: normalizeRequiredString(addr.addressLine1, 'Delivery addressLine1'),
    addressLine2: normalizeOptionalString(addr.addressLine2),
    city: normalizeRequiredString(addr.city, 'Delivery city'),
    state: normalizeRequiredString(addr.state, 'Delivery state'),
    postalCode,
    country: normalizeRequiredString(addr.country, 'Delivery country'),
  };

  if (payload.saveAddressToCustomer === true && canPersistToCustomer) {
    const { address: savedAddress } = await addCustomerAddress(
      ownerId,
      customer._id.toString(),
      {
        label: snapshot.label || 'Delivery',
        recipientName: snapshot.recipientName,
        phone: snapshot.phone,
        addressLine1: snapshot.addressLine1,
        addressLine2: snapshot.addressLine2,
        city: snapshot.city,
        state: snapshot.state,
        postalCode: snapshot.postalCode,
        country: snapshot.country,
        isDefault: Boolean(addr.isDefault),
      }
    );
    snapshot.sourceAddressId = new mongoose.Types.ObjectId(savedAddress.id);
  }

  return snapshot;
};

export const findOwnedOrderOrFail = async (ownerId, orderId) => {
  validateObjectId(orderId, 'order ID');

  const order = await Order.findOne({ _id: orderId, ownerId });
  if (!order) {
    throw createError('Order not found', 404);
  }
  return order;
};

const serializeItemsForDiff = (items) =>
  (items || []).map((item) => ({
    id: item._id ? item._id.toString() : item.id,
    itemNumber: item.itemNumber,
    customizationValues: item.customizationValues || {},
    quantity: item.quantity,
    unitPrice: item.unitPrice ?? null,
    unitPricePaise: resolveItemUnitPricePaise(item),
    itemNotes: item.itemNotes || '',
  }));

const serializeAddressForDiff = (addr) => {
  if (!addr) return null;
  return {
    label: addr.label || '',
    recipientName: addr.recipientName || '',
    phone: addr.phone || '',
    addressLine1: addr.addressLine1 || '',
    addressLine2: addr.addressLine2 || '',
    city: addr.city || '',
    state: addr.state || '',
    postalCode: addr.postalCode || '',
    country: addr.country || '',
  };
};

export const isCurrentRevisionApproved = (order) => {
  if (order.approvalStatus !== 'APPROVED') return false;
  const approvedCustRev =
    order.approvedCustomerRevisionNumber ?? order.approvedRevisionNumber;
  const currentCustRev =
    order.customerRevisionNumber ?? order.revisionNumber ?? 1;
  return approvedCustRev === currentCustRev;
};

const hasProvidedValue = (val) =>
  val !== undefined && val !== null && !(typeof val === 'string' && val.trim() === '');

/**
 * Validate fulfilment fields against the target method and reject contradictory fields or invalid formats.
 */
const validateFulfilmentPayload = (payload, effectiveMethod) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid fulfilment payload', 400);
  }

  const forbiddenTimestampFields = [
    'dispatchedAt',
    'deliveredAt',
    'pickedUpAt',
    'completedAt',
    'fulfilmentHistory',
  ];
  for (const field of forbiddenTimestampFields) {
    if (payload[field] !== undefined) {
      throw createError(
        `${field} cannot be set directly; use order status transitions instead`,
        400
      );
    }
  }

  if (payload.method !== undefined && payload.method !== null) {
    if (typeof payload.method !== 'string' || !FULFILMENT_METHODS.includes(payload.method.trim())) {
      throw createError(
        `Invalid fulfilment method "${payload.method}". Supported methods: ${FULFILMENT_METHODS.join(', ')}`,
        400
      );
    }
  }

  const hasCourierInput = COURIER_FIELDS.some((f) => hasProvidedValue(payload[f]));
  const hasLocalInput = LOCAL_DELIVERY_FIELDS.some((f) => hasProvidedValue(payload[f]));
  const hasPickupInput = PICKUP_FIELDS.some((f) => hasProvidedValue(payload[f]));

  if (!effectiveMethod && (hasCourierInput || hasLocalInput || hasPickupInput)) {
    throw createError(
      'Select a valid fulfilment method before supplying method-specific details',
      400
    );
  }

  if (effectiveMethod === 'COURIER' && (hasLocalInput || hasPickupInput)) {
    throw createError(
      'Cannot supply local delivery or customer pickup fields for COURIER fulfilment',
      400
    );
  }
  if (effectiveMethod === 'LOCAL_DELIVERY' && (hasCourierInput || hasPickupInput)) {
    throw createError(
      'Cannot supply courier or customer pickup fields for LOCAL_DELIVERY fulfilment',
      400
    );
  }
  if (effectiveMethod === 'CUSTOMER_PICKUP' && (hasCourierInput || hasLocalInput)) {
    throw createError(
      'Cannot supply courier or local delivery fields for CUSTOMER_PICKUP fulfilment',
      400
    );
  }

  if (payload.trackingUrl !== undefined) {
    const url = normalizeOptionalString(payload.trackingUrl);
    if (url && !validateHttpUrl(url)) {
      throw createError('trackingUrl must be a valid HTTP or HTTPS URL', 400);
    }
  }

  if (payload.deliveryPersonPhone !== undefined) {
    const phone = normalizeOptionalString(payload.deliveryPersonPhone);
    if (phone && !validatePhone(phone)) {
      throw createError('Please provide a valid deliveryPersonPhone number', 400);
    }
  }

  if (payload.scheduledPickupDate !== undefined) {
    parseOptionalDate(payload.scheduledPickupDate, 'scheduledPickupDate');
  }
};

const extractMethodSpecificFieldsForReset = (fulfilment, nextMethod) => {
  const clearedFields = [];
  const prev = {};
  const next = {};

  const fieldsToKeep = new Set(
    nextMethod === 'COURIER'
      ? COURIER_FIELDS
      : nextMethod === 'LOCAL_DELIVERY'
        ? LOCAL_DELIVERY_FIELDS
        : nextMethod === 'CUSTOMER_PICKUP'
          ? PICKUP_FIELDS
          : []
  );

  for (const field of ALL_METHOD_SPECIFIC_FIELDS) {
    if (fieldsToKeep.has(field)) continue;
    const currentVal = fulfilment[field];
    const isDateField = field === 'scheduledPickupDate';
    const hasVal = isDateField ? Boolean(currentVal) : Boolean(currentVal && String(currentVal).trim());
    if (hasVal) {
      clearedFields.push(field);
      prev[field] = isDateField ? new Date(currentVal).toISOString() : currentVal;
      next[field] = isDateField ? null : '';
      fulfilment[field] = next[field];
    }
  }

  return { clearedFields, prev, next };
};

const buildInitialFulfilment = (orderData) => {
  const rawFulfilment =
    orderData.fulfilment !== undefined
      ? orderData.fulfilment
      : orderData.fulfilmentMethod !== undefined
        ? { method: orderData.fulfilmentMethod }
        : null;

  if (!rawFulfilment) {
    return {
      fulfilment: normalizeFulfilmentForResponse({}),
      initialHistory: [],
    };
  }

  const effectiveMethod =
    typeof rawFulfilment.method === 'string' ? rawFulfilment.method.trim() : null;
  validateFulfilmentPayload(rawFulfilment, effectiveMethod);

  if (!effectiveMethod) {
    throw createError('fulfilment.method is required when supplying fulfilment object', 400);
  }

  const fulfilment = normalizeFulfilmentForResponse({
    method: effectiveMethod,
    fulfilmentNotes: normalizeOptionalString(rawFulfilment.fulfilmentNotes),
    courierName:
      effectiveMethod === 'COURIER'
        ? normalizeOptionalString(rawFulfilment.courierName)
        : '',
    trackingNumber:
      effectiveMethod === 'COURIER'
        ? normalizeOptionalString(rawFulfilment.trackingNumber)
        : '',
    trackingUrl:
      effectiveMethod === 'COURIER'
        ? normalizeOptionalString(rawFulfilment.trackingUrl)
        : '',
    deliveryPersonName:
      effectiveMethod === 'LOCAL_DELIVERY'
        ? normalizeOptionalString(rawFulfilment.deliveryPersonName)
        : '',
    deliveryPersonPhone:
      effectiveMethod === 'LOCAL_DELIVERY'
        ? normalizeOptionalString(rawFulfilment.deliveryPersonPhone)
        : '',
    scheduledPickupDate:
      effectiveMethod === 'CUSTOMER_PICKUP'
        ? parseOptionalDate(rawFulfilment.scheduledPickupDate, 'scheduledPickupDate') ?? null
        : null,
    pickupLocation:
      effectiveMethod === 'CUSTOMER_PICKUP'
        ? normalizeOptionalString(rawFulfilment.pickupLocation)
        : '',
    pickupInstructions:
      effectiveMethod === 'CUSTOMER_PICKUP'
        ? normalizeOptionalString(rawFulfilment.pickupInstructions)
        : '',
  });

  return {
    fulfilment,
    initialHistory: [
      {
        eventType: 'FULFILMENT_METHOD_SELECTED',
        previousStatus: null,
        updatedStatus: 'NEW',
        changedFields: ['method'],
        previousValues: {},
        updatedValues: { method: effectiveMethod },
        reason: 'Selected during order creation',
      },
    ],
  };
};

const validateActualEventDate = (rawDate, order, eventLabel, previousDates = []) => {
  if (
    (typeof rawDate !== 'string' && !(rawDate instanceof Date)) ||
    Number.isNaN(Date.parse(rawDate))
  ) {
    throw createError(`Invalid ${eventLabel} date`, 400);
  }

  const parsed = new Date(rawDate);
  const now = new Date();

  if (parsed.getTime() > now.getTime()) {
    throw createError(`${eventLabel} date cannot be in the future`, 400);
  }

  if (order.createdAt && parsed.getTime() < new Date(order.createdAt).getTime()) {
    throw createError(`${eventLabel} date cannot precede order creation`, 400);
  }

  for (const { label, date } of previousDates) {
    if (date && parsed.getTime() < new Date(date).getTime()) {
      throw createError(
        `${eventLabel} date cannot precede ${label}`,
        400
      );
    }
  }

  return parsed;
};

const parseOptionalJsonValue = (raw, fallback) => {
  if (raw === undefined || raw === null || raw === '') return fallback;
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    throw createError('Invalid JSON format in reference image captions', 400);
  }
};

const prepareUploadedImagesForCreate = (uploadedFiles = [], itemCount, orderData = {}) => {
  if (!Array.isArray(uploadedFiles) || uploadedFiles.length === 0) {
    return { validatedOrderFiles: [], validatedItemFilesByIndex: new Map() };
  }

  const rawOrderCaptions = parseOptionalJsonValue(orderData.orderImageCaptions, []);
  const orderCaptions = Array.isArray(rawOrderCaptions) ? rawOrderCaptions : [];
  const rawItemCaptions = parseOptionalJsonValue(orderData.itemImageCaptionsByIndex, {});
  const itemCaptionsByIndex =
    rawItemCaptions && typeof rawItemCaptions === 'object' && !Array.isArray(rawItemCaptions)
      ? rawItemCaptions
      : {};

  const rawOrderFiles = [];
  const rawItemFilesMap = new Map();

  for (const file of uploadedFiles) {
    const field = file.fieldname || '';
    if (field === 'orderImages' || field === 'orderImages[]') {
      rawOrderFiles.push(file);
      continue;
    }

    const match = field.match(/^itemImages_(\d+)$/) || field.match(/^itemImages\[(\d+)\]$/);
    if (match) {
      const idx = Number(match[1]);
      if (!Number.isInteger(idx) || idx < 0 || idx >= itemCount) {
        throw createError(`Reference images target non-existent item index ${idx}`, 400);
      }
      if (!rawItemFilesMap.has(idx)) {
        rawItemFilesMap.set(idx, []);
      }
      rawItemFilesMap.get(idx).push(file);
      continue;
    }

    throw createError(`Unexpected reference image upload field "${field}"`, 400);
  }

  if (rawOrderFiles.length > MAX_ORDER_REFERENCE_IMAGES) {
    throw createError(
      `Orders cannot exceed ${MAX_ORDER_REFERENCE_IMAGES} order-level reference images`,
      400
    );
  }

  const validatedOrderFiles = rawOrderFiles.map((file, idx) => ({
    ...validateReferenceImageFile(file),
    caption: sanitizeImageCaption(orderCaptions[idx] ?? ''),
  }));

  const validatedItemFilesByIndex = new Map();
  for (const [idx, itemFiles] of rawItemFilesMap.entries()) {
    if (itemFiles.length > MAX_ITEM_REFERENCE_IMAGES) {
      throw createError(
        `Item #${idx + 1} cannot exceed ${MAX_ITEM_REFERENCE_IMAGES} reference images`,
        400
      );
    }
    const captionsForItem = Array.isArray(itemCaptionsByIndex[String(idx)])
      ? itemCaptionsByIndex[String(idx)]
      : [];
    validatedItemFilesByIndex.set(
      idx,
      itemFiles.map((file, fileIdx) => ({
        ...validateReferenceImageFile(file),
        caption: sanitizeImageCaption(captionsForItem[fileIdx] ?? ''),
      }))
    );
  }

  return { validatedOrderFiles, validatedItemFilesByIndex };
};

const normalizeClientRequestId = (rawKey) => {
  if (rawKey === undefined || rawKey === null || rawKey === '') return null;
  if (typeof rawKey !== 'string') {
    throw createError('Idempotency key / clientRequestId must be a string', 400);
  }
  const trimmed = rawKey.trim();
  if (!trimmed) return null;
  if (trimmed.length > 120) {
    throw createError('Idempotency key / clientRequestId cannot exceed 120 characters', 400);
  }
  return trimmed;
};

const supportsMongoTransactions = () => {
  const topologyType = mongoose.connection?.client?.topology?.description?.type;
  return Boolean(topologyType && topologyType !== 'Single');
};

/**
 * Create a new custom order for the authenticated OWNER, optionally registering a new inline customer atomically.
 */
export const createOrder = async (
  ownerId,
  orderData,
  uploadedFiles = [],
  options = {}
) => {
  if (!orderData || typeof orderData !== 'object' || Array.isArray(orderData)) {
    throw createError('Invalid order payload', 400);
  }

  if (
    orderData.productionHistory !== undefined ||
    orderData.fulfilmentHistory !== undefined ||
    orderData.payments !== undefined ||
    orderData.expenses !== undefined ||
    orderData.financialHistory !== undefined ||
    orderData.financeSummary !== undefined ||
    orderData.productionSchedule !== undefined ||
    orderData.productionScheduleHistory !== undefined ||
    orderData.scheduleConflict !== undefined
  ) {
    throw createError(
      'History arrays, payments, expenses, schedules, and calculated summaries cannot be supplied directly',
      400
    );
  }

  const clientRequestId = normalizeClientRequestId(
    options?.idempotencyKey ?? orderData.clientRequestId
  );

  if (clientRequestId) {
    const existingIdempotentOrder = await Order.findOne({ ownerId, clientRequestId });
    if (existingIdempotentOrder) {
      return formatOrderResponse(existingIdempotentOrder);
    }
  }

  const rawNewCustomer = orderData.newCustomer ?? orderData.customer ?? null;
  const hasCustomerId =
    orderData.customerId !== undefined &&
    orderData.customerId !== null &&
    String(orderData.customerId).trim() !== '';

  if (hasCustomerId && rawNewCustomer) {
    throw createError('Provide either customerId or newCustomer details, not both', 400);
  }
  if (!hasCustomerId && !rawNewCustomer) {
    throw createError('Customer selection or new customer details are required', 400);
  }

  let existingCustomer = null;
  let normalizedNewCustomer = null;

  if (hasCustomerId) {
    validateObjectId(orderData.customerId, 'customer ID');
    existingCustomer = await Customer.findOne({ _id: orderData.customerId, ownerId });
    if (!existingCustomer) {
      throw createError('Customer not found', 404);
    }
  } else {
    normalizedNewCustomer = normalizeAndValidateCustomerInput(rawNewCustomer);
  }

  validateObjectId(orderData.productTemplateId, 'product template ID');

  const template = await ProductTemplate.findOne({
    _id: orderData.productTemplateId,
    ownerId,
  });
  if (!template) {
    throw createError('Product template not found', 404);
  }

  if (!template.isActive) {
    throw createError(
      'Selected product template is inactive and cannot be used for new orders',
      400
    );
  }

  const { fulfilment, initialHistory } = buildInitialFulfilment(orderData);
  const isPickupOrder = fulfilment.method === 'CUSTOMER_PICKUP';

  const hasAddressInput = Boolean(
    orderData.deliveryAddressId ||
      orderData.selectedAddressId ||
      orderData.deliveryAddress
  );

  // Validate delivery address snapshot purely in memory first (zero DB mutation yet)
  let deliveryAddress = null;
  const virtualCustomerForAddress = existingCustomer || {
    name: normalizedNewCustomer.name,
    phone: normalizedNewCustomer.phone,
    addresses: [],
  };

  if (!isPickupOrder || hasAddressInput) {
    deliveryAddress = await buildDeliveryAddressSnapshot(
      ownerId,
      virtualCustomerForAddress,
      orderData,
      false
    );
  }

  const templateFields = (template.fields || []).map((f) => ({
    label: f.label,
    type: f.type,
    required: Boolean(f.required),
    placeholder: f.placeholder || '',
    options: [...(f.options || [])],
    unit: f.unit || '',
    position: f.position ?? 0,
  }));

  const { normalizedItems: items } = validateAndNormalizeOrderItems(
    orderData.items,
    template._id,
    templateFields
  );
  const expectedDeliveryDate = parseOptionalDate(orderData.expectedDeliveryDate);
  const orderNumber = await generateOrderNumber();

  // Validate optional initial pricing
  const rawPricing = orderData.pricing || {};
  if (
    rawPricing &&
    typeof rawPricing === 'object' &&
    (rawPricing.subtotal !== undefined ||
      rawPricing.finalOrderAmount !== undefined ||
      rawPricing.subtotalPaise !== undefined ||
      rawPricing.finalOrderAmountPaise !== undefined)
  ) {
    throw createError('Calculated pricing totals cannot be supplied directly', 400);
  }

  const currency = validateCurrency(rawPricing?.currency ?? orderData.currency);
  const deliveryChargesPaise =
    rawPricing?.deliveryCharges !== undefined ||
    rawPricing?.deliveryChargesPaise !== undefined ||
    orderData.deliveryCharges !== undefined ||
    orderData.deliveryChargesPaise !== undefined
      ? resolveMonetaryInputToPaise(
          {
            rupees: rawPricing?.deliveryCharges ?? orderData.deliveryCharges,
            paise: rawPricing?.deliveryChargesPaise ?? orderData.deliveryChargesPaise,
          },
          'deliveryCharges',
          { allowZero: true }
        )
      : 0;
  const discountPaise =
    rawPricing?.discount !== undefined ||
    rawPricing?.discountPaise !== undefined ||
    orderData.discount !== undefined ||
    orderData.discountPaise !== undefined
      ? resolveMonetaryInputToPaise(
          {
            rupees: rawPricing?.discount ?? orderData.discount,
            paise: rawPricing?.discountPaise ?? orderData.discountPaise,
          },
          'discount',
          { allowZero: true }
        )
      : 0;
  const paymentDueDate =
    parseOptionalDate(
      rawPricing?.paymentDueDate ?? orderData.paymentDueDate,
      'paymentDueDate'
    ) ?? null;
  const financialNotes = normalizeOptionalString(
    rawPricing?.financialNotes ?? orderData.financialNotes
  );

  const initialPricing = {
    currency,
    deliveryChargesPaise,
    discountPaise,
    paymentDueDate,
    financialNotes,
  };

  validateOrderPricingTotals({ items, pricing: initialPricing });

  // Validate all uploaded reference images in memory before touching persistent storage
  const { validatedOrderFiles, validatedItemFilesByIndex } =
    prepareUploadedImagesForCreate(uploadedFiles, items.length, orderData);

  const savedStorageEntries = [];
  let createdInlineCustomerId = null;
  let appendedAddressToExistingCustomer = null;
  let order;

  try {
    const orderReferenceImages = [];
    for (const imgFile of validatedOrderFiles) {
      const saved = await storageAdapter.saveReferenceImage({
        ownerId,
        buffer: imgFile.buffer,
        ext: imgFile.ext,
        mimeType: imgFile.mimeType,
      });
      savedStorageEntries.push({
        storageKey: saved.storageKey,
        storageDriver: saved.storageDriver,
      });
      orderReferenceImages.push({
        storageDriver: saved.storageDriver,
        storageKey: saved.storageKey,
        originalFilename: imgFile.originalFilename,
        mimeType: imgFile.mimeType,
        sizeBytes: saved.sizeBytes,
        caption: imgFile.caption,
        uploadedBy: ownerId,
        uploadedAt: new Date(),
      });
    }

    for (let idx = 0; idx < items.length; idx += 1) {
      const itemFiles = validatedItemFilesByIndex.get(idx) || [];
      if (itemFiles.length === 0) continue;
      const itemRefs = [];
      for (const imgFile of itemFiles) {
        const saved = await storageAdapter.saveReferenceImage({
          ownerId,
          buffer: imgFile.buffer,
          ext: imgFile.ext,
          mimeType: imgFile.mimeType,
        });
        savedStorageEntries.push({
          storageKey: saved.storageKey,
          storageDriver: saved.storageDriver,
        });
        itemRefs.push({
          storageDriver: saved.storageDriver,
          storageKey: saved.storageKey,
          originalFilename: imgFile.originalFilename,
          mimeType: imgFile.mimeType,
          sizeBytes: saved.sizeBytes,
          caption: imgFile.caption,
          uploadedBy: ownerId,
          uploadedAt: new Date(),
        });
      }
      items[idx].referenceImages = itemRefs;
    }

    const persistDocs = async (session = null) => {
      const sessionOpts = session ? { session } : {};
      let resolvedCustomer = existingCustomer;

      if (!resolvedCustomer) {
        const shouldSaveInlineAddr =
          Boolean(deliveryAddress) && orderData.saveAddressToCustomer !== false;
        const inlineAddresses = [...(normalizedNewCustomer.addresses || [])];

        if (shouldSaveInlineAddr && inlineAddresses.length === 0) {
          inlineAddresses.push({
            label: deliveryAddress.label || 'Delivery',
            recipientName: deliveryAddress.recipientName || normalizedNewCustomer.name,
            phone: deliveryAddress.phone || normalizedNewCustomer.phone,
            addressLine1: deliveryAddress.addressLine1,
            addressLine2: deliveryAddress.addressLine2 || '',
            city: deliveryAddress.city,
            state: deliveryAddress.state,
            postalCode: deliveryAddress.postalCode,
            country: deliveryAddress.country,
            isDefault: true,
          });
        }

        const [createdCust] = await Customer.create(
          [
            {
              ownerId,
              name: normalizedNewCustomer.name,
              phone: normalizedNewCustomer.phone,
              email: normalizedNewCustomer.email,
              instagramUsername: normalizedNewCustomer.instagramUsername,
              whatsappNumber: normalizedNewCustomer.whatsappNumber,
              notes: normalizedNewCustomer.notes,
              addresses: inlineAddresses,
            },
          ],
          sessionOpts
        );
        resolvedCustomer = createdCust;
        createdInlineCustomerId = createdCust._id;

        if (shouldSaveInlineAddr && createdCust.addresses?.length > 0 && !deliveryAddress.sourceAddressId) {
          deliveryAddress = {
            ...deliveryAddress,
            sourceAddressId: createdCust.addresses[0]._id,
          };
        }
      } else if (
        deliveryAddress &&
        !deliveryAddress.sourceAddressId &&
        orderData.saveAddressToCustomer === true
      ) {
        const { address: savedAddr } = await addCustomerAddress(
          ownerId,
          resolvedCustomer._id.toString(),
          {
            label: deliveryAddress.label || 'Delivery',
            recipientName: deliveryAddress.recipientName,
            phone: deliveryAddress.phone,
            addressLine1: deliveryAddress.addressLine1,
            addressLine2: deliveryAddress.addressLine2,
            city: deliveryAddress.city,
            state: deliveryAddress.state,
            postalCode: deliveryAddress.postalCode,
            country: deliveryAddress.country,
            isDefault: Boolean(orderData.deliveryAddress?.isDefault),
          }
        );
        appendedAddressToExistingCustomer = {
          customerId: resolvedCustomer._id,
          addressId: savedAddr.id,
        };
        deliveryAddress = {
          ...deliveryAddress,
          sourceAddressId: new mongoose.Types.ObjectId(savedAddr.id),
        };
      }

      const [createdOrder] = await Order.create(
        [
          {
            ownerId,
            customerId: resolvedCustomer._id,
            orderNumber,
            ...(clientRequestId ? { clientRequestId } : {}),
            productTemplateId: template._id,
            templateSnapshot: {
              templateId: template._id,
              templateName: template.templateName,
              category: template.category,
              description: template.description || '',
              fields: templateFields,
            },
            customerSnapshot: {
              name: resolvedCustomer.name,
              phone: resolvedCustomer.phone,
              email: resolvedCustomer.email || '',
            },
            deliveryAddress,
            items,
            status: 'NEW',
            notes: normalizeOptionalString(orderData.notes),
            referenceImages: orderReferenceImages,
            expectedDeliveryDate: expectedDeliveryDate ?? null,
            revisionNumber: 1,
            customerRevisionNumber: 1,
            modificationHistory: [],
            approvalStatus: 'PENDING',
            approvalHistory: [],
            productionHistory: [],
            fulfilment,
            fulfilmentHistory: initialHistory.map((evt) => ({
              ...evt,
              updatedBy: ownerId,
              recordedAt: new Date(),
            })),
            pricing: initialPricing,
            payments: [],
            expenses: [],
            financialHistory: [],
            productionSchedule: {
              plannedStartDate: null,
              plannedEndDate: null,
              schedulingNotes: '',
              updatedBy: null,
              updatedAt: null,
            },
            productionScheduleHistory: [],
          },
        ],
        sessionOpts
      );

      order = createdOrder;
    };

    if (supportsMongoTransactions()) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          await persistDocs(session);
        });
      } finally {
        await session.endSession();
      }
    } else {
      await persistDocs(null);
    }
  } catch (err) {
    // Rollback stored files, inline created customer, and any appended address on failure
    await storageAdapter.deleteFilesBestEffort(savedStorageEntries);

    if (createdInlineCustomerId && !supportsMongoTransactions()) {
      try {
        await Customer.deleteOne({ _id: createdInlineCustomerId, ownerId });
      } catch (cleanupErr) {
        console.error(`Failed to rollback orphan customer ${createdInlineCustomerId}: ${cleanupErr.message}`);
      }
    }

    if (appendedAddressToExistingCustomer && !supportsMongoTransactions()) {
      try {
        await Customer.updateOne(
          { _id: appendedAddressToExistingCustomer.customerId, ownerId },
          {
            $pull: {
              addresses: {
                _id: new mongoose.Types.ObjectId(appendedAddressToExistingCustomer.addressId),
              },
            },
          }
        );
      } catch (cleanupErr) {
        console.error(`Failed to rollback appended address: ${cleanupErr.message}`);
      }
    }

    if (err?.code === 11000 && clientRequestId) {
      const concurrentOrder = await Order.findOne({ ownerId, clientRequestId });
      if (concurrentOrder) {
        return formatOrderResponse(concurrentOrder);
      }
    }

    throw err;
  }

  await safeReconcileOrderNotifications(order);
  return formatOrderResponse(order);
};

/**
 * List orders belonging to the authenticated OWNER with optional filters.
 */
export const getOrdersByOwner = async (ownerId, filters = {}) => {
  const query = { ownerId };

  if (filters.status !== undefined && String(filters.status).trim() !== '') {
    const status = String(filters.status).trim();
    if (!ORDER_STATUSES.includes(status)) {
      throw createError(
        `Invalid status filter. Supported values: ${ORDER_STATUSES.join(', ')}`,
        400
      );
    }
    query.status = status;
  }

  if (filters.customerId !== undefined && String(filters.customerId).trim() !== '') {
    const customerId = String(filters.customerId).trim();
    validateObjectId(customerId, 'customer ID');
    query.customerId = customerId;
  }

  if (
    filters.productTemplateId !== undefined &&
    String(filters.productTemplateId).trim() !== ''
  ) {
    const productTemplateId = String(filters.productTemplateId).trim();
    validateObjectId(productTemplateId, 'product template ID');
    query.productTemplateId = productTemplateId;
  }

  if (filters.orderNumber !== undefined && String(filters.orderNumber).trim() !== '') {
    const orderNumber = escapeRegex(String(filters.orderNumber).trim());
    query.orderNumber = new RegExp(orderNumber, 'i');
  }

  if (
    filters.fulfilmentMethod !== undefined &&
    String(filters.fulfilmentMethod).trim() !== ''
  ) {
    const fulfilmentMethod = String(filters.fulfilmentMethod).trim();
    if (!FULFILMENT_METHODS.includes(fulfilmentMethod)) {
      throw createError(
        `Invalid fulfilmentMethod filter. Supported values: ${FULFILMENT_METHODS.join(', ')}`,
        400
      );
    }
    query['fulfilment.method'] = fulfilmentMethod;
  }

  let deadlineStatusFilter = null;
  if (filters.deadlineStatus !== undefined && String(filters.deadlineStatus).trim() !== '') {
    deadlineStatusFilter = String(filters.deadlineStatus).trim();
    if (!DEADLINE_STATUSES.includes(deadlineStatusFilter)) {
      throw createError(
        `Invalid deadlineStatus filter. Supported values: ${DEADLINE_STATUSES.join(', ')}`,
        400
      );
    }
  }

  let paymentStatusFilter = null;
  if (filters.paymentStatus !== undefined && String(filters.paymentStatus).trim() !== '') {
    paymentStatusFilter = String(filters.paymentStatus).trim();
    if (!PAYMENT_STATUSES.includes(paymentStatusFilter)) {
      throw createError(
        `Invalid paymentStatus filter. Supported values: ${PAYMENT_STATUSES.join(', ')}`,
        400
      );
    }
  }

  let paymentDeadlineStatusFilter = null;
  if (
    filters.paymentDeadlineStatus !== undefined &&
    String(filters.paymentDeadlineStatus).trim() !== ''
  ) {
    paymentDeadlineStatusFilter = String(filters.paymentDeadlineStatus).trim();
    if (!PAYMENT_DEADLINE_STATUSES.includes(paymentDeadlineStatusFilter)) {
      throw createError(
        `Invalid paymentDeadlineStatus filter. Supported values: ${PAYMENT_DEADLINE_STATUSES.join(', ')}`,
        400
      );
    }
  }

  const orders = await Order.find(query).sort({ createdAt: -1 });
  let formatted = orders.map((order) =>
    formatOrderResponse(order, { timeZone: filters.timeZone })
  );

  if (deadlineStatusFilter) {
    formatted = formatted.filter(
      (order) => order.deadlineSummary.deadlineStatus === deadlineStatusFilter
    );
  }

  if (paymentStatusFilter) {
    formatted = formatted.filter(
      (order) => order.financeSummary.paymentSummary.paymentStatus === paymentStatusFilter
    );
  }

  if (paymentDeadlineStatusFilter) {
    formatted = formatted.filter(
      (order) =>
        order.financeSummary.paymentDeadlineSummary.paymentDeadlineStatus ===
        paymentDeadlineStatusFilter
    );
  }

  return formatted;
};

/**
 * Get a single order belonging to the authenticated OWNER.
 */
export const getOrderById = async (ownerId, orderId, options = {}) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  return formatOrderResponse(order, options);
};

/**
 * Update permitted details on an order belonging to the authenticated OWNER,
 * enforcing post-dispatch locks, production rules, and approval invalidation.
 */
export const updateOrderById = async (ownerId, orderId, updateData) => {
  if (!updateData || typeof updateData !== 'object' || Array.isArray(updateData)) {
    throw createError('Invalid update payload', 400);
  }

  if (
    updateData.productionHistory !== undefined ||
    updateData.productionSummary !== undefined
  ) {
    throw createError(
      'Production history and summary cannot be modified directly via general order updates',
      400
    );
  }

  if (
    updateData.fulfilment !== undefined ||
    updateData.fulfilmentHistory !== undefined ||
    updateData.fulfilmentSummary !== undefined ||
    updateData.fulfilmentMethod !== undefined
  ) {
    throw createError(
      'Fulfilment details and history cannot be modified via general order updates; use PATCH /api/orders/:id/fulfilment',
      400
    );
  }

  if (
    updateData.pricing !== undefined ||
    updateData.payments !== undefined ||
    updateData.expenses !== undefined ||
    updateData.financialHistory !== undefined ||
    updateData.financeSummary !== undefined ||
    updateData.paymentSummary !== undefined ||
    updateData.expenseSummary !== undefined ||
    updateData.profitability !== undefined
  ) {
    throw createError(
      'Financial records, pricing, and calculated summaries cannot be modified directly via general order updates; use dedicated /pricing, /payments, or /expenses endpoints',
      400
    );
  }

  if (
    updateData.productionSchedule !== undefined ||
    updateData.productionScheduleHistory !== undefined ||
    updateData.scheduleConflict !== undefined ||
    updateData.plannedStartDate !== undefined ||
    updateData.plannedEndDate !== undefined ||
    updateData.schedulingNotes !== undefined
  ) {
    throw createError(
      'Production scheduling metadata and history cannot be modified via general order updates; use PATCH /api/orders/:id/schedule',
      400
    );
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);

  if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
    throw createError(`Cannot modify ${order.status.toLowerCase()} orders`, 409);
  }

  if (
    updateData.expectedRevisionNumber !== undefined &&
    Number(updateData.expectedRevisionNumber) !== order.revisionNumber
  ) {
    throw createError(
      `Order revision mismatch. Expected ${updateData.expectedRevisionNumber}, current is ${order.revisionNumber}`,
      409
    );
  }

  if (
    updateData.customerId !== undefined &&
    String(updateData.customerId) !== order.customerId.toString()
  ) {
    throw createError('customerId cannot be changed on an existing order', 400);
  }

  if (
    updateData.productTemplateId !== undefined &&
    String(updateData.productTemplateId) !== order.productTemplateId.toString()
  ) {
    throw createError('productTemplateId cannot be changed on an existing order', 400);
  }

  if (
    updateData.orderNumber !== undefined &&
    String(updateData.orderNumber) !== order.orderNumber
  ) {
    throw createError('orderNumber cannot be changed on an existing order', 400);
  }

  const isPostDispatchOrHandover = POST_DISPATCH_LOCKED_STATUSES.has(order.status);
  if (
    isPostDispatchOrHandover &&
    (updateData.items !== undefined ||
      updateData.deliveryAddress !== undefined ||
      updateData.deliveryAddressId !== undefined ||
      updateData.selectedAddressId !== undefined ||
      updateData.expectedDeliveryDate !== undefined)
  ) {
    throw createError(
      `Cannot modify items, delivery address, or agreed deadline while order is ${order.status}`,
      409
    );
  }

  const changedFields = [];
  const previousValues = {};
  const updatedValues = {};

  if (updateData.notes !== undefined) {
    const nextNotes = normalizeOptionalString(updateData.notes);
    const prevNotes = order.notes || '';
    if (nextNotes !== prevNotes) {
      changedFields.push('notes');
      previousValues.notes = prevNotes;
      updatedValues.notes = nextNotes;
      order.notes = nextNotes;
    }
  }

  if (updateData.expectedDeliveryDate !== undefined) {
    const nextDate = parseOptionalDate(updateData.expectedDeliveryDate);
    const prevIso = order.expectedDeliveryDate ? order.expectedDeliveryDate.toISOString() : null;
    const nextIso = nextDate ? nextDate.toISOString() : null;
    if (prevIso !== nextIso) {
      changedFields.push('expectedDeliveryDate');
      previousValues.expectedDeliveryDate = prevIso;
      updatedValues.expectedDeliveryDate = nextIso;
      order.expectedDeliveryDate = nextDate;
    }
  }

  if (
    updateData.deliveryAddress !== undefined ||
    updateData.deliveryAddressId !== undefined ||
    updateData.selectedAddressId !== undefined
  ) {
    const customer = await Customer.findOne({ _id: order.customerId, ownerId });
    let nextAddress;
    if (!customer) {
      if (updateData.deliveryAddress && !updateData.deliveryAddressId) {
        nextAddress = await buildDeliveryAddressSnapshot(
          ownerId,
          {
            name: order.customerSnapshot.name,
            phone: order.customerSnapshot.phone,
            addresses: [],
          },
          updateData,
          false
        );
      } else {
        throw createError('Customer not found for saved address lookup', 404);
      }
    } else {
      nextAddress = await buildDeliveryAddressSnapshot(ownerId, customer, updateData, true);
    }

    const prevAddrDiff = serializeAddressForDiff(order.deliveryAddress);
    const nextAddrDiff = serializeAddressForDiff(nextAddress);
    if (!areEqual(prevAddrDiff, nextAddrDiff)) {
      changedFields.push('deliveryAddress');
      previousValues.deliveryAddress = prevAddrDiff;
      updatedValues.deliveryAddress = nextAddrDiff;
      order.deliveryAddress = nextAddress;
    }
  }

  const reason = normalizeOptionalString(
    updateData.reason ??
      updateData.modificationReason ??
      updateData.modificationNotes ??
      updateData.productionResetReason
  );

  if (updateData.items !== undefined) {
    const prevPricing = validateOrderPricingTotals(order);
    const prevItemsDiff = serializeItemsForDiff(order.items);
    const { normalizedItems, productionResetEvents } = validateAndNormalizeOrderItems(
      updateData.items,
      order.productTemplateId,
      order.templateSnapshot.fields,
      {
        existingItems: order.items,
        resetProduction: updateData.resetProduction === true,
        resetReason: reason,
        actorId: ownerId,
      }
    );
    const nextItemsDiff = serializeItemsForDiff(normalizedItems);
    if (!areEqual(prevItemsDiff, nextItemsDiff)) {
      // Validate updated item prices/quantities against existing order discount before saving
      validateOrderPricingTotals({ items: normalizedItems, pricing: order.pricing });

      changedFields.push('items');
      previousValues.items = prevItemsDiff;
      updatedValues.items = nextItemsDiff;
      order.items = normalizedItems;
      if (productionResetEvents.length > 0) {
        order.productionHistory.push(...productionResetEvents);
      }

      const nextPricing = validateOrderPricingTotals(order);
      if (
        prevPricing.subtotalPaise !== nextPricing.subtotalPaise ||
        prevPricing.pricingStatus !== nextPricing.pricingStatus
      ) {
        order.financialHistory.push({
          eventType: 'PRICING_UPDATED',
          recordId: null,
          previousValues: {
            pricingStatus: prevPricing.pricingStatus,
            subtotalPaise: prevPricing.subtotalPaise,
            finalOrderAmountPaise: prevPricing.finalOrderAmountPaise,
          },
          updatedValues: {
            pricingStatus: nextPricing.pricingStatus,
            subtotalPaise: nextPricing.subtotalPaise,
            finalOrderAmountPaise: nextPricing.finalOrderAmountPaise,
          },
          reason: reason || 'Item quantities or unit prices updated via order modification',
          actorId: ownerId,
          timestamp: new Date(),
        });
      }
    }
  }

  if (changedFields.length === 0) {
    return formatOrderResponse(order);
  }

  order.revisionNumber = (order.revisionNumber || 1) + 1;
  order.modificationHistory.push({
    revisionNumber: order.revisionNumber,
    changedFields,
    previousValues,
    updatedValues,
    reason,
    modifiedBy: ownerId,
    modifiedAt: new Date(),
  });

  const customerFacingChanged = changedFields.some((field) =>
    CUSTOMER_FACING_ORDER_FIELDS.has(field)
  );

  if (customerFacingChanged) {
    order.customerRevisionNumber = order.revisionNumber;
    order.approvalStatus = 'PENDING';
    order.approvedAt = null;
    order.approvedBy = null;
    order.approvedRevisionNumber = null;
    order.approvedCustomerRevisionNumber = null;
    order.approvalChannel = null;
    order.approvalNotes = '';

    if (order.status === 'CONFIRMED') {
      order.status = 'NEW';
    } else if (order.status === 'READY_FOR_DELIVERY') {
      order.status = 'IN_PROGRESS';
    } else if (order.status === 'AWAITING_PICKUP') {
      const prodStatus = calculateOrderProductionSummary(order).productionStatus;
      order.status = prodStatus === 'COMPLETED' ? 'READY_FOR_DELIVERY' : 'IN_PROGRESS';
    }
  }

  await saveOrderAtomically(order);
  await safeReconcileOrderNotifications(order);
  return formatOrderResponse(order);
};

/**
 * Retrieve modification history for an owned order.
 */
export const getOrderHistoryById = async (ownerId, orderId) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const json = order.toJSON();
  return {
    orderId: json.id,
    orderNumber: json.orderNumber,
    revisionNumber: json.revisionNumber,
    customerRevisionNumber: json.customerRevisionNumber ?? json.revisionNumber ?? 1,
    modificationHistory: json.modificationHistory,
  };
};

/**
 * Record manual customer approval or rejection requiring an explicit current customerRevisionNumber.
 */
export const recordOrderApprovalById = async (ownerId, orderId, payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid approval payload', 400);
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);

  const decisionRaw = payload.approvalStatus ?? payload.decision;
  if (typeof decisionRaw !== 'string' || !APPROVAL_DECISIONS.includes(decisionRaw.trim())) {
    throw createError(
      `Invalid approval status "${decisionRaw}". Supported decisions: ${APPROVAL_DECISIONS.join(', ')}`,
      400
    );
  }
  const decision = decisionRaw.trim();

  const channelRaw = payload.approvalChannel ?? payload.channel;
  if (typeof channelRaw !== 'string' || !APPROVAL_CHANNELS.includes(channelRaw.trim())) {
    throw createError(
      `Invalid approval channel "${channelRaw}". Supported channels: ${APPROVAL_CHANNELS.join(', ')}`,
      400
    );
  }
  const channel = channelRaw.trim();

  if (payload.customerRevisionNumber === undefined || payload.customerRevisionNumber === null) {
    throw createError(
      'customerRevisionNumber is required when recording order approval or rejection',
      400
    );
  }

  const targetCustomerRev = payload.customerRevisionNumber;
  if (
    typeof targetCustomerRev !== 'number' ||
    !Number.isInteger(targetCustomerRev) ||
    targetCustomerRev < 1
  ) {
    throw createError('customerRevisionNumber must be a positive integer', 400);
  }

  const notes = normalizeOptionalString(payload.approvalNotes ?? payload.notes);

  if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
    throw createError(
      `Cannot record approval for ${order.status.toLowerCase()} orders`,
      409
    );
  }

  const currentCustomerRev =
    order.customerRevisionNumber ?? order.revisionNumber ?? 1;

  if (targetCustomerRev !== currentCustomerRev) {
    throw createError(
      `Outdated customerRevisionNumber ${targetCustomerRev}. Current customer-facing revision is ${currentCustomerRev}`,
      409
    );
  }

  if (payload.revisionNumber !== undefined) {
    const targetRev = payload.revisionNumber;
    if (typeof targetRev !== 'number' || !Number.isInteger(targetRev) || targetRev < 1) {
      throw createError('revisionNumber must be a positive integer', 400);
    }
    if (targetRev < currentCustomerRev || targetRev > order.revisionNumber) {
      throw createError(
        `Outdated or invalid revision ${targetRev}. Current customer-facing revision is ${currentCustomerRev} (order revision ${order.revisionNumber})`,
        409
      );
    }
  }

  const decidedAt = new Date();

  if (decision === 'APPROVED') {
    order.approvalStatus = 'APPROVED';
    order.approvedAt = decidedAt;
    order.approvedBy = ownerId;
    order.approvedRevisionNumber = order.revisionNumber;
    order.approvedCustomerRevisionNumber = currentCustomerRev;
    order.approvalChannel = channel;
    order.approvalNotes = notes;
  } else {
    order.approvalStatus = 'REJECTED';
    order.approvedAt = null;
    order.approvedBy = null;
    order.approvedRevisionNumber = null;
    order.approvedCustomerRevisionNumber = null;
    order.approvalChannel = channel;
    order.approvalNotes = notes;
  }

  order.approvalHistory.push({
    decision,
    revisionNumber: currentCustomerRev,
    channel,
    notes,
    decidedBy: ownerId,
    decidedAt,
  });

  await saveOrderAtomically(order);
  return formatOrderResponse(order);
};

/**
 * Retrieve approval details and approval history for an owned order.
 */
export const getOrderApprovalById = async (ownerId, orderId) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const json = order.toJSON();
  return {
    orderId: json.id,
    orderNumber: json.orderNumber,
    revisionNumber: json.revisionNumber,
    customerRevisionNumber: json.customerRevisionNumber ?? json.revisionNumber ?? 1,
    approvalStatus: json.approvalStatus,
    approvedAt: json.approvedAt,
    approvedBy: json.approvedBy,
    approvedRevisionNumber: json.approvedRevisionNumber,
    approvedCustomerRevisionNumber: json.approvedCustomerRevisionNumber ?? null,
    approvalChannel: json.approvalChannel,
    approvalNotes: json.approvalNotes,
    approvalHistory: json.approvalHistory,
  };
};

/**
 * Retrieve item-level production details and summary for an owned order.
 */
export const getOrderProductionById = async (ownerId, orderId) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const formatted = formatOrderResponse(order);
  return {
    orderId: formatted.id,
    orderNumber: formatted.orderNumber,
    status: formatted.status,
    approvalStatus: formatted.approvalStatus,
    productionSummary: formatted.productionSummary,
    items: formatted.items,
  };
};

/**
 * Retrieve embedded production history for an owned order.
 */
export const getOrderProductionHistoryById = async (ownerId, orderId) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const formatted = formatOrderResponse(order);
  return {
    orderId: formatted.id,
    orderNumber: formatted.orderNumber,
    productionSummary: formatted.productionSummary,
    productionHistory: formatted.productionHistory,
  };
};

/**
 * Update completedQuantity and/or productionNotes for a single order item.
 */
export const updateItemProductionById = async (ownerId, orderId, itemId, payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid production update payload', 400);
  }

  if (payload.productionStatus !== undefined) {
    throw createError(
      'productionStatus is derived on the server and cannot be set directly',
      400
    );
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);

  if (order.status !== 'IN_PROGRESS') {
    throw createError(
      `Production updates are only allowed for IN_PROGRESS orders (current status: ${order.status})`,
      409
    );
  }

  if (!isCurrentRevisionApproved(order)) {
    throw createError(
      'Current customer-facing order revision must be approved before updating production',
      409
    );
  }

  validateObjectId(itemId, 'item ID');
  const item = order.items.find((i) => i._id.toString() === String(itemId));
  if (!item) {
    throw createError('Order item not found', 404);
  }

  const hasQtyInput = payload.completedQuantity !== undefined;
  const hasNotesInput = payload.productionNotes !== undefined;
  const historyNote = normalizeOptionalString(
    payload.notes ?? payload.reason ?? payload.correctionReason ?? payload.productionNotes
  );

  if (!hasQtyInput && !hasNotesInput) {
    throw createError(
      'Provide completedQuantity or productionNotes to update item production',
      400
    );
  }

  const prevCompleted = item.completedQuantity ?? 0;
  let nextCompleted = prevCompleted;

  if (hasQtyInput) {
    if (!Number.isInteger(payload.completedQuantity) || payload.completedQuantity < 0) {
      throw createError('completedQuantity must be a non-negative integer', 400);
    }
    if (payload.completedQuantity > item.quantity) {
      throw createError(
        `completedQuantity (${payload.completedQuantity}) cannot exceed ordered quantity (${item.quantity})`,
        400
      );
    }
    nextCompleted = payload.completedQuantity;
  }

  const prevNotes = item.productionNotes ?? '';
  const nextNotes = hasNotesInput
    ? normalizeOptionalString(payload.productionNotes)
    : prevNotes;

  const quantityChanged = nextCompleted !== prevCompleted;
  const notesChanged = hasNotesInput && nextNotes !== prevNotes;

  if (!quantityChanged && !notesChanged) {
    return formatOrderResponse(order);
  }

  const now = new Date();
  item.completedQuantity = nextCompleted;
  item.productionStatus = deriveItemProductionStatus(nextCompleted, item.quantity);

  if (nextCompleted === 0) {
    item.productionStartedAt = null;
    item.productionCompletedAt = null;
  } else {
    if (!item.productionStartedAt) {
      item.productionStartedAt = now;
    }
    if (nextCompleted === item.quantity) {
      item.productionCompletedAt = item.productionCompletedAt || now;
    } else {
      item.productionCompletedAt = null;
    }
  }

  if (hasNotesInput) {
    item.productionNotes = nextNotes;
  }

  if (quantityChanged || historyNote) {
    order.productionHistory.push({
      itemId: item._id,
      previousCompletedQuantity: prevCompleted,
      updatedCompletedQuantity: nextCompleted,
      notes: historyNote,
      updatedBy: ownerId,
      updatedAt: now,
    });
  }

  await saveOrderAtomically(order);
  return formatOrderResponse(order);
};

/**
 * Retrieve fulfilment details and calculated summary for an owned order.
 */
export const getOrderFulfilmentById = async (ownerId, orderId) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const formatted = formatOrderResponse(order);
  return {
    orderId: formatted.id,
    orderNumber: formatted.orderNumber,
    status: formatted.status,
    deliveryAddress: formatted.deliveryAddress,
    fulfilment: formatted.fulfilment,
    fulfilmentSummary: formatted.fulfilmentSummary,
  };
};

/**
 * Retrieve embedded fulfilment history for an owned order.
 */
export const getOrderFulfilmentHistoryById = async (ownerId, orderId) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const formatted = formatOrderResponse(order);
  return {
    orderId: formatted.id,
    orderNumber: formatted.orderNumber,
    fulfilmentSummary: formatted.fulfilmentSummary,
    fulfilmentHistory: formatted.fulfilmentHistory,
  };
};

/**
 * Update permitted fulfilment details for an owned order according to lifecycle stage.
 */
export const updateOrderFulfilmentById = async (ownerId, orderId, payload) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);

  if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
    throw createError(
      `Cannot update fulfilment for ${order.status.toLowerCase()} orders`,
      409
    );
  }

  if (!order.fulfilment) {
    order.fulfilment = normalizeFulfilmentForResponse({});
  }

  const currentMethod = order.fulfilment.method ?? null;
  const incomingMethod =
    payload?.method !== undefined && payload?.method !== null
      ? String(payload.method).trim()
      : currentMethod;

  validateFulfilmentPayload(payload, incomingMethod);

  if (order.status === 'DISPATCHED') {
    if (payload.method !== undefined && incomingMethod !== currentMethod) {
      throw createError('Fulfilment method cannot be changed after dispatch', 409);
    }
  }

  if (order.status === 'DELIVERED' || order.status === 'PICKED_UP') {
    if (
      (payload.method !== undefined && incomingMethod !== currentMethod) ||
      payload.pickupLocation !== undefined ||
      payload.scheduledPickupDate !== undefined
    ) {
      throw createError(
        `Customer-facing fulfilment details cannot be modified while order is ${order.status}`,
        409
      );
    }
  }

  const changedFields = [];
  const previousValues = {};
  const updatedValues = {};

  const methodChanged =
    payload.method !== undefined && incomingMethod !== currentMethod;

  if (methodChanged) {
    changedFields.push('method');
    previousValues.method = currentMethod;
    updatedValues.method = incomingMethod;
    order.fulfilment.method = incomingMethod;

    const { clearedFields, prev, next } = extractMethodSpecificFieldsForReset(
      order.fulfilment,
      incomingMethod
    );
    for (const f of clearedFields) {
      changedFields.push(f);
      previousValues[f] = prev[f];
      updatedValues[f] = next[f];
    }
  }

  const applyStringField = (fieldName) => {
    if (payload[fieldName] === undefined) return;
    const nextVal = normalizeOptionalString(payload[fieldName]);
    const prevVal = order.fulfilment[fieldName] || '';
    if (nextVal !== prevVal) {
      changedFields.push(fieldName);
      previousValues[fieldName] = prevVal;
      updatedValues[fieldName] = nextVal;
      order.fulfilment[fieldName] = nextVal;
    }
  };

  applyStringField('fulfilmentNotes');
  applyStringField('courierName');
  applyStringField('trackingNumber');
  applyStringField('trackingUrl');
  applyStringField('deliveryPersonName');
  applyStringField('deliveryPersonPhone');
  applyStringField('pickupLocation');
  applyStringField('pickupInstructions');

  if (
    payload.receivedBy !== undefined &&
    order.status !== 'DELIVERED' &&
    order.status !== 'PICKED_UP'
  ) {
    throw createError(
      'receivedBy can only be set on DELIVERED or PICKED_UP orders',
      409
    );
  }
  applyStringField('receivedBy');

  if (payload.scheduledPickupDate !== undefined) {
    const nextDate = parseOptionalDate(
      payload.scheduledPickupDate,
      'scheduledPickupDate'
    );
    const prevIso = order.fulfilment.scheduledPickupDate
      ? new Date(order.fulfilment.scheduledPickupDate).toISOString()
      : null;
    const nextIso = nextDate ? nextDate.toISOString() : null;
    if (prevIso !== nextIso) {
      changedFields.push('scheduledPickupDate');
      previousValues.scheduledPickupDate = prevIso;
      updatedValues.scheduledPickupDate = nextIso;
      order.fulfilment.scheduledPickupDate = nextDate;
    }
  }

  if (
    order.status === 'AWAITING_PICKUP' &&
    order.fulfilment.method === 'CUSTOMER_PICKUP' &&
    !order.fulfilment.pickupLocation
  ) {
    throw createError(
      'pickupLocation cannot be empty while order is AWAITING_PICKUP',
      400
    );
  }

  if (changedFields.length === 0) {
    return formatOrderResponse(order);
  }

  const reason = normalizeOptionalString(payload.reason ?? payload.notes);
  const now = new Date();
  const prevStatus = order.status;

  let eventType = 'FULFILMENT_DETAILS_UPDATED';
  if (POST_DISPATCH_LOCKED_STATUSES.has(order.status)) {
    eventType = 'FULFILMENT_CORRECTED';
  } else if (methodChanged) {
    eventType = currentMethod
      ? 'FULFILMENT_METHOD_CHANGED'
      : 'FULFILMENT_METHOD_SELECTED';
  }

  const customerFacingChanged = changedFields.some((f) =>
    CUSTOMER_FACING_FULFILMENT_FIELDS.has(f)
  );

  if (customerFacingChanged) {
    order.revisionNumber = (order.revisionNumber || 1) + 1;
    order.customerRevisionNumber = order.revisionNumber;
    order.modificationHistory.push({
      revisionNumber: order.revisionNumber,
      changedFields: changedFields.map((f) => `fulfilment.${f}`),
      previousValues,
      updatedValues,
      reason: reason || 'Fulfilment agreement updated',
      modifiedBy: ownerId,
      modifiedAt: now,
    });

    order.approvalStatus = 'PENDING';
    order.approvedAt = null;
    order.approvedBy = null;
    order.approvedRevisionNumber = null;
    order.approvedCustomerRevisionNumber = null;
    order.approvalChannel = null;
    order.approvalNotes = '';

    if (order.status === 'CONFIRMED') {
      order.status = 'NEW';
    } else if (order.status === 'AWAITING_PICKUP') {
      const prodStatus = calculateOrderProductionSummary(order).productionStatus;
      order.status = prodStatus === 'COMPLETED' ? 'READY_FOR_DELIVERY' : 'IN_PROGRESS';
    }
  }

  order.fulfilmentHistory.push({
    eventType,
    previousStatus: prevStatus,
    updatedStatus: order.status,
    changedFields,
    previousValues,
    updatedValues,
    reason,
    updatedBy: ownerId,
    recordedAt: now,
  });

  await saveOrderAtomically(order);
  await safeReconcileOrderNotifications(order);
  return formatOrderResponse(order);
};

/**
 * Update the status of an order belonging to the authenticated OWNER,
 * enforcing revised lifecycle transitions, approval rules, production completion,
 * and fulfilment validation + timestamps.
 */
export const updateOrderStatusById = async (ownerId, orderId, status, options = {}) => {
  if (typeof status !== 'string' || !ORDER_STATUSES.includes(status.trim())) {
    throw createError(
      `Invalid order status "${status}". Supported values: ${ORDER_STATUSES.join(', ')}`,
      400
    );
  }
  const nextStatus = status.trim();

  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const previousStatus = order.status;
  const allowedNext = ALLOWED_STATUS_TRANSITIONS[previousStatus] || [];

  if (!allowedNext.includes(nextStatus)) {
    throw createError(
      `Invalid status transition from ${previousStatus} to ${nextStatus}`,
      400
    );
  }

  if (!order.fulfilment) {
    order.fulfilment = normalizeFulfilmentForResponse({});
  }

  const statusesRequiringApproval = new Set([
    'CONFIRMED',
    'IN_PROGRESS',
    'READY_FOR_DELIVERY',
    'DISPATCHED',
    'AWAITING_PICKUP',
    'PICKED_UP',
  ]);

  if (statusesRequiringApproval.has(nextStatus) && !isCurrentRevisionApproved(order)) {
    throw createError(
      `Current customer-facing revision (v${order.customerRevisionNumber ?? order.revisionNumber ?? 1}) must be approved before transitioning to ${nextStatus}`,
      409
    );
  }

  if (
    nextStatus === 'READY_FOR_DELIVERY' ||
    nextStatus === 'DISPATCHED' ||
    nextStatus === 'AWAITING_PICKUP'
  ) {
    const summary = calculateOrderProductionSummary(order);
    if (summary.productionStatus !== 'COMPLETED') {
      throw createError(
        `All order items must be fully produced before transitioning to ${nextStatus}`,
        409
      );
    }
  }

  const method = order.fulfilment.method;
  const now = new Date();
  const reason = normalizeOptionalString(
    options?.reason ?? options?.reopenReason ?? options?.notes
  );
  let fulfilmentEvent = null;

  if (previousStatus === 'READY_FOR_DELIVERY' && nextStatus === 'IN_PROGRESS') {
    if (!reason) {
      throw createError(
        'A reason is required to reopen a READY_FOR_DELIVERY order back to IN_PROGRESS',
        400
      );
    }
    order.revisionNumber = (order.revisionNumber || 1) + 1;
    order.modificationHistory.push({
      revisionNumber: order.revisionNumber,
      changedFields: ['status'],
      previousValues: { status: 'READY_FOR_DELIVERY' },
      updatedValues: { status: 'IN_PROGRESS' },
      reason: `Reopened order: ${reason}`,
      modifiedBy: ownerId,
      modifiedAt: now,
    });
  }

  if (previousStatus === 'AWAITING_PICKUP' && nextStatus === 'READY_FOR_DELIVERY') {
    if (!reason) {
      throw createError(
        'A reason is required to withdraw an order from AWAITING_PICKUP',
        400
      );
    }
    fulfilmentEvent = {
      eventType: 'PICKUP_WITHDRAWN',
      previousStatus,
      updatedStatus: nextStatus,
      changedFields: ['status'],
      previousValues: { status: previousStatus },
      updatedValues: { status: nextStatus },
      reason,
      updatedBy: ownerId,
      recordedAt: now,
    };
  }

  if (nextStatus === 'DISPATCHED') {
    if (method !== 'COURIER' && method !== 'LOCAL_DELIVERY') {
      throw createError(
        'Order must use COURIER or LOCAL_DELIVERY fulfilment method before dispatching',
        400
      );
    }
    if (!order.deliveryAddress || !order.deliveryAddress.addressLine1) {
      throw createError('A valid delivery address is required before dispatching', 400);
    }
    if (method === 'COURIER' && !order.fulfilment.courierName) {
      throw createError('courierName is required before dispatching a COURIER order', 400);
    }

    const rawEventDate =
      options?.eventDate ?? options?.actualDate ?? options?.dispatchedAt;
    const dispatchedAt =
      rawEventDate !== undefined && rawEventDate !== null && rawEventDate !== ''
        ? validateActualEventDate(rawEventDate, order, 'dispatchedAt')
        : now;

    order.fulfilment.dispatchedAt = dispatchedAt;
    fulfilmentEvent = {
      eventType: 'ORDER_DISPATCHED',
      previousStatus,
      updatedStatus: nextStatus,
      changedFields: ['dispatchedAt'],
      previousValues: { dispatchedAt: null },
      updatedValues: { dispatchedAt: dispatchedAt.toISOString() },
      reason,
      updatedBy: ownerId,
      recordedAt: now,
    };
  }

  if (nextStatus === 'DELIVERED') {
    const rawEventDate =
      options?.eventDate ?? options?.actualDate ?? options?.deliveredAt;
    const deliveredAt =
      rawEventDate !== undefined && rawEventDate !== null && rawEventDate !== ''
        ? validateActualEventDate(rawEventDate, order, 'deliveredAt', [
            { label: 'dispatchedAt', date: order.fulfilment.dispatchedAt },
          ])
        : now;

    order.fulfilment.deliveredAt = deliveredAt;
    if (options?.receivedBy !== undefined) {
      order.fulfilment.receivedBy = normalizeOptionalString(options.receivedBy);
    }
    fulfilmentEvent = {
      eventType: 'ORDER_DELIVERED',
      previousStatus,
      updatedStatus: nextStatus,
      changedFields: ['deliveredAt'],
      previousValues: { deliveredAt: null },
      updatedValues: {
        deliveredAt: deliveredAt.toISOString(),
        ...(order.fulfilment.receivedBy
          ? { receivedBy: order.fulfilment.receivedBy }
          : {}),
      },
      reason,
      updatedBy: ownerId,
      recordedAt: now,
    };
  }

  if (nextStatus === 'AWAITING_PICKUP') {
    if (method !== 'CUSTOMER_PICKUP') {
      throw createError(
        'Order must use CUSTOMER_PICKUP fulfilment method before transitioning to AWAITING_PICKUP',
        400
      );
    }
    if (!order.fulfilment.pickupLocation) {
      throw createError(
        'pickupLocation is required before transitioning to AWAITING_PICKUP',
        400
      );
    }

    fulfilmentEvent = {
      eventType: 'ORDER_AWAITING_PICKUP',
      previousStatus,
      updatedStatus: nextStatus,
      changedFields: ['status'],
      previousValues: { status: previousStatus },
      updatedValues: {
        status: nextStatus,
        pickupLocation: order.fulfilment.pickupLocation,
      },
      reason,
      updatedBy: ownerId,
      recordedAt: now,
    };
  }

  if (nextStatus === 'PICKED_UP') {
    if (method !== 'CUSTOMER_PICKUP') {
      throw createError(
        'Only CUSTOMER_PICKUP orders can transition to PICKED_UP',
        400
      );
    }
    const rawEventDate =
      options?.eventDate ?? options?.actualDate ?? options?.pickedUpAt;
    const pickedUpAt =
      rawEventDate !== undefined && rawEventDate !== null && rawEventDate !== ''
        ? validateActualEventDate(rawEventDate, order, 'pickedUpAt')
        : now;

    order.fulfilment.pickedUpAt = pickedUpAt;
    if (options?.receivedBy !== undefined) {
      order.fulfilment.receivedBy = normalizeOptionalString(options.receivedBy);
    }
    fulfilmentEvent = {
      eventType: 'ORDER_PICKED_UP',
      previousStatus,
      updatedStatus: nextStatus,
      changedFields: ['pickedUpAt'],
      previousValues: { pickedUpAt: null },
      updatedValues: {
        pickedUpAt: pickedUpAt.toISOString(),
        ...(order.fulfilment.receivedBy
          ? { receivedBy: order.fulfilment.receivedBy }
          : {}),
      },
      reason,
      updatedBy: ownerId,
      recordedAt: now,
    };
  }

  if (nextStatus === 'COMPLETED') {
    const rawEventDate =
      options?.eventDate ?? options?.actualDate ?? options?.completedAt;
    const fulfilledRef = order.fulfilment.deliveredAt || order.fulfilment.pickedUpAt;
    const fulfilledLabel = order.fulfilment.deliveredAt ? 'deliveredAt' : 'pickedUpAt';
    const completedAt =
      rawEventDate !== undefined && rawEventDate !== null && rawEventDate !== ''
        ? validateActualEventDate(rawEventDate, order, 'completedAt', [
            { label: fulfilledLabel, date: fulfilledRef },
          ])
        : now;

    order.fulfilment.completedAt = completedAt;
    fulfilmentEvent = {
      eventType: 'ORDER_COMPLETED',
      previousStatus,
      updatedStatus: nextStatus,
      changedFields: ['completedAt'],
      previousValues: { completedAt: null },
      updatedValues: { completedAt: completedAt.toISOString() },
      reason,
      updatedBy: ownerId,
      recordedAt: now,
    };
  }

  if (nextStatus === 'CANCELLED') {
    order.cancelledAt = now;
  }

  if (fulfilmentEvent) {
    order.fulfilmentHistory.push(fulfilmentEvent);
  }

  order.status = nextStatus;
  await saveOrderAtomically(order);
  await safeReconcileOrderNotifications(order);

  return formatOrderResponse(order);
};

/**
 * Permanently delete only NEW orders without modification, approval, production, or fulfilment history.
 */
export const deleteOrderById = async (ownerId, orderId) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);

  const hasModificationHistory =
    (order.modificationHistory && order.modificationHistory.length > 0) ||
    (order.revisionNumber || 1) > 1;
  const hasApprovalHistory =
    order.approvalHistory && order.approvalHistory.length > 0;
  const hasProductionHistory =
    order.productionHistory && order.productionHistory.length > 0;
  const hasFulfilmentHistory =
    order.fulfilmentHistory && order.fulfilmentHistory.length > 0;
  const hasFinancialData =
    (order.payments && order.payments.length > 0) ||
    (order.expenses && order.expenses.length > 0) ||
    (order.financialHistory && order.financialHistory.length > 0);

  if (
    order.status !== 'NEW' ||
    hasModificationHistory ||
    hasApprovalHistory ||
    hasProductionHistory ||
    hasFulfilmentHistory ||
    hasFinancialData
  ) {
    throw createError(
      'Only NEW orders without modification, approval, production, fulfilment, or financial history can be permanently deleted. Use cancellation instead.',
      409
    );
  }

  const storageEntriesToDelete = [
    ...(order.referenceImages || []).map((img) => ({
      storageKey: img.storageKey,
      storageDriver: img.storageDriver,
    })),
    ...(order.items || []).flatMap((item) =>
      (item.referenceImages || []).map((img) => ({
        storageKey: img.storageKey,
        storageDriver: img.storageDriver,
      }))
    ),
  ].filter((entry) => Boolean(entry.storageKey));

  await Order.deleteOne({ _id: order._id, ownerId });
  await storageAdapter.deleteFilesBestEffort(storageEntriesToDelete);
  await safeResolveAllOrderNotifications(ownerId, order._id, 'Order permanently deleted');
  return { id: order._id.toString() };
};

const applyCustomerFacingRevisionReset = (order) => {
  order.customerRevisionNumber = order.revisionNumber;
  order.approvalStatus = 'PENDING';
  order.approvedAt = null;
  order.approvedBy = null;
  order.approvedRevisionNumber = null;
  order.approvedCustomerRevisionNumber = null;
  order.approvalChannel = null;
  order.approvalNotes = '';

  if (order.status === 'CONFIRMED') {
    order.status = 'NEW';
  } else if (order.status === 'READY_FOR_DELIVERY') {
    order.status = 'IN_PROGRESS';
  } else if (order.status === 'AWAITING_PICKUP') {
    const prodStatus = calculateOrderProductionSummary(order).productionStatus;
    order.status = prodStatus === 'COMPLETED' ? 'READY_FOR_DELIVERY' : 'IN_PROGRESS';
  }
};

/**
 * Add order-level or item-level reference images to an existing order.
 */
export const addOrderReferenceImagesById = async (
  ownerId,
  orderId,
  { files = [], scope = 'ORDER', itemId = null, captions = [], reason = '' } = {}
) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);

  if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
    throw createError(`Cannot add reference images to ${order.status.toLowerCase()} orders`, 409);
  }

  if (POST_DISPATCH_LOCKED_STATUSES.has(order.status)) {
    throw createError(
      `Cannot modify reference images while order is ${order.status}`,
      409
    );
  }

  if (!Array.isArray(files) || files.length === 0) {
    throw createError('At least one reference image file is required', 400);
  }

  const normalizedScope = String(scope || 'ORDER').trim().toUpperCase();
  if (normalizedScope !== 'ORDER' && normalizedScope !== 'ITEM') {
    throw createError('Reference image scope must be ORDER or ITEM', 400);
  }

  let targetItem = null;
  if (normalizedScope === 'ITEM') {
    validateObjectId(itemId, 'order item ID');
    targetItem = (order.items || []).find((item) => item._id.toString() === String(itemId));
    if (!targetItem) {
      throw createError('Target order item not found on this order', 404);
    }
  }

  const currentImages =
    normalizedScope === 'ORDER'
      ? order.referenceImages || []
      : targetItem.referenceImages || [];
  const maxAllowed =
    normalizedScope === 'ORDER' ? MAX_ORDER_REFERENCE_IMAGES : MAX_ITEM_REFERENCE_IMAGES;

  if (currentImages.length + files.length > maxAllowed) {
    throw createError(
      `${normalizedScope === 'ORDER' ? 'Order' : 'Item'} cannot exceed ${maxAllowed} reference images (currently ${currentImages.length})`,
      400
    );
  }

  const parsedCaptions = Array.isArray(captions)
    ? captions
    : parseOptionalJsonValue(captions, typeof captions === 'string' && captions ? [captions] : []);
  const captionList = Array.isArray(parsedCaptions) ? parsedCaptions : [];

  const validatedFiles = files.map((file, idx) => ({
    ...validateReferenceImageFile(file),
    caption: sanitizeImageCaption(captionList[idx] ?? ''),
  }));

  const savedStorageEntries = [];
  const previousCount = currentImages.length;

  try {
    const newSubdocs = [];
    for (const imgFile of validatedFiles) {
      const saved = await storageAdapter.saveReferenceImage({
        ownerId,
        buffer: imgFile.buffer,
        ext: imgFile.ext,
        mimeType: imgFile.mimeType,
      });
      savedStorageEntries.push({
        storageKey: saved.storageKey,
        storageDriver: saved.storageDriver,
      });
      newSubdocs.push({
        storageDriver: saved.storageDriver,
        storageKey: saved.storageKey,
        originalFilename: imgFile.originalFilename,
        mimeType: imgFile.mimeType,
        sizeBytes: saved.sizeBytes,
        caption: imgFile.caption,
        uploadedBy: ownerId,
        uploadedAt: new Date(),
      });
    }

    if (normalizedScope === 'ORDER') {
      order.referenceImages.push(...newSubdocs);
    } else {
      targetItem.referenceImages.push(...newSubdocs);
    }

    order.revisionNumber = (order.revisionNumber || 1) + 1;
    order.modificationHistory.push({
      revisionNumber: order.revisionNumber,
      changedFields: ['referenceImages'],
      previousValues: {
        referenceImages: {
          scope: normalizedScope,
          ...(targetItem ? { itemId: targetItem._id.toString() } : {}),
          count: previousCount,
        },
      },
      updatedValues: {
        referenceImages: {
          scope: normalizedScope,
          ...(targetItem ? { itemId: targetItem._id.toString() } : {}),
          count: previousCount + newSubdocs.length,
          addedFilenames: newSubdocs.map((d) => d.originalFilename),
        },
      },
      reason:
        normalizeOptionalString(reason) ||
        `Added ${newSubdocs.length} ${normalizedScope.toLowerCase()} reference image(s)`,
      modifiedBy: ownerId,
      modifiedAt: new Date(),
    });

    applyCustomerFacingRevisionReset(order);
    await saveOrderAtomically(order);
  } catch (err) {
    await storageAdapter.deleteFilesBestEffort(savedStorageEntries);
    throw err;
  }

  await safeReconcileOrderNotifications(order);
  return formatOrderResponse(order);
};

/**
 * Remove a reference image from an order or one of its items.
 */
export const removeOrderReferenceImageById = async (
  ownerId,
  orderId,
  imageId,
  reason = ''
) => {
  validateObjectId(imageId, 'reference image ID');
  const order = await findOwnedOrderOrFail(ownerId, orderId);

  if (order.status === 'COMPLETED' || order.status === 'CANCELLED') {
    throw createError(`Cannot remove reference images from ${order.status.toLowerCase()} orders`, 409);
  }

  if (POST_DISPATCH_LOCKED_STATUSES.has(order.status)) {
    throw createError(
      `Cannot modify reference images while order is ${order.status}`,
      409
    );
  }

  let removedImage = null;
  let scope = 'ORDER';
  let targetItemId = null;

  const orderImgIdx = (order.referenceImages || []).findIndex(
    (img) => img._id.toString() === String(imageId)
  );
  if (orderImgIdx !== -1) {
    removedImage = order.referenceImages[orderImgIdx];
    order.referenceImages.splice(orderImgIdx, 1);
  } else {
    for (const item of order.items || []) {
      const idx = (item.referenceImages || []).findIndex(
        (img) => img._id.toString() === String(imageId)
      );
      if (idx !== -1) {
        scope = 'ITEM';
        targetItemId = item._id.toString();
        removedImage = item.referenceImages[idx];
        item.referenceImages.splice(idx, 1);
        break;
      }
    }
  }

  if (!removedImage) {
    throw createError('Reference image not found on this order', 404);
  }

  order.revisionNumber = (order.revisionNumber || 1) + 1;
  order.modificationHistory.push({
    revisionNumber: order.revisionNumber,
    changedFields: ['referenceImages'],
    previousValues: {
      referenceImages: {
        scope,
        ...(targetItemId ? { itemId: targetItemId } : {}),
        removedImageId: String(imageId),
        removedFilename: removedImage.originalFilename,
      },
    },
    updatedValues: {
      referenceImages: {
        scope,
        ...(targetItemId ? { itemId: targetItemId } : {}),
        removed: true,
      },
    },
    reason:
      normalizeOptionalString(reason) ||
      `Removed ${scope.toLowerCase()} reference image (${removedImage.originalFilename})`,
    modifiedBy: ownerId,
    modifiedAt: new Date(),
  });

  applyCustomerFacingRevisionReset(order);
  await saveOrderAtomically(order);

  // Delete stored file only after MongoDB reference removal succeeds
  try {
    await storageAdapter.deleteFile(removedImage.storageKey, removedImage.storageDriver);
  } catch (err) {
    console.error(`Failed to delete reference image file ${removedImage.storageKey}: ${err.message}`);
  }

  await safeReconcileOrderNotifications(order);
  return formatOrderResponse(order);
};

/**
 * Retrieve authorized reference image file bytes for an owned order.
 */
export const getOrderReferenceImageFileById = async (ownerId, orderId, imageId) => {
  validateObjectId(imageId, 'reference image ID');
  const order = await findOwnedOrderOrFail(ownerId, orderId);

  let foundImage = (order.referenceImages || []).find(
    (img) => img._id.toString() === String(imageId)
  );

  if (!foundImage) {
    for (const item of order.items || []) {
      const match = (item.referenceImages || []).find(
        (img) => img._id.toString() === String(imageId)
      );
      if (match) {
        foundImage = match;
        break;
      }
    }
  }

  if (!foundImage) {
    throw createError('Reference image not found on this order', 404);
  }

  try {
    const buffer = await storageAdapter.readFileBuffer(
      foundImage.storageKey,
      foundImage.storageDriver
    );
    return {
      buffer,
      mimeType: foundImage.mimeType,
      originalFilename: foundImage.originalFilename || 'reference-image',
    };
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      throw createError('Stored reference image file could not be found', 404);
    }
    throw error;
  }
};
