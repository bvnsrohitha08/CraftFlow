import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import ProductTemplate from '../models/ProductTemplate.js';
import { getOwnerNotificationSummary } from './notificationService.js';
import { DEFAULT_DEADLINE_TIMEZONE } from '../utils/deadline.js';
import { DEFAULT_CURRENCY } from '../utils/money.js';
import {
  buildDashboardOverview,
  buildDeadlineAnalytics,
  buildFinancialAnalytics,
  buildFulfilmentAnalytics,
  buildOrderAnalytics,
  buildProductionAnalytics,
  parseAnalyticsQuery,
} from '../utils/analytics.js';

const buildContextMeta = (now, timeZone) => ({
  timezone: timeZone,
  currency: DEFAULT_CURRENCY,
  generatedAt: now.toISOString(),
});

const fetchOwnerOrders = async (ownerId) =>
  Order.find({ ownerId }).sort({ createdAt: -1 }).lean();

/**
 * Retrieve complete centralized CraftFlow dashboard and business analytics for an OWNER.
 */
export const getDashboardAnalytics = async (
  ownerId,
  query = {},
  { now = new Date(), timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const period = parseAnalyticsQuery(query, { now, timeZone });

  const [orders, totalCustomers, activeProductTemplates, notificationSummary] =
    await Promise.all([
      fetchOwnerOrders(ownerId),
      Customer.countDocuments({ ownerId }),
      ProductTemplate.countDocuments({ ownerId, isActive: true }),
      getOwnerNotificationSummary(ownerId),
    ]);

  return {
    overview: buildDashboardOverview(orders, {
      totalCustomers,
      activeProductTemplates,
      notificationSummary,
      now,
      timeZone,
    }),
    orderAnalytics: buildOrderAnalytics(orders, period, { timeZone }),
    productionAnalytics: buildProductionAnalytics(orders),
    deadlineAnalytics: buildDeadlineAnalytics(orders, {
      now,
      timeZone,
      limit: period.deadlineLimit,
    }),
    financialAnalytics: buildFinancialAnalytics(orders, period, { now, timeZone }),
    fulfilmentAnalytics: buildFulfilmentAnalytics(orders, period, { timeZone }),
    period,
    meta: buildContextMeta(now, timeZone),
  };
};

/**
 * Retrieve Section 1 Dashboard Overview for an OWNER.
 */
export const getDashboardOverview = async (
  ownerId,
  query = {},
  { now = new Date(), timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const period = parseAnalyticsQuery(query, { now, timeZone });

  const [orders, totalCustomers, activeProductTemplates, notificationSummary] =
    await Promise.all([
      fetchOwnerOrders(ownerId),
      Customer.countDocuments({ ownerId }),
      ProductTemplate.countDocuments({ ownerId, isActive: true }),
      getOwnerNotificationSummary(ownerId),
    ]);

  return {
    overview: buildDashboardOverview(orders, {
      totalCustomers,
      activeProductTemplates,
      notificationSummary,
      now,
      timeZone,
    }),
    period,
    meta: buildContextMeta(now, timeZone),
  };
};

/**
 * Retrieve Section 2 Order Analytics for an OWNER.
 */
export const getOrderAnalytics = async (
  ownerId,
  query = {},
  { now = new Date(), timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const period = parseAnalyticsQuery(query, { now, timeZone });
  const orders = await fetchOwnerOrders(ownerId);

  return {
    orderAnalytics: buildOrderAnalytics(orders, period, { timeZone }),
    period,
    meta: buildContextMeta(now, timeZone),
  };
};

/**
 * Retrieve Section 3 Production Analytics for an OWNER.
 */
export const getProductionAnalytics = async (
  ownerId,
  query = {},
  { now = new Date(), timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  parseAnalyticsQuery(query, { now, timeZone });
  const orders = await fetchOwnerOrders(ownerId);

  return {
    productionAnalytics: buildProductionAnalytics(orders),
    meta: buildContextMeta(now, timeZone),
  };
};

/**
 * Retrieve Section 4 Deadline Analytics for an OWNER.
 */
export const getDeadlineAnalytics = async (
  ownerId,
  query = {},
  { now = new Date(), timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const period = parseAnalyticsQuery(query, { now, timeZone });
  const orders = await fetchOwnerOrders(ownerId);

  return {
    deadlineAnalytics: buildDeadlineAnalytics(orders, {
      now,
      timeZone,
      limit: period.deadlineLimit,
    }),
    meta: buildContextMeta(now, timeZone),
  };
};

/**
 * Retrieve Section 5 Financial Analytics for an OWNER.
 */
export const getFinancialAnalytics = async (
  ownerId,
  query = {},
  { now = new Date(), timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const period = parseAnalyticsQuery(query, { now, timeZone });
  const orders = await fetchOwnerOrders(ownerId);

  return {
    financialAnalytics: buildFinancialAnalytics(orders, period, { now, timeZone }),
    period,
    meta: buildContextMeta(now, timeZone),
  };
};

/**
 * Retrieve Fulfilment & On-Time Performance Analytics for an OWNER.
 */
export const getFulfilmentAnalytics = async (
  ownerId,
  query = {},
  { now = new Date(), timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE } = {}
) => {
  const period = parseAnalyticsQuery(query, { now, timeZone });
  const orders = await fetchOwnerOrders(ownerId);

  return {
    fulfilmentAnalytics: buildFulfilmentAnalytics(orders, period, { timeZone }),
    period,
    meta: buildContextMeta(now, timeZone),
  };
};
