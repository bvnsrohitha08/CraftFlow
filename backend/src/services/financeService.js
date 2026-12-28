import mongoose from 'mongoose';
import Order, {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  PAYMENT_TYPES,
} from '../models/Order.js';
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
import {
  calculateOrderProductionSummary,
  createError,
  findOwnedOrderOrFail,
  formatOrderResponse,
  normalizeOptionalString,
  parseOptionalDate,
  saveOrderAtomically,
  validateObjectId,
} from './orderService.js';
import { reconcileOrderNotifications } from './notificationService.js';

const safeReconcileOrderNotifications = async (order) => {
  try {
    await reconcileOrderNotifications(order);
  } catch (error) {
    console.error(`Notification reconciliation failed for order ${order?._id}: ${error.message}`);
  }
};

const POST_DISPATCH_LOCKED_STATUSES = new Set([
  'DISPATCHED',
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
]);

const validateNonFutureDate = (rawDate, fieldLabel) => {
  if (
    rawDate === undefined ||
    rawDate === null ||
    rawDate === '' ||
    (typeof rawDate !== 'string' && !(rawDate instanceof Date)) ||
    Number.isNaN(Date.parse(rawDate))
  ) {
    throw createError(`${fieldLabel} must be a valid date`, 400);
  }
  const parsed = new Date(rawDate);
  if (parsed.getTime() > Date.now()) {
    throw createError(`${fieldLabel} cannot be in the future`, 400);
  }
  return parsed;
};

const normalizeIdempotencyKey = (rawKey) => {
  if (rawKey === undefined || rawKey === null) return null;
  if (typeof rawKey !== 'string' || !rawKey.trim()) {
    throw createError('idempotencyKey must be a non-empty string', 400);
  }
  return rawKey.trim();
};

const buildPaymentFingerprint = ({
  amountPaise,
  paymentDate,
  paymentMethod,
  paymentType,
  transactionReference,
  notes,
}) =>
  JSON.stringify({
    amountPaise,
    paymentDate: new Date(paymentDate).toISOString(),
    paymentMethod,
    paymentType,
    transactionReference: transactionReference || '',
    notes: notes || '',
  });

const buildExpenseFingerprint = ({
  category,
  description,
  amountPaise,
  expenseDate,
  notes,
}) =>
  JSON.stringify({
    category,
    description,
    amountPaise,
    expenseDate: new Date(expenseDate).toISOString(),
    notes: notes || '',
  });

/**
 * Retrieve complete financial view for an owned order.
 */
export const getOrderFinanceById = async (ownerId, orderId, options = {}) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const formatted = formatOrderResponse(order, options);
  const finance = calculateOrderFinanceSummary(formatted, options);

  return {
    orderId: formatted.id,
    orderNumber: formatted.orderNumber,
    status: formatted.status,
    pricing: formatted.pricing,
    itemPricing: finance.pricing.items,
    paymentSummary: finance.paymentSummary,
    expenseSummary: finance.expenseSummary,
    profitability: finance.profitability,
    paymentDeadlineSummary: finance.paymentDeadlineSummary,
  };
};

/**
 * Update order item prices, delivery charges, discount, paymentDueDate, or financialNotes.
 */
export const updateOrderPricingById = async (ownerId, orderId, payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid pricing payload', 400);
  }

  const forbiddenCalculated = [
    'subtotal',
    'subtotalPaise',
    'finalOrderAmount',
    'finalOrderAmountPaise',
    'totalReceived',
    'pendingBalance',
    'overpaidAmount',
    'paymentStatus',
    'pricingStatus',
  ];
  for (const field of forbiddenCalculated) {
    if (payload[field] !== undefined) {
      throw createError(`Calculated field "${field}" cannot be overridden directly`, 400);
    }
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);

  if (!order.pricing) {
    order.pricing = {
      currency: 'INR',
      deliveryChargesPaise: 0,
      discountPaise: 0,
      paymentDueDate: null,
      financialNotes: '',
    };
  }

  const hasCustomerFacingInput =
    payload.itemPrices !== undefined ||
    payload.items !== undefined ||
    payload.deliveryCharges !== undefined ||
    payload.deliveryChargesPaise !== undefined ||
    payload.discount !== undefined ||
    payload.discountPaise !== undefined ||
    payload.paymentDueDate !== undefined ||
    payload.currency !== undefined;

  if (POST_DISPATCH_LOCKED_STATUSES.has(order.status) && hasCustomerFacingInput) {
    throw createError(
      `Cannot modify agreed pricing while order is ${order.status}`,
      409
    );
  }

  if (order.status === 'CANCELLED' && payload.financialNotes !== undefined) {
    // Allow internal financial notes on non-cancelled or cancelled? Keep terminal protection for unrelated edits or allow internal financialNotes?
    // Section 12: "Ensure financial corrections cannot bypass terminal order protections for unrelated fields."
    // Blocking pricing updates on COMPLETED/CANCELLED cleanly protects terminal orders.
    throw createError('Cannot update pricing on a cancelled order', 409);
  }

  const prevPricing = validateOrderPricingTotals(order);
  const changedFields = [];
  const previousValues = {};
  const updatedValues = {};

  if (payload.currency !== undefined) {
    const nextCurrency = validateCurrency(payload.currency);
    if (nextCurrency !== (order.pricing.currency || 'INR')) {
      changedFields.push('currency');
      previousValues.currency = order.pricing.currency;
      updatedValues.currency = nextCurrency;
      order.pricing.currency = nextCurrency;
    }
  }

  const itemPriceUpdates = payload.itemPrices ?? payload.items;
  if (itemPriceUpdates !== undefined) {
    if (!Array.isArray(itemPriceUpdates)) {
      throw createError('itemPrices must be an array', 400);
    }
    const itemMap = new Map(order.items.map((item) => [item._id.toString(), item]));
    const seenIds = new Set();
    const prevItemsPricing = [];
    const nextItemsPricing = [];

    for (const entry of itemPriceUpdates) {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw createError('Each item price entry must be an object', 400);
      }
      const rawId = entry.itemId ?? entry.id ?? entry._id;
      validateObjectId(rawId, 'item ID');
      const idStr = String(rawId);
      if (seenIds.has(idStr)) {
        throw createError(`Duplicate item ID "${idStr}" in itemPrices`, 400);
      }
      seenIds.add(idStr);

      const targetItem = itemMap.get(idStr);
      if (!targetItem) {
        throw createError(`Order item "${idStr}" not found`, 404);
      }

      const prevPaise = resolveItemUnitPricePaise(targetItem);
      const nextPaise = resolveMonetaryInputToPaise(
        { rupees: entry.unitPrice, paise: entry.unitPricePaise },
        `item ${idStr} unitPrice`,
        { allowZero: true, allowNull: true }
      );

      if (prevPaise !== nextPaise) {
        prevItemsPricing.push({ itemId: idStr, unitPricePaise: prevPaise });
        nextItemsPricing.push({ itemId: idStr, unitPricePaise: nextPaise });
        targetItem.unitPricePaise = nextPaise;
        targetItem.unitPrice = paiseToRupees(nextPaise);
      }
    }

    if (nextItemsPricing.length > 0) {
      changedFields.push('itemPrices');
      previousValues.itemPrices = prevItemsPricing;
      updatedValues.itemPrices = nextItemsPricing;
    }
  }

  if (
    payload.deliveryCharges !== undefined ||
    payload.deliveryChargesPaise !== undefined
  ) {
    const nextDeliveryPaise = resolveMonetaryInputToPaise(
      { rupees: payload.deliveryCharges, paise: payload.deliveryChargesPaise },
      'deliveryCharges',
      { allowZero: true }
    );
    const prevDeliveryPaise = order.pricing.deliveryChargesPaise ?? 0;
    if (nextDeliveryPaise !== prevDeliveryPaise) {
      changedFields.push('deliveryCharges');
      previousValues.deliveryChargesPaise = prevDeliveryPaise;
      updatedValues.deliveryChargesPaise = nextDeliveryPaise;
      order.pricing.deliveryChargesPaise = nextDeliveryPaise;
    }
  }

  if (payload.discount !== undefined || payload.discountPaise !== undefined) {
    const nextDiscountPaise = resolveMonetaryInputToPaise(
      { rupees: payload.discount, paise: payload.discountPaise },
      'discount',
      { allowZero: true }
    );
    const prevDiscountPaise = order.pricing.discountPaise ?? 0;
    if (nextDiscountPaise !== prevDiscountPaise) {
      changedFields.push('discount');
      previousValues.discountPaise = prevDiscountPaise;
      updatedValues.discountPaise = nextDiscountPaise;
      order.pricing.discountPaise = nextDiscountPaise;
    }
  }

  if (payload.paymentDueDate !== undefined) {
    const nextDue = parseOptionalDate(payload.paymentDueDate, 'paymentDueDate');
    const prevIso = order.pricing.paymentDueDate
      ? new Date(order.pricing.paymentDueDate).toISOString()
      : null;
    const nextIso = nextDue ? nextDue.toISOString() : null;
    if (prevIso !== nextIso) {
      changedFields.push('paymentDueDate');
      previousValues.paymentDueDate = prevIso;
      updatedValues.paymentDueDate = nextIso;
      order.pricing.paymentDueDate = nextDue;
    }
  }

  if (payload.financialNotes !== undefined) {
    const nextNotes = normalizeOptionalString(payload.financialNotes);
    const prevNotes = order.pricing.financialNotes || '';
    if (nextNotes !== prevNotes) {
      changedFields.push('financialNotes');
      previousValues.financialNotes = prevNotes;
      updatedValues.financialNotes = nextNotes;
      order.pricing.financialNotes = nextNotes;
    }
  }

  // Validate total invariants (discount <= subtotal + deliveryCharges, finalOrderAmount >= 0)
  const nextPricing = validateOrderPricingTotals(order);

  if (changedFields.length === 0) {
    return formatOrderResponse(order);
  }

  const reason = normalizeOptionalString(payload.reason ?? payload.notes);
  const now = new Date();

  const customerFacingChanged = changedFields.some(
    (f) => f !== 'financialNotes'
  );

  if (customerFacingChanged) {
    order.revisionNumber = (order.revisionNumber || 1) + 1;
    order.customerRevisionNumber = order.revisionNumber;
    order.modificationHistory.push({
      revisionNumber: order.revisionNumber,
      changedFields: changedFields
        .filter((f) => f !== 'financialNotes')
        .map((f) => `pricing.${f}`),
      previousValues,
      updatedValues,
      reason: reason || 'Order pricing updated',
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

    order.financialHistory.push({
      eventType: 'PRICING_UPDATED',
      recordId: null,
      previousValues: {
        ...previousValues,
        pricingStatus: prevPricing.pricingStatus,
        finalOrderAmountPaise: prevPricing.finalOrderAmountPaise,
      },
      updatedValues: {
        ...updatedValues,
        pricingStatus: nextPricing.pricingStatus,
        finalOrderAmountPaise: nextPricing.finalOrderAmountPaise,
      },
      reason,
      actorId: ownerId,
      timestamp: now,
    });
  } else {
    order.financialHistory.push({
      eventType: 'FINANCIAL_NOTES_UPDATED',
      recordId: null,
      previousValues,
      updatedValues,
      reason,
      actorId: ownerId,
      timestamp: now,
    });
  }

  await saveOrderAtomically(order);
  await safeReconcileOrderNotifications(order);
  return formatOrderResponse(order);
};

/**
 * Retrieve payment records for an owned order.
 */
export const getOrderPaymentsById = async (ownerId, orderId, options = {}) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const formatted = formatOrderResponse(order, options);
  return {
    orderId: formatted.id,
    orderNumber: formatted.orderNumber,
    paymentSummary: formatted.financeSummary.paymentSummary,
    paymentDeadlineSummary: formatted.financeSummary.paymentDeadlineSummary,
    payments: formatted.payments,
  };
};

/**
 * Record a new payment against a priced, non-cancelled order with optional idempotency key.
 */
export const recordOrderPaymentById = async (ownerId, orderId, payload, headerIdempotencyKey = null) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid payment payload', 400);
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);

  const idempotencyKey = normalizeIdempotencyKey(
    payload.idempotencyKey !== undefined ? payload.idempotencyKey : headerIdempotencyKey
  );

  const amountPaise = resolveMonetaryInputToPaise(
    { rupees: payload.amount, paise: payload.amountPaise },
    'payment amount',
    { allowZero: false }
  );

  const paymentDate = validateNonFutureDate(payload.paymentDate, 'paymentDate');

  if (
    typeof payload.paymentMethod !== 'string' ||
    !PAYMENT_METHODS.includes(payload.paymentMethod.trim())
  ) {
    throw createError(
      `Invalid paymentMethod "${payload.paymentMethod}". Supported methods: ${PAYMENT_METHODS.join(', ')}`,
      400
    );
  }
  const paymentMethod = payload.paymentMethod.trim();

  if (
    typeof payload.paymentType !== 'string' ||
    !PAYMENT_TYPES.includes(payload.paymentType.trim())
  ) {
    throw createError(
      `Invalid paymentType "${payload.paymentType}". Supported types: ${PAYMENT_TYPES.join(', ')}`,
      400
    );
  }
  const paymentType = payload.paymentType.trim();

  const transactionReference = normalizeOptionalString(payload.transactionReference);
  const notes = normalizeOptionalString(payload.notes);

  const fingerprint = buildPaymentFingerprint({
    amountPaise,
    paymentDate,
    paymentMethod,
    paymentType,
    transactionReference,
    notes,
  });

  if (idempotencyKey) {
    const existing = (order.payments || []).find(
      (p) => p.idempotencyKey === idempotencyKey
    );
    if (existing) {
      const existingFingerprint = buildPaymentFingerprint(existing);
      if (existingFingerprint !== fingerprint) {
        throw createError(
          'Idempotency key already used with different payment details',
          409
        );
      }
      return {
        order: formatOrderResponse(order),
        payment: formatPaymentForResponse(existing),
        idempotentReplay: true,
      };
    }
  }

  if (order.status === 'CANCELLED') {
    throw createError('Cannot record new payments for a cancelled order', 409);
  }

  const { paymentSummary } = calculateOrderFinanceSummary(order);

  if (paymentSummary.pricingStatus !== 'PRICED') {
    throw createError(
      'Complete order pricing is required before recording payments',
      409
    );
  }

  if (amountPaise > paymentSummary.pendingBalancePaise) {
    throw createError(
      `Payment amount (${paiseToRupees(amountPaise)}) exceeds pending balance (${paymentSummary.pendingBalance})`,
      409
    );
  }

  const now = new Date();
  const paymentId = new mongoose.Types.ObjectId();

  order.payments.push({
    _id: paymentId,
    amountPaise,
    paymentDate,
    paymentMethod,
    paymentType,
    transactionReference,
    notes,
    idempotencyKey,
    recordedBy: ownerId,
    recordedAt: now,
    status: 'ACTIVE',
  });

  order.financialHistory.push({
    eventType: 'PAYMENT_RECORDED',
    recordId: paymentId,
    previousValues: {
      totalReceivedPaise: paymentSummary.totalReceivedPaise,
      paymentStatus: paymentSummary.paymentStatus,
    },
    updatedValues: {
      amountPaise,
      paymentMethod,
      paymentType,
      paymentDate: paymentDate.toISOString(),
    },
    reason: notes,
    actorId: ownerId,
    timestamp: now,
  });

  try {
    await saveOrderAtomically(order);
  } catch (err) {
    if (err.statusCode === 409 && idempotencyKey) {
      const reloaded = await Order.findOne({ _id: orderId, ownerId });
      const existing = reloaded?.payments?.find(
        (p) => p.idempotencyKey === idempotencyKey
      );
      if (existing) {
        if (buildPaymentFingerprint(existing) !== fingerprint) {
          throw createError(
            'Idempotency key already used with different payment details',
            409
          );
        }
        return {
          order: formatOrderResponse(reloaded),
          payment: formatPaymentForResponse(existing),
          idempotentReplay: true,
        };
      }
    }
    throw err;
  }

  await safeReconcileOrderNotifications(order);
  const formattedOrder = formatOrderResponse(order);
  const createdPayment = formattedOrder.payments.find(
    (p) => p.id === paymentId.toString()
  );

  return {
    order: formattedOrder,
    payment: createdPayment,
    idempotentReplay: false,
  };
};

/**
 * Void an existing active payment with a mandatory reason while preserving the record.
 */
export const voidOrderPaymentById = async (ownerId, orderId, paymentId, payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid void payload', 400);
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);
  validateObjectId(paymentId, 'payment ID');

  const payment = (order.payments || []).find(
    (p) => p._id.toString() === String(paymentId)
  );
  if (!payment) {
    throw createError('Payment record not found', 404);
  }

  const reason = normalizeOptionalString(payload.reason ?? payload.voidReason);
  if (!reason) {
    throw createError('A reason is required to void a payment record', 400);
  }

  if (payment.status === 'VOIDED') {
    throw createError('Payment record is already voided', 409);
  }

  const now = new Date();
  payment.status = 'VOIDED';
  payment.voidedBy = ownerId;
  payment.voidedAt = now;
  payment.voidReason = reason;

  order.financialHistory.push({
    eventType: 'PAYMENT_VOIDED',
    recordId: payment._id,
    previousValues: { status: 'ACTIVE', amountPaise: payment.amountPaise },
    updatedValues: { status: 'VOIDED' },
    reason,
    actorId: ownerId,
    timestamp: now,
  });

  await saveOrderAtomically(order);
  await safeReconcileOrderNotifications(order);
  const formattedOrder = formatOrderResponse(order);
  const voidedPayment = formattedOrder.payments.find(
    (p) => p.id === payment._id.toString()
  );

  return { order: formattedOrder, payment: voidedPayment };
};

/**
 * Retrieve expense records and summary for an owned order.
 */
export const getOrderExpensesById = async (ownerId, orderId, options = {}) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const formatted = formatOrderResponse(order, options);
  return {
    orderId: formatted.id,
    orderNumber: formatted.orderNumber,
    expenseSummary: formatted.financeSummary.expenseSummary,
    profitability: formatted.financeSummary.profitability,
    expenses: formatted.expenses,
  };
};

/**
 * Record a new expense against an owned order with optional idempotency key.
 */
export const recordOrderExpenseById = async (
  ownerId,
  orderId,
  payload,
  headerIdempotencyKey = null
) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid expense payload', 400);
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);

  const idempotencyKey = normalizeIdempotencyKey(
    payload.idempotencyKey !== undefined ? payload.idempotencyKey : headerIdempotencyKey
  );

  if (
    typeof payload.category !== 'string' ||
    !EXPENSE_CATEGORIES.includes(payload.category.trim())
  ) {
    throw createError(
      `Invalid expense category "${payload.category}". Supported categories: ${EXPENSE_CATEGORIES.join(', ')}`,
      400
    );
  }
  const category = payload.category.trim();

  if (
    payload.description === undefined ||
    payload.description === null ||
    typeof payload.description !== 'string' ||
    !payload.description.trim()
  ) {
    throw createError('Expense description is required', 400);
  }
  const description = payload.description.trim();

  const amountPaise = resolveMonetaryInputToPaise(
    { rupees: payload.amount, paise: payload.amountPaise },
    'expense amount',
    { allowZero: false }
  );

  const expenseDate = validateNonFutureDate(payload.expenseDate, 'expenseDate');
  const notes = normalizeOptionalString(payload.notes);

  const fingerprint = buildExpenseFingerprint({
    category,
    description,
    amountPaise,
    expenseDate,
    notes,
  });

  if (idempotencyKey) {
    const existing = (order.expenses || []).find(
      (e) => e.idempotencyKey === idempotencyKey
    );
    if (existing) {
      const existingFingerprint = buildExpenseFingerprint(existing);
      if (existingFingerprint !== fingerprint) {
        throw createError(
          'Idempotency key already used with different expense details',
          409
        );
      }
      return {
        order: formatOrderResponse(order),
        expense: formatExpenseForResponse(existing),
        idempotentReplay: true,
      };
    }
  }

  const now = new Date();
  const expenseId = new mongoose.Types.ObjectId();

  order.expenses.push({
    _id: expenseId,
    category,
    description,
    amountPaise,
    expenseDate,
    notes,
    idempotencyKey,
    recordedBy: ownerId,
    recordedAt: now,
    status: 'ACTIVE',
  });

  order.financialHistory.push({
    eventType: 'EXPENSE_RECORDED',
    recordId: expenseId,
    previousValues: {},
    updatedValues: {
      category,
      description,
      amountPaise,
      expenseDate: expenseDate.toISOString(),
    },
    reason: notes,
    actorId: ownerId,
    timestamp: now,
  });

  try {
    await saveOrderAtomically(order);
  } catch (err) {
    if (err.statusCode === 409 && idempotencyKey) {
      const reloaded = await Order.findOne({ _id: orderId, ownerId });
      const existing = reloaded?.expenses?.find(
        (e) => e.idempotencyKey === idempotencyKey
      );
      if (existing) {
        if (buildExpenseFingerprint(existing) !== fingerprint) {
          throw createError(
            'Idempotency key already used with different expense details',
            409
          );
        }
        return {
          order: formatOrderResponse(reloaded),
          expense: formatExpenseForResponse(existing),
          idempotentReplay: true,
        };
      }
    }
    throw err;
  }

  const formattedOrder = formatOrderResponse(order);
  const createdExpense = formattedOrder.expenses.find(
    (e) => e.id === expenseId.toString()
  );

  return {
    order: formattedOrder,
    expense: createdExpense,
    idempotentReplay: false,
  };
};

/**
 * Void an existing active expense with a mandatory reason while preserving the record.
 */
export const voidOrderExpenseById = async (ownerId, orderId, expenseId, payload) => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError('Invalid void payload', 400);
  }

  const order = await findOwnedOrderOrFail(ownerId, orderId);
  validateObjectId(expenseId, 'expense ID');

  const expense = (order.expenses || []).find(
    (e) => e._id.toString() === String(expenseId)
  );
  if (!expense) {
    throw createError('Expense record not found', 404);
  }

  const reason = normalizeOptionalString(payload.reason ?? payload.voidReason);
  if (!reason) {
    throw createError('A reason is required to void an expense record', 400);
  }

  if (expense.status === 'VOIDED') {
    throw createError('Expense record is already voided', 409);
  }

  const now = new Date();
  expense.status = 'VOIDED';
  expense.voidedBy = ownerId;
  expense.voidedAt = now;
  expense.voidReason = reason;

  order.financialHistory.push({
    eventType: 'EXPENSE_VOIDED',
    recordId: expense._id,
    previousValues: { status: 'ACTIVE', amountPaise: expense.amountPaise },
    updatedValues: { status: 'VOIDED' },
    reason,
    actorId: ownerId,
    timestamp: now,
  });

  await saveOrderAtomically(order);
  const formattedOrder = formatOrderResponse(order);
  const voidedExpense = formattedOrder.expenses.find(
    (e) => e.id === expense._id.toString()
  );

  return { order: formattedOrder, expense: voidedExpense };
};

/**
 * Retrieve embedded financial history for an owned order.
 */
export const getOrderFinancialHistoryById = async (ownerId, orderId, options = {}) => {
  const order = await findOwnedOrderOrFail(ownerId, orderId);
  const formatted = formatOrderResponse(order, options);
  return {
    orderId: formatted.id,
    orderNumber: formatted.orderNumber,
    financeSummary: formatted.financeSummary,
    financialHistory: formatted.financialHistory,
  };
};
