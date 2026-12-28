import { EXPENSE_CATEGORIES } from '../models/Order.js';
import {
  DEFAULT_CURRENCY,
  paiseToRupees,
  resolveItemUnitPricePaise,
} from './money.js';
import { calculatePaymentDeadlineSummary } from './deadline.js';

/**
 * Format an embedded payment record for API responses with both INR rupees and integer paise.
 */
export const formatPaymentForResponse = (payment) => {
  const plain = typeof payment.toJSON === 'function' ? payment.toJSON() : { ...payment };
  const id = plain.id ? String(plain.id) : plain._id?.toString();
  return {
    id,
    amount: paiseToRupees(plain.amountPaise),
    amountPaise: plain.amountPaise,
    paymentDate: plain.paymentDate ? new Date(plain.paymentDate).toISOString() : null,
    paymentMethod: plain.paymentMethod,
    paymentType: plain.paymentType,
    transactionReference: plain.transactionReference || '',
    notes: plain.notes || '',
    idempotencyKey: plain.idempotencyKey || null,
    recordedBy: plain.recordedBy ? String(plain.recordedBy) : null,
    recordedAt: plain.recordedAt ? new Date(plain.recordedAt).toISOString() : null,
    status: plain.status || 'ACTIVE',
    voidedBy: plain.voidedBy ? String(plain.voidedBy) : null,
    voidedAt: plain.voidedAt ? new Date(plain.voidedAt).toISOString() : null,
    voidReason: plain.voidReason || '',
  };
};

/**
 * Format an embedded expense record for API responses with both INR rupees and integer paise.
 */
export const formatExpenseForResponse = (expense) => {
  const plain = typeof expense.toJSON === 'function' ? expense.toJSON() : { ...expense };
  const id = plain.id ? String(plain.id) : plain._id?.toString();
  return {
    id,
    category: plain.category,
    description: plain.description,
    amount: paiseToRupees(plain.amountPaise),
    amountPaise: plain.amountPaise,
    expenseDate: plain.expenseDate ? new Date(plain.expenseDate).toISOString() : null,
    notes: plain.notes || '',
    idempotencyKey: plain.idempotencyKey || null,
    recordedBy: plain.recordedBy ? String(plain.recordedBy) : null,
    recordedAt: plain.recordedAt ? new Date(plain.recordedAt).toISOString() : null,
    status: plain.status || 'ACTIVE',
    voidedBy: plain.voidedBy ? String(plain.voidedBy) : null,
    voidedAt: plain.voidedAt ? new Date(plain.voidedAt).toISOString() : null,
    voidReason: plain.voidReason || '',
  };
};

/**
 * Compute item and order pricing status and totals in integer paise.
 */
export const calculateOrderPricingDetails = (order) => {
  const items = order?.items || [];
  const pricing = order?.pricing || {};
  const currency = pricing.currency || DEFAULT_CURRENCY;
  const deliveryChargesPaise = pricing.deliveryChargesPaise ?? 0;
  const discountPaise = pricing.discountPaise ?? 0;
  const paymentDueDate = pricing.paymentDueDate
    ? new Date(pricing.paymentDueDate).toISOString()
    : null;
  const financialNotes = pricing.financialNotes || '';

  let pricedItemCount = 0;
  let knownSubtotalPaise = 0;

  const pricedItems = items.map((item) => {
    const unitPricePaise = resolveItemUnitPricePaise(item);
    const qty = Number(item.quantity) || 0;
    const itemTotalPaise = unitPricePaise !== null ? qty * unitPricePaise : null;

    if (unitPricePaise !== null) {
      pricedItemCount += 1;
      knownSubtotalPaise += itemTotalPaise;
    }

    return {
      itemId: item.id || item._id?.toString(),
      itemNumber: item.itemNumber,
      quantity: qty,
      unitPrice: paiseToRupees(unitPricePaise),
      unitPricePaise,
      itemTotal: paiseToRupees(itemTotalPaise),
      itemTotalPaise,
    };
  });

  const totalItems = items.length;
  let pricingStatus = 'UNPRICED';
  if (totalItems > 0 && pricedItemCount === totalItems) {
    pricingStatus = 'PRICED';
  } else if (pricedItemCount > 0) {
    pricingStatus = 'PARTIALLY_PRICED';
  }

  const isComplete = pricingStatus === 'PRICED';
  const subtotalPaise = isComplete ? knownSubtotalPaise : null;
  const finalOrderAmountPaise = isComplete
    ? subtotalPaise + deliveryChargesPaise - discountPaise
    : null;

  return {
    currency,
    pricingStatus,
    pricedItemCount,
    totalItems,
    knownSubtotalPaise,
    subtotalPaise,
    subtotal: paiseToRupees(subtotalPaise),
    deliveryChargesPaise,
    deliveryCharges: paiseToRupees(deliveryChargesPaise),
    discountPaise,
    discount: paiseToRupees(discountPaise),
    finalOrderAmountPaise,
    finalOrderAmount: paiseToRupees(finalOrderAmountPaise),
    paymentDueDate,
    financialNotes,
    items: pricedItems,
  };
};

/**
 * Validate that discount does not exceed subtotal + delivery charges and finalOrderAmount >= 0.
 */
export const validateOrderPricingTotals = (order) => {
  const details = calculateOrderPricingDetails(order);

  if (details.pricingStatus === 'PRICED') {
    const maxAllowed = details.subtotalPaise + details.deliveryChargesPaise;
    if (details.discountPaise > maxAllowed) {
      const error = new Error(
        `Discount (${paiseToRupees(details.discountPaise)}) cannot exceed subtotal plus delivery charges (${paiseToRupees(maxAllowed)})`
      );
      error.statusCode = 400;
      throw error;
    }
    if (details.finalOrderAmountPaise < 0) {
      const error = new Error('Final order amount cannot be negative');
      error.statusCode = 400;
      throw error;
    }
  } else if (details.discountPaise > 0) {
    const maxKnown = details.knownSubtotalPaise + details.deliveryChargesPaise;
    if (details.discountPaise > maxKnown) {
      const error = new Error(
        'Discount cannot exceed known item totals plus delivery charges'
      );
      error.statusCode = 400;
      throw error;
    }
  }

  return details;
};

/**
 * Compute full payment summary, expense summary, profitability, and payment deadline readiness.
 */
export const calculateOrderFinanceSummary = (order, { now = new Date(), timeZone } = {}) => {
  const pricing = calculateOrderPricingDetails(order);
  const isCancelled = order?.status === 'CANCELLED';

  const activePayments = (order?.payments || []).filter(
    (p) => (p.status || 'ACTIVE') === 'ACTIVE'
  );
  const totalReceivedPaise = activePayments.reduce(
    (sum, p) => sum + (p.amountPaise || 0),
    0
  );

  const activeExpenses = (order?.expenses || []).filter(
    (e) => (e.status || 'ACTIVE') === 'ACTIVE'
  );
  const expensesByCategoryPaise = {};
  for (const cat of EXPENSE_CATEGORIES) {
    expensesByCategoryPaise[cat] = 0;
  }
  let totalExpensesPaise = 0;
  for (const exp of activeExpenses) {
    const amt = exp.amountPaise || 0;
    totalExpensesPaise += amt;
    if (expensesByCategoryPaise[exp.category] !== undefined) {
      expensesByCategoryPaise[exp.category] += amt;
    }
  }
  const expensesByCategory = {};
  for (const cat of EXPENSE_CATEGORIES) {
    expensesByCategory[cat] = paiseToRupees(expensesByCategoryPaise[cat]);
  }

  let paymentStatus = 'UNPRICED';
  let pendingBalancePaise = null;
  let overpaidAmountPaise = null;
  let paymentProgressPercentage = null;
  let retainedCustomerFundsPaise = 0;

  if (pricing.pricingStatus === 'PRICED') {
    const finalAmt = pricing.finalOrderAmountPaise;
    if (finalAmt === 0) {
      paymentStatus = totalReceivedPaise === 0 ? 'PAID' : 'OVERPAID';
    } else if (totalReceivedPaise === 0) {
      paymentStatus = 'UNPAID';
    } else if (totalReceivedPaise < finalAmt) {
      paymentStatus = 'PARTIALLY_PAID';
    } else if (totalReceivedPaise === finalAmt) {
      paymentStatus = 'PAID';
    } else {
      paymentStatus = 'OVERPAID';
    }

    if (isCancelled) {
      // Cancelled order balances are not collectible pending payments
      pendingBalancePaise = 0;
      overpaidAmountPaise = 0;
      retainedCustomerFundsPaise = totalReceivedPaise;
      paymentProgressPercentage = null;
    } else {
      pendingBalancePaise = Math.max(0, finalAmt - totalReceivedPaise);
      overpaidAmountPaise = Math.max(0, totalReceivedPaise - finalAmt);
      paymentProgressPercentage =
        finalAmt === 0
          ? 100
          : Number(((totalReceivedPaise / finalAmt) * 100).toFixed(2));
    }
  } else if (isCancelled) {
    pendingBalancePaise = 0;
    overpaidAmountPaise = 0;
    retainedCustomerFundsPaise = totalReceivedPaise;
  }

  let estimatedOrderProfitPaise = null;
  let estimatedProfitMargin = null;
  if (!isCancelled && pricing.pricingStatus === 'PRICED') {
    estimatedOrderProfitPaise = pricing.finalOrderAmountPaise - totalExpensesPaise;
    estimatedProfitMargin =
      pricing.finalOrderAmountPaise === 0
        ? null
        : Number(
            ((estimatedOrderProfitPaise / pricing.finalOrderAmountPaise) * 100).toFixed(2)
          );
  }

  const netRecordedCashFlowPaise = totalReceivedPaise - totalExpensesPaise;

  const paymentSummary = {
    currency: pricing.currency,
    pricingStatus: pricing.pricingStatus,
    subtotal: pricing.subtotal,
    subtotalPaise: pricing.subtotalPaise,
    deliveryCharges: pricing.deliveryCharges,
    deliveryChargesPaise: pricing.deliveryChargesPaise,
    discount: pricing.discount,
    discountPaise: pricing.discountPaise,
    finalOrderAmount: pricing.finalOrderAmount,
    finalOrderAmountPaise: pricing.finalOrderAmountPaise,
    totalReceived: paiseToRupees(totalReceivedPaise),
    totalReceivedPaise,
    pendingBalance: paiseToRupees(pendingBalancePaise),
    pendingBalancePaise,
    overpaidAmount: paiseToRupees(overpaidAmountPaise),
    overpaidAmountPaise,
    retainedCustomerFunds: paiseToRupees(retainedCustomerFundsPaise),
    retainedCustomerFundsPaise,
    paymentProgressPercentage,
    paymentStatus,
  };

  const expenseSummary = {
    currency: pricing.currency,
    totalExpenses: paiseToRupees(totalExpensesPaise),
    totalExpensesPaise,
    expensesByCategory,
    expensesByCategoryPaise,
    activeExpenseCount: activeExpenses.length,
  };

  const profitability = {
    currency: pricing.currency,
    estimatedOrderProfit: paiseToRupees(estimatedOrderProfitPaise),
    estimatedOrderProfitPaise,
    estimatedProfitMargin,
    netRecordedCashFlow: paiseToRupees(netRecordedCashFlowPaise),
    netRecordedCashFlowPaise,
  };

  const paymentDeadlineSummary = calculatePaymentDeadlineSummary(
    order,
    paymentSummary,
    { now, timeZone }
  );

  return {
    pricing,
    paymentSummary,
    expenseSummary,
    profitability,
    paymentDeadlineSummary,
  };
};
