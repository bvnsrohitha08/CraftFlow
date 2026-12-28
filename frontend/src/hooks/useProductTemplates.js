import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuth } from './useAuth';
import {
  createProductTemplate,
  deleteProductTemplate,
  getProductTemplateById,
  getProductTemplates,
  getTemplateDetailQueryKey,
  getTemplatesQueryKey,
  toggleProductTemplateStatus,
  updateProductTemplate,
} from '../services/productTemplateService';

const useOwnerReady = () => {
  const { user, isAuthenticated, isHydrated, isCheckingAuth } = useAuth();
  return {
    userId: user?.id,
    canQuery: Boolean(isHydrated && !isCheckingAuth && isAuthenticated && user?.id),
    isLoadingAuth: !isHydrated || isCheckingAuth,
  };
};

export function useProductTemplatesList({ category = '', isActive = '' } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();

  const query = useQuery({
    queryKey: getTemplatesQueryKey(userId, { category, isActive }),
    queryFn: () => getProductTemplates({ category, isActive }),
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
    templates: query.data?.templates ?? [],
    totalCount: query.data?.count ?? 0,
    isLoading: isLoadingAuth || (canQuery && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(canQuery && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useProductTemplateDetail(templateId, { enabled: allowFetch = true } = {}) {
  const { userId, canQuery, isLoadingAuth } = useOwnerReady();
  const enabled = Boolean(canQuery && templateId && allowFetch);

  const query = useQuery({
    queryKey: getTemplateDetailQueryKey(userId, templateId),
    queryFn: () => getProductTemplateById(templateId),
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
    staleTime: 30_000,
  });

  return {
    template: query.data ?? null,
    isLoading: isLoadingAuth || (enabled && query.isLoading),
    isFetching: query.isFetching,
    isError: Boolean(enabled && query.isError),
    error: query.error ?? null,
    refetch: query.refetch,
  };
}

export function useProductTemplateMutations() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  const invalidateTemplateScopes = async (templateId = null) => {
    const tasks = [
      queryClient.invalidateQueries({
        queryKey: ['product-templates', 'list', userId || 'anonymous'],
      }),
      queryClient.invalidateQueries({
        queryKey: ['dashboard', 'consolidated', userId || 'anonymous'],
      }),
    ];
    if (templateId) {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: getTemplateDetailQueryKey(userId, templateId),
        })
      );
    }
    await Promise.all(tasks);
  };

  const createMutation = useMutation({
    mutationFn: createProductTemplate,
    onSuccess: async (created) => {
      if (created?.id) {
        queryClient.setQueryData(getTemplateDetailQueryKey(userId, created.id), created);
      }
      await invalidateTemplateScopes(created?.id);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ templateId, data }) => updateProductTemplate(templateId, data),
    onSuccess: async (updated) => {
      if (updated?.id) {
        queryClient.setQueryData(getTemplateDetailQueryKey(userId, updated.id), updated);
      }
      await invalidateTemplateScopes(updated?.id);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ templateId, isActive }) =>
      toggleProductTemplateStatus(templateId, isActive),
    onSuccess: async (updated) => {
      if (updated?.id) {
        queryClient.setQueryData(getTemplateDetailQueryKey(userId, updated.id), updated);
      }
      await invalidateTemplateScopes(updated?.id);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteProductTemplate,
    onSuccess: async (_res, deletedId) => {
      await queryClient.cancelQueries({
        queryKey: getTemplateDetailQueryKey(userId, deletedId),
      });
      await invalidateTemplateScopes();
    },
  });

  return {
    createTemplate: createMutation,
    updateTemplate: updateMutation,
    toggleStatus: toggleStatusMutation,
    deleteTemplate: deleteMutation,
  };
}
