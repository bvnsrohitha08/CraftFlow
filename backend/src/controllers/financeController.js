import {
  getOrderFinanceById,
  updateOrderPricingById,
  getOrderPaymentsById,
  recordOrderPaymentById,
  voidOrderPaymentById,
  getOrderExpensesById,
  recordOrderExpenseById,
  voidOrderExpenseById,
  getOrderFinancialHistoryById,
} from '../services/financeService.js';

/**
 * Get complete financial overview for an order.
 * GET /api/orders/:id/finance
 */
export const getOrderFinance = async (req, res, next) => {
  try {
    const finance = await getOrderFinanceById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order finance summary retrieved successfully',
      data: finance,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update permitted order pricing details.
 * PATCH /api/orders/:id/pricing
 */
export const updateOrderPricing = async (req, res, next) => {
  try {
    const order = await updateOrderPricingById(req.user.id, req.params.id, req.body);
    res.status(200).json({
      success: true,
      message: 'Order pricing updated successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get payment records for an order.
 * GET /api/orders/:id/payments
 */
export const getOrderPayments = async (req, res, next) => {
  try {
    const payments = await getOrderPaymentsById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order payments retrieved successfully',
      data: payments,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Record a new payment for an order.
 * POST /api/orders/:id/payments
 */
export const recordOrderPayment = async (req, res, next) => {
  try {
    const headerKey = req.headers['idempotency-key'] ?? null;
    const result = await recordOrderPaymentById(
      req.user.id,
      req.params.id,
      req.body,
      headerKey
    );
    const statusCode = result.idempotentReplay ? 200 : 201;
    res.status(statusCode).json({
      success: true,
      message: result.idempotentReplay
        ? 'Payment retrieved via idempotency key'
        : 'Payment recorded successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Void an existing payment record.
 * PATCH /api/orders/:id/payments/:paymentId/void
 */
export const voidOrderPayment = async (req, res, next) => {
  try {
    const result = await voidOrderPaymentById(
      req.user.id,
      req.params.id,
      req.params.paymentId,
      req.body
    );
    res.status(200).json({
      success: true,
      message: 'Payment voided successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get expense records for an order.
 * GET /api/orders/:id/expenses
 */
export const getOrderExpenses = async (req, res, next) => {
  try {
    const expenses = await getOrderExpensesById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order expenses retrieved successfully',
      data: expenses,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Record a new expense for an order.
 * POST /api/orders/:id/expenses
 */
export const recordOrderExpense = async (req, res, next) => {
  try {
    const headerKey = req.headers['idempotency-key'] ?? null;
    const result = await recordOrderExpenseById(
      req.user.id,
      req.params.id,
      req.body,
      headerKey
    );
    const statusCode = result.idempotentReplay ? 200 : 201;
    res.status(statusCode).json({
      success: true,
      message: result.idempotentReplay
        ? 'Expense retrieved via idempotency key'
        : 'Expense recorded successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Void an existing expense record.
 * PATCH /api/orders/:id/expenses/:expenseId/void
 */
export const voidOrderExpense = async (req, res, next) => {
  try {
    const result = await voidOrderExpenseById(
      req.user.id,
      req.params.id,
      req.params.expenseId,
      req.body
    );
    res.status(200).json({
      success: true,
      message: 'Expense voided successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get embedded financial history for an order.
 * GET /api/orders/:id/finance/history
 */
export const getOrderFinancialHistory = async (req, res, next) => {
  try {
    const history = await getOrderFinancialHistoryById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order financial history retrieved successfully',
      data: history,
    });
  } catch (error) {
    next(error);
  }
};
