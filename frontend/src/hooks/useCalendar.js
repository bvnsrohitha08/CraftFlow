import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from './useAuth';
import {
  getCalendarDeadlinesSummaryQueryKey,
  getCalendarEvents,
  getCalendarEventsQueryKey,
  getCalendarUnscheduledQueryKey,
  getCalendarWorkload,
  getCalendarWorkloadQueryKey,
  getOrderSchedule,
  getOrderScheduleQueryKey,
  getUnscheduledOrders,
  updateOrderSchedule,
} from '../services/calendarService';
import { getDeadlineAnalytics } from '../services/dashboardService';
import { getOrderDetailQueryKey } from '../services/orderService';

const useOwnerReady = () => {
  const { user, isAuthenticated, isHydrated, isCheckingAuth } = useAuth();
  return {
    userId: user?.id,
    canQuery: Boolean(isHydrated && !isCheckingAuth && isAuthenticated && user?.id),
    isLoadingAuth: !isHydrated || isCheckingAuth,
  };
};

export function useCalendarEvents(params = {}, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && allowFetch);

  const query = useQuery({
    queryKey: getCalendarEventsQueryKey(userId, params),
    queryFn: () => getCalendarEvents(params),
    enabled,
    placeholderData: keepPreviousData,
    retry: (failureCount, error) => {
      if (error?.status === 400 || error?.status === 401 || error?.status === 403) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 20_000,
  });

  return {
    calendarData: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useCalendarWorkload(params = {}, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && allowFetch);

  const query = useQuery({
    queryKey: getCalendarWorkloadQueryKey(userId, params),
    queryFn: () => getCalendarWorkload(params),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 20_000,
  });

  return {
    workloadData: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useCalendarUnscheduled({ enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && allowFetch);

  const query = useQuery({
    queryKey: getCalendarUnscheduledQueryKey(userId),
    queryFn: getUnscheduledOrders,
    enabled,
    staleTime: 20_000,
  });

  return {
    unscheduledData: query.data ?? { totalUnscheduled: 0, orders: [] },
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useCalendarDeadlinesSummary({ enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && allowFetch);

  const query = useQuery({
    queryKey: getCalendarDeadlinesSummaryQueryKey(userId),
    queryFn: () => getDeadlineAnalytics({ deadlineLimit: 100 }),
    enabled,
    staleTime: 20_000,
  });

  return {
    deadlineAnalytics: query.data?.deadlineAnalytics ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderSchedule(orderId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && orderId && allowFetch);

  const query = useQuery({
    queryKey: getOrderScheduleQueryKey(userId, orderId),
    queryFn: () => getOrderSchedule(orderId),
    enabled,
    staleTime: 15_000,
  });

  return {
    scheduleData: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useUpdateOrderScheduleMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, ...payload }) =>
      updateOrderSchedule(overrideId || boundOrderId, payload),
    onSuccess: (updated) => {
      if (updated?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, updated.id), updated);
        queryClient.invalidateQueries({
          queryKey: getOrderScheduleQueryKey(user.id, updated.id),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}
