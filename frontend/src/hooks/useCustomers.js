import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import {
  addCustomerAddress,
  createCustomer,
  deleteCustomer,
  deleteCustomerAddress,
  getCustomerById,
  getCustomerDetailQueryKey,
  getCustomerOrderCountsMap,
  getCustomerOrderCountsQueryKey,
  getCustomerOrders,
  getCustomerOrdersQueryKey,
  getCustomers,
  getCustomersQueryKey,
  setDefaultCustomerAddress,
  updateCustomer,
  updateCustomerAddress,
} from '../services/customerService';

const useOwnerReady = () => {
  const { user, isAuthenticated, isHydrated, isCheckingAuth } = useAuth();
  return {
    userId: user?.id,
    canQuery: Boolean(isHydrated && !isCheckingAuth && isAuthenticated && user?.id),
    isLoadingAuth: !isHydrated || isCheckingAuth,
  };
};

export function useCustomersList(search = '') {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();

  const query = useQuery({
    queryKey: getCustomersQueryKey(userId, search),
    queryFn: () => getCustomers({ search }),
    enabled: canQuery,
    placeholderData: keepPreviousData,
    retry: (failureCount, error) => {
      if (error?.status === 401 || error?.status === 403 || error?.status === 400) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 30_000,
  });

  return {
    customers: query.data?.customers ?? [],
    totalCount: query.data?.count ?? 0,
    isLoading: isLoadingAuth || (canQuery && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(canQuery && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useCustomerOrderCounts() {
  const { userId, canQuery } = useOwnerReady();

  return useQuery({
    queryKey: getCustomerOrderCountsQueryKey(userId),
    queryFn: getCustomerOrderCountsMap,
    enabled: canQuery,
    retry: 1,
    staleTime: 30_000,
  });
}

export function useCustomerDetail(customerId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && customerId && allowFetch);

  const query = useQuery({
    queryKey: getCustomerDetailQueryKey(userId, customerId),
    queryFn: () => getCustomerById(customerId),
    enabled,
    retry: (failureCount, error) => {
      if (error?.status === 404 || error?.status === 400 || error?.status === 401 || error?.status === 403) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 30_000,
  });

  return {
    customer: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useCustomerOrders(customerId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && customerId && allowFetch);

  const query = useQuery({
    queryKey: getCustomerOrdersQueryKey(userId, customerId),
    queryFn: () => getCustomerOrders(customerId),
    enabled,
    retry: (failureCount, error) => {
      if (error?.status === 404 || error?.status === 400 || error?.status === 401 || error?.status === 403) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 30_000,
  });

  return {
    orders: query.data ?? [],
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useCustomerMutations() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  const invalidateCustomerScopes = async (customerId = null) => {
    const tasks = [
      queryClient.invalidateQueries({ queryKey: ['customers', 'list', userId || 'anonymous'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'consolidated', userId || 'anonymous'] }),
    ];
    if (customerId) {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: getCustomerDetailQueryKey(userId, customerId),
        })
      );
    }
    await Promise.all(tasks);
  };

  const createMutation = useMutation({
    mutationFn: createCustomer,
    onSuccess: async (created) => {
      if (created?.id) {
        queryClient.setQueryData(getCustomerDetailQueryKey(userId, created.id), created);
      }
      await invalidateCustomerScopes(created?.id);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ customerId, data }) => updateCustomer(customerId, data),
    onSuccess: async (updated) => {
      if (updated?.id) {
        queryClient.setQueryData(getCustomerDetailQueryKey(userId, updated.id), updated);
      }
      await invalidateCustomerScopes(updated?.id);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteCustomer,
    onSuccess: async (_res, deletedId) => {
      await queryClient.cancelQueries({
        queryKey: getCustomerDetailQueryKey(userId, deletedId),
      });
      await invalidateCustomerScopes();
    },
  });

  const addAddressMutation = useMutation({
    mutationFn: ({ customerId, addressData }) =>
      addCustomerAddress(customerId, addressData),
    onSuccess: async (data, variables) => {
      if (data?.customer?.id) {
        queryClient.setQueryData(
          getCustomerDetailQueryKey(userId, data.customer.id),
          data.customer
        );
      }
      await invalidateCustomerScopes(variables.customerId);
    },
  });

  const updateAddressMutation = useMutation({
    mutationFn: ({ customerId, addressId, addressData }) =>
      updateCustomerAddress(customerId, addressId, addressData),
    onSuccess: async (data, variables) => {
      if (data?.customer?.id) {
        queryClient.setQueryData(
          getCustomerDetailQueryKey(userId, data.customer.id),
          data.customer
        );
      }
      await invalidateCustomerScopes(variables.customerId);
    },
  });

  const deleteAddressMutation = useMutation({
    mutationFn: ({ customerId, addressId }) =>
      deleteCustomerAddress(customerId, addressId),
    onSuccess: async (updatedCustomer, variables) => {
      if (updatedCustomer?.id) {
        queryClient.setQueryData(
          getCustomerDetailQueryKey(userId, updatedCustomer.id),
          updatedCustomer
        );
      }
      await invalidateCustomerScopes(variables.customerId);
    },
  });

  const setDefaultAddressMutation = useMutation({
    mutationFn: ({ customerId, addressId }) =>
      setDefaultCustomerAddress(customerId, addressId),
    onSuccess: async (data, variables) => {
      if (data?.customer?.id) {
        queryClient.setQueryData(
          getCustomerDetailQueryKey(userId, data.customer.id),
          data.customer
        );
      }
      await invalidateCustomerScopes(variables.customerId);
    },
  });

  return {
    createCustomer: createMutation,
    updateCustomer: updateMutation,
    deleteCustomer: deleteMutation,
    addAddress: addAddressMutation,
    updateAddress: updateAddressMutation,
    deleteAddress: deleteAddressMutation,
    setDefaultAddress: setDefaultAddressMutation,
  };
}
