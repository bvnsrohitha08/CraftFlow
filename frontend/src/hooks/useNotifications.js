import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from './useAuth';
import {
  getNotificationSummary,
  getNotificationSummaryQueryKey,
  getNotifications,
  getNotificationsListQueryKey,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notificationService';

const useOwnerReady = () => {
  const { user, isAuthenticated, isHydrated, isCheckingAuth } = useAuth();
  return {
    userId: user?.id,
    canQuery: Boolean(isHydrated && !isCheckingAuth && isAuthenticated && user?.id),
    isLoadingAuth: !isHydrated || isCheckingAuth,
  };
};

/**
 * Shared owner-scoped notification summary hook (used by Sidebar, TopHeader bell, and NotificationsPage).
 * Polls gently every 60s only while tab is visible to keep unread badges fresh without excessive requests.
 */
export function useNotificationSummary({ enabled = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const shouldFetch = Boolean(enabled && canQuery);

  const query = useQuery({
    queryKey: getNotificationSummaryQueryKey(userId),
    queryFn: getNotificationSummary,
    enabled: shouldFetch,
    retry: (failureCount, error) => {
      if (error?.status === 401 || error?.status === 403) return false;
      return failureCount < 1;
    },
    staleTime: 25_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const unreadCount = query.data?.totalUnread ?? 0;

  return {
    summary: query.data ?? null,
    unreadCount,
    hasUnread: unreadCount > 0,
    isLoadingSummary: isLoadingAuth || (shouldFetch && query.isLoading),
    isError: Boolean(shouldFetch && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

/**
 * Shared notification list hook supporting backend filters & pagination.
 */
export function useNotificationsList(filters = {}, { enabled = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const shouldFetch = Boolean(enabled && canQuery);

  const query = useQuery({
    queryKey: getNotificationsListQueryKey(userId, filters),
    queryFn: () => getNotifications(filters),
    enabled: shouldFetch,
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
    notifications: query.data?.notifications ?? [],
    pagination: query.data?.pagination ?? {
      total: 0,
      page: 1,
      limit: filters.limit || 20,
      totalPages: 1,
    },
    isLoading: isLoadingAuth || (shouldFetch && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(shouldFetch && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

/**
 * Recent unread notifications for the TopHeader bell dropdown (reuses shared cache namespace).
 */
export function useRecentUnreadNotifications({ limit = 6, enabled = true } = {}) {
  return useNotificationsList(
    { isRead: false, page: 1, limit },
    { enabled }
  );
}

/**
 * Mark an individual notification as read (without resolving the underlying task).
 */
export function useMarkNotificationReadMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (notificationId) => markNotificationRead(notificationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

/**
 * Mark all unread notifications for the authenticated OWNER as read.
 */
export function useMarkAllNotificationsReadMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
