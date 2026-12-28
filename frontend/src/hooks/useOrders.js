import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from './useAuth';
import {
  addOrderReferenceImages,
  createOrder,
  deleteOrder,
  getOrderById,
  getOrderDetailQueryKey,
  getOrderFulfilment,
  getOrderFulfilmentHistory,
  getOrderFulfilmentHistoryQueryKey,
  getOrderFulfilmentQueryKey,
  getOrderHistory,
  getOrderHistoryQueryKey,
  getOrderProduction,
  getOrderProductionHistory,
  getOrderProductionHistoryQueryKey,
  getOrderProductionQueryKey,
  getOrders,
  getOrdersListQueryKey,
  recordOrderApproval,
  removeOrderReferenceImage,
  updateItemProduction,
  updateOrder,
  updateOrderFulfilment,
  updateOrderStatus,
} from '../services/orderService';
import { getProductionAnalytics } from '../services/dashboardService';

const useOwnerReady = () => {
  const { user, isAuthenticated, isHydrated, isCheckingAuth } = useAuth();
  return {
    userId: user?.id,
    canQuery: Boolean(isHydrated && !isCheckingAuth && isAuthenticated && user?.id),
    isLoadingAuth: !isHydrated || isCheckingAuth,
  };
};

export function useOrdersList(filters = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();

  const query = useQuery({
    queryKey: getOrdersListQueryKey(userId, filters),
    queryFn: () => getOrders(filters),
    enabled: canQuery,
    placeholderData: keepPreviousData,
    retry: (failureCount, error) => {
      if (error?.status === 401 || error?.status === 403 || error?.status === 400) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 20_000,
  });

  return {
    orders: query.data?.orders ?? [],
    totalCount: query.data?.count ?? 0,
    isLoading: isLoadingAuth || (canQuery && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(canQuery && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderDetail(orderId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && orderId && allowFetch);

  const query = useQuery({
    queryKey: getOrderDetailQueryKey(userId, orderId),
    queryFn: () => getOrderById(orderId),
    enabled,
    retry: (failureCount, error) => {
      if (
        error?.status === 404 ||
        error?.status === 400 ||
        error?.status === 401 ||
        error?.status === 403
      ) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 15_000,
  });

  return {
    order: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderHistory(orderId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && orderId && allowFetch);

  const query = useQuery({
    queryKey: getOrderHistoryQueryKey(userId, orderId),
    queryFn: () => getOrderHistory(orderId),
    enabled,
    staleTime: 15_000,
  });

  return {
    history: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderProductionHistory(orderId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && orderId && allowFetch);

  const query = useQuery({
    queryKey: getOrderProductionHistoryQueryKey(userId, orderId),
    queryFn: () => getOrderProductionHistory(orderId),
    enabled,
    staleTime: 15_000,
  });

  return {
    productionHistoryData: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderFulfilment(orderId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && orderId && allowFetch);

  const query = useQuery({
    queryKey: getOrderFulfilmentQueryKey(userId, orderId),
    queryFn: () => getOrderFulfilment(orderId),
    enabled,
    staleTime: 15_000,
  });

  return {
    fulfilmentData: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderFulfilmentHistory(orderId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && orderId && allowFetch);

  const query = useQuery({
    queryKey: getOrderFulfilmentHistoryQueryKey(userId, orderId),
    queryFn: () => getOrderFulfilmentHistory(orderId),
    enabled,
    staleTime: 15_000,
  });

  return {
    fulfilmentHistoryData: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderProduction(orderId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && orderId && allowFetch);

  const query = useQuery({
    queryKey: getOrderProductionQueryKey(userId, orderId),
    queryFn: () => getOrderProduction(orderId),
    enabled,
    staleTime: 15_000,
  });

  return {
    productionData: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useDashboardProductionSummary({ enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && allowFetch);

  const query = useQuery({
    queryKey: ['dashboard', 'production', userId || 'anonymous'],
    queryFn: () => getProductionAnalytics(),
    enabled,
    staleTime: 20_000,
  });

  return {
    productionAnalytics: query.data?.productionAnalytics ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useCreateOrderMutation() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({
      orderPayload,
      orderImages,
      itemImagesByIndex,
      idempotencyKey,
      onUploadProgress,
    }) =>
      createOrder(orderPayload, {
        orderImages,
        itemImagesByIndex,
        idempotencyKey,
        onUploadProgress,
      }),
    onSuccess: (created) => {
      if (created?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, created.id), created);
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['finances'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useUpdateOrderMutation(orderId) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (payload) => updateOrder(orderId, payload),
    onSuccess: (updated) => {
      if (updated?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, updated.id), updated);
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['finances'] });
    },
  });
}

export function useUpdateOrderStatusMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, ...payload }) =>
      updateOrderStatus(overrideId || boundOrderId, payload),
    onSuccess: (updated) => {
      if (updated?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, updated.id), updated);
        queryClient.invalidateQueries({
          queryKey: getOrderProductionQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderProductionHistoryQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderFulfilmentQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderFulfilmentHistoryQueryKey(user.id, updated.id),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['finances'] });
    },
  });
}

export function useRecordOrderApprovalMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, ...payload }) =>
      recordOrderApproval(overrideId || boundOrderId, payload),
    onSuccess: (updated) => {
      if (updated?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, updated.id), updated);
        queryClient.invalidateQueries({
          queryKey: getOrderProductionQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderFulfilmentQueryKey(user.id, updated.id),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['finances'] });
    },
  });
}

export function useUpdateItemProductionMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, itemId, payload }) =>
      updateItemProduction(overrideId || boundOrderId, itemId, payload),
    onSuccess: (updated) => {
      if (updated?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, updated.id), updated);
        queryClient.invalidateQueries({
          queryKey: getOrderProductionQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderProductionHistoryQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderFulfilmentQueryKey(user.id, updated.id),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['finances'] });
    },
  });
}

export function useUpdateOrderFulfilmentMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, ...payload }) =>
      updateOrderFulfilment(overrideId || boundOrderId, payload),
    onSuccess: (updated) => {
      if (updated?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, updated.id), updated);
        queryClient.invalidateQueries({
          queryKey: getOrderProductionQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderHistoryQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderFulfilmentQueryKey(user.id, updated.id),
        });
        queryClient.invalidateQueries({
          queryKey: getOrderFulfilmentHistoryQueryKey(user.id, updated.id),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['finances'] });
    },
  });
}

export function useAddOrderReferenceImagesMutation(orderId) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (params) => addOrderReferenceImages(orderId, params),
    onSuccess: (updated) => {
      if (updated?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, updated.id), updated);
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useRemoveOrderReferenceImageMutation(orderId) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ imageId, reason }) =>
      removeOrderReferenceImage(orderId, imageId, reason),
    onSuccess: (updated) => {
      if (updated?.id && user?.id) {
        queryClient.setQueryData(getOrderDetailQueryKey(user.id, updated.id), updated);
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useDeleteOrderMutation() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (targetOrderId) => deleteOrder(targetOrderId),
    onSuccess: (_, targetOrderId) => {
      if (user?.id && targetOrderId) {
        queryClient.removeQueries({
          queryKey: getOrderDetailQueryKey(user.id, targetOrderId),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['orders'] });
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['calendar'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['finances'] });
    },
  });
}
