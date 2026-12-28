import { apiClient } from './apiClient';

export const DASHBOARD_PERIOD_PRESETS = [
  { value: 'ALL_TIME', label: 'All Time' },
  { value: 'TODAY', label: 'Today' },
  { value: 'LAST_7_DAYS', label: 'Last 7 Days' },
  { value: 'LAST_30_DAYS', label: 'Last 30 Days' },
  { value: 'THIS_MONTH', label: 'This Month' },
  { value: 'CUSTOM', label: 'Custom Range' },
];

export const buildDashboardQueryParams = ({
  preset = 'ALL_TIME',
  startDate = '',
  endDate = '',
  deadlineLimit = 20,
} = {}) => {
  const params = {};

  if (preset === 'CUSTOM') {
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
  } else if (preset) {
    params.preset = preset;
  }

  if (deadlineLimit) {
    params.deadlineLimit = deadlineLimit;
  }

  return params;
};

export const getDashboardQueryKey = (userId, params = {}) => [
  'dashboard',
  'consolidated',
  userId || 'anonymous',
  params.preset || 'ALL_TIME',
  params.startDate || '',
  params.endDate || '',
  params.deadlineLimit || 20,
];

/**
 * Retrieve consolidated CraftFlow dashboard analytics (GET /api/dashboard).
 */
export async function getDashboard(filters = {}) {
  const params = buildDashboardQueryParams(filters);
  const response = await apiClient.get('/dashboard', { params });
  return response.data?.data ?? null;
}

/**
 * Retrieve dashboard overview counts (GET /api/dashboard/overview).
 */
export async function getDashboardOverview(filters = {}) {
  const params = buildDashboardQueryParams(filters);
  const response = await apiClient.get('/dashboard/overview', { params });
  return response.data?.data ?? null;
}

/**
 * Retrieve order distribution & lifecycle analytics (GET /api/dashboard/orders).
 */
export async function getOrderAnalytics(filters = {}) {
  const params = buildDashboardQueryParams(filters);
  const response = await apiClient.get('/dashboard/orders', { params });
  return response.data?.data ?? null;
}

/**
 * Retrieve active production workload metrics (GET /api/dashboard/production).
 */
export async function getProductionAnalytics(filters = {}) {
  const params = buildDashboardQueryParams(filters);
  const response = await apiClient.get('/dashboard/production', { params });
  return response.data?.data ?? null;
}

/**
 * Retrieve live delivery, payment, and pickup deadlines (GET /api/dashboard/deadlines).
 */
export async function getDeadlineAnalytics(filters = {}) {
  const params = buildDashboardQueryParams(filters);
  const response = await apiClient.get('/dashboard/deadlines', { params });
  return response.data?.data ?? null;
}

/**
 * Retrieve financial analytics & period cash flow (GET /api/dashboard/finance).
 */
export async function getFinancialAnalytics(filters = {}) {
  const params = buildDashboardQueryParams(filters);
  const response = await apiClient.get('/dashboard/finance', { params });
  return response.data?.data ?? null;
}

/**
 * Retrieve fulfilment & on-time delivery analytics (GET /api/dashboard/fulfilment).
 */
export async function getFulfilmentAnalytics(filters = {}) {
  const params = buildDashboardQueryParams(filters);
  const response = await apiClient.get('/dashboard/fulfilment', { params });
  return response.data?.data ?? null;
}
