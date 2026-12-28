import {
  getDashboardAnalytics,
  getDashboardOverview,
  getDeadlineAnalytics,
  getFinancialAnalytics,
  getFulfilmentAnalytics,
  getOrderAnalytics,
  getProductionAnalytics,
} from '../services/dashboardService.js';

const buildHandler = (serviceFn, successMessage) => async (req, res, next) => {
  try {
    const data = await serviceFn(req.user.id, req.query);
    res.status(200).json({
      success: true,
      message: successMessage,
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve centralized dashboard overview and full business analytics.
 * GET /api/dashboard
 */
export const getDashboard = buildHandler(
  getDashboardAnalytics,
  'Dashboard analytics retrieved successfully'
);

/**
 * Retrieve dashboard overview counts.
 * GET /api/dashboard/overview
 */
export const getOverview = buildHandler(
  getDashboardOverview,
  'Dashboard overview retrieved successfully'
);

/**
 * Retrieve order distribution, lifecycle period counts, trends, and rates.
 * GET /api/dashboard/orders
 */
export const getOrdersAnalytics = buildHandler(
  getOrderAnalytics,
  'Order analytics retrieved successfully'
);

/**
 * Retrieve active production workload and template progress metrics.
 * GET /api/dashboard/production
 */
export const getProductionStats = buildHandler(
  getProductionAnalytics,
  'Production analytics retrieved successfully'
);

/**
 * Retrieve current delivery, payment, and pickup deadline analytics.
 * GET /api/dashboard/deadlines
 */
export const getDeadlinesStats = buildHandler(
  getDeadlineAnalytics,
  'Deadline analytics retrieved successfully'
);

/**
 * Retrieve financial totals, profitability, expenses, and cash-flow analytics.
 * GET /api/dashboard/finance
 */
export const getFinanceStats = buildHandler(
  getFinancialAnalytics,
  'Financial analytics retrieved successfully'
);

/**
 * Retrieve fulfilment method breakdown and on-time delivery performance.
 * GET /api/dashboard/fulfilment
 */
export const getFulfilmentStats = buildHandler(
  getFulfilmentAnalytics,
  'Fulfilment analytics retrieved successfully'
);
