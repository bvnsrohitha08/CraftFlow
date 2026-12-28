import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import {
  fetchFinancialAnalytics,
  getFinancialAnalyticsQueryKey,
  getOrderExpenses,
  getOrderExpensesQueryKey,
  getOrderFinance,
  getOrderFinanceQueryKey,
  getOrderFinancialHistory,
  getOrderFinancialHistoryQueryKey,
  getOrderPayments,
  getOrderPaymentsQueryKey,
  recordOrderExpense,
  recordOrderPayment,
  updateOrderPricing,
  voidOrderExpense,
  voidOrderPayment,
} from '../services/financeService';
import { getDeadlineAnalytics } from '../services/dashboardService';
import {
  getOrderDetailQueryKey,
  getOrderHistoryQueryKey,
} from '../services/orderService';

const useOwnerReady = () => {
  const { user, isAuthenticated, isHydrated, isCheckingAuth } = useAuth();
  return {
    userId: user?.id,
    canQuery: Boolean(isHydrated && !isCheckingAuth && isAuthenticated && user?.id),
    isLoadingAuth: !isHydrated || isCheckingAuth,
  };
};

const invalidateFinancialCrossModuleCaches = (queryClient, userId, orderId, updatedOrder) => {
  if (updatedOrder?.id && userId) {
    queryClient.setQueryData(getOrderDetailQueryKey(userId, updatedOrder.id), updatedOrder);
  }
  const targetId = updatedOrder?.id || orderId;
  if (targetId && userId) {
    queryClient.invalidateQueries({ queryKey: getOrderFinanceQueryKey(userId, targetId) });
    queryClient.invalidateQueries({ queryKey: getOrderPaymentsQueryKey(userId, targetId) });
    queryClient.invalidateQueries({ queryKey: getOrderExpensesQueryKey(userId, targetId) });
    queryClient.invalidateQueries({ queryKey: getOrderFinancialHistoryQueryKey(userId, targetId) });
    queryClient.invalidateQueries({ queryKey: getOrderHistoryQueryKey(userId, targetId) });
  }
  queryClient.invalidateQueries({ queryKey: ['finances'] });
  queryClient.invalidateQueries({ queryKey: ['orders'] });
  queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  queryClient.invalidateQueries({ queryKey: ['customers'] });
  queryClient.invalidateQueries({ queryKey: ['calendar'] });
  queryClient.invalidateQueries({ queryKey: ['notifications'] });
};

export function useFinancialAnalytics(resolvedPeriod, { enabled = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const shouldFetch = Boolean(canQuery && enabled);

  const query = useQuery({
    queryKey: getFinancialAnalyticsQueryKey(userId, resolvedPeriod),
    queryFn: () => fetchFinancialAnalytics(resolvedPeriod),
    enabled: shouldFetch,
    retry: (failureCount, error) => {
      if (error?.status === 400 || error?.status === 401 || error?.status === 403) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 15_000,
  });

  return {
    financialAnalytics: query.data?.financialAnalytics ?? null,
    period: query.data?.period ?? null,
    meta: query.data?.meta ?? null,
    isLoading: isLoadingAuth || (shouldFetch && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(shouldFetch && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useFinanceDeadlines({ enabled = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const shouldFetch = Boolean(canQuery && enabled);

  const query = useQuery({
    queryKey: ['finances', 'deadlines', userId || 'anonymous'],
    queryFn: () => getDeadlineAnalytics({ preset: 'ALL_TIME', deadlineLimit: 100 }),
    enabled: shouldFetch,
    staleTime: 20_000,
  });

  return {
    deadlineAnalytics: query.data?.deadlineAnalytics ?? null,
    isLoading: isLoadingAuth || (shouldFetch && query.isLoading),
    isError: Boolean(shouldFetch && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderFinance(orderId, { enabled = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const shouldFetch = Boolean(canQuery && orderId && enabled);

  const query = useQuery({
    queryKey: getOrderFinanceQueryKey(userId, orderId),
    queryFn: () => getOrderFinance(orderId),
    enabled: shouldFetch,
    staleTime: 15_000,
  });

  return {
    finance: query.data ?? null,
    isLoading: isLoadingAuth || (shouldFetch && query.isLoading),
    isError: Boolean(shouldFetch && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderPayments(orderId, { enabled = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const shouldFetch = Boolean(canQuery && orderId && enabled);

  const query = useQuery({
    queryKey: getOrderPaymentsQueryKey(userId, orderId),
    queryFn: () => getOrderPayments(orderId),
    enabled: shouldFetch,
    staleTime: 15_000,
  });

  return {
    paymentsData: query.data ?? null,
    isLoading: isLoadingAuth || (shouldFetch && query.isLoading),
    isError: Boolean(shouldFetch && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderExpenses(orderId, { enabled = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const shouldFetch = Boolean(canQuery && orderId && enabled);

  const query = useQuery({
    queryKey: getOrderExpensesQueryKey(userId, orderId),
    queryFn: () => getOrderExpenses(orderId),
    enabled: shouldFetch,
    staleTime: 15_000,
  });

  return {
    expensesData: query.data ?? null,
    isLoading: isLoadingAuth || (shouldFetch && query.isLoading),
    isError: Boolean(shouldFetch && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useOrderFinancialHistory(orderId, { enabled = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const shouldFetch = Boolean(canQuery && orderId && enabled);

  const query = useQuery({
    queryKey: getOrderFinancialHistoryQueryKey(userId, orderId),
    queryFn: () => getOrderFinancialHistory(orderId),
    enabled: shouldFetch,
    staleTime: 15_000,
  });

  return {
    financialHistoryData: query.data ?? null,
    isLoading: isLoadingAuth || (shouldFetch && query.isLoading),
    isError: Boolean(shouldFetch && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useUpdateOrderPricingMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, ...payload }) =>
      updateOrderPricing(overrideId || boundOrderId, payload),
    onSuccess: (updatedOrder, variables) => {
      invalidateFinancialCrossModuleCaches(
        queryClient,
        user?.id,
        variables?.orderId || boundOrderId,
        updatedOrder
      );
    },
  });
}

export function useRecordOrderPaymentMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, idempotencyKey, ...payload }) =>
      recordOrderPayment(overrideId || boundOrderId, payload, { idempotencyKey }),
    onSuccess: (result, variables) => {
      invalidateFinancialCrossModuleCaches(
        queryClient,
        user?.id,
        variables?.orderId || boundOrderId,
        result?.order
      );
    },
  });
}

export function useVoidOrderPaymentMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, paymentId, reason }) =>
      voidOrderPayment(overrideId || boundOrderId, paymentId, { reason }),
    onSuccess: (result, variables) => {
      invalidateFinancialCrossModuleCaches(
        queryClient,
        user?.id,
        variables?.orderId || boundOrderId,
        result?.order
      );
    },
  });
}

export function useRecordOrderExpenseMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, idempotencyKey, ...payload }) =>
      recordOrderExpense(overrideId || boundOrderId, payload, { idempotencyKey }),
    onSuccess: (result, variables) => {
      invalidateFinancialCrossModuleCaches(
        queryClient,
        user?.id,
        variables?.orderId || boundOrderId,
        result?.order
      );
    },
  });
}

export function useVoidOrderExpenseMutation(boundOrderId = null) {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: ({ orderId: overrideId, expenseId, reason }) =>
      voidOrderExpense(overrideId || boundOrderId, expenseId, { reason }),
    onSuccess: (result, variables) => {
      invalidateFinancialCrossModuleCaches(
        queryClient,
        user?.id,
        variables?.orderId || boundOrderId,
        result?.order
      );
    },
  });
}
