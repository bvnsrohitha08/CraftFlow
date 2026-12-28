import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from './useAuth';
import {
  getArtisanProfileQueryKey,
  getMyArtisanProfile,
  updateMyArtisanProfile,
} from '../services/artisanProfileService';
import { updateAuthenticatedOwnerProfile } from '../services/authService';

/**
 * Queries the authenticated OWNER's ArtisanProfile.
 * Treats HTTP 404 as null (no profile yet) while keeping network/server errors distinct in isError.
 */
export function useArtisanProfile() {
  const { user, isAuthenticated, isHydrated, isCheckingAuth } = useAuth();
  const isReadyForProfileQuery = Boolean(
    isHydrated && !isCheckingAuth && isAuthenticated && user?.id
  );

  const query = useQuery({
    queryKey: getArtisanProfileQueryKey(user?.id),
    queryFn: getMyArtisanProfile,
    enabled: isReadyForProfileQuery,
    retry: (failureCount, error) => {
      if (error?.status === 404 || error?.status === 401 || error?.status === 403) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 60_000,
  });

  const isLoadingProfile =
    !isHydrated ||
    isCheckingAuth ||
    (isReadyForProfileQuery && query.isLoading);

  return {
    profile: query.data ?? null,
    hasProfile: Boolean(query.data),
    isLoadingProfile,
    isFetchingProfile: query.isFetching,
    isProfileError: Boolean(isReadyForProfileQuery && query.isError),
    profileError: query.error ?? null,
    refetchProfile: query.refetch,
  };
}

/**
 * Mutation to update the authenticated OWNER's ArtisanProfile (PATCH /api/artisan-profile/me).
 * Keeps owner-scoped React Query caches synchronized immediately.
 */
export function useUpdateArtisanProfileMutation() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (profileInput) => updateMyArtisanProfile(profileInput),
    onSuccess: (updatedProfile) => {
      if (user?.id && updatedProfile) {
        queryClient.setQueryData(getArtisanProfileQueryKey(user.id), updatedProfile);
      }
      queryClient.invalidateQueries({ queryKey: ['artisan-profile'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

/**
 * Mutation to update permitted personal account fields (full name) via PATCH /api/auth/me.
 * Synchronizes shared Zustand auth store + localStorage immediately so TopHeader & Dashboard update live.
 */
export function useUpdateOwnerAccountMutation() {
  const { updateUser } = useAuth();

  return useMutation({
    mutationFn: ({ name }) => updateAuthenticatedOwnerProfile({ name }),
    onSuccess: (updatedUser) => {
      if (updatedUser) {
        updateUser(updatedUser);
      }
    },
  });
}
