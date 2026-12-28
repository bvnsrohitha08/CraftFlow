import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import {
  buildDashboardQueryParams,
  getDashboard,
  getDashboardQueryKey,
} from '../services/dashboardService';

/**
 * Queries the consolidated GET /api/dashboard endpoint scoped strictly to the authenticated OWNER.
 * Returns normalized sections plus clean loading, refreshing, and error states.
 */
export function useDashboard(filters = {}) {
  const { user, isAuthenticated, isHydrated, isCheckingAuth } = useAuth();
  const isCustomIncomplete =
    filters.preset === 'CUSTOM' && !filters.startDate && !filters.endDate;
  const isCustomInvalid =
    filters.preset === 'CUSTOM' &&
    Boolean(filters.startDate && filters.endDate && filters.startDate > filters.endDate);

  const normalizedFilters = {
    preset: filters.preset || 'ALL_TIME',
    startDate: filters.startDate || '',
    endDate: filters.endDate || '',
    deadlineLimit: filters.deadlineLimit || 20,
  };

  const params = buildDashboardQueryParams(normalizedFilters);
  const canQuery = Boolean(
    isHydrated &&
      !isCheckingAuth &&
      isAuthenticated &&
      user?.id &&
      !isCustomIncomplete &&
      !isCustomInvalid
  );

  const query = useQuery({
    queryKey: getDashboardQueryKey(user?.id, normalizedFilters),
    queryFn: () => getDashboard(normalizedFilters),
    enabled: canQuery,
    networkMode: 'always',
    placeholderData: keepPreviousData,
    retry: (failureCount, error) => {
      if (error?.status === 401 || error?.status === 403 || error?.status === 400) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 30_000,
  });

  const data = query.data ?? null;

  return {
    dashboard: data,
    overview: data?.overview ?? null,
    orderAnalytics: data?.orderAnalytics ?? null,
    productionAnalytics: data?.productionAnalytics ?? null,
    deadlineAnalytics: data?.deadlineAnalytics ?? null,
    financialAnalytics: data?.financialAnalytics ?? null,
    fulfilmentAnalytics: data?.fulfilmentAnalytics ?? null,
    period: data?.period ?? null,
    meta: data?.meta ?? null,
    params,
    isLoading: !isHydrated || isCheckingAuth || (canQuery && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(canQuery && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}
