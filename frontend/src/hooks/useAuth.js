import { useAuthStore } from '../stores/authStore';

export const useAuth = () => {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const isHydrated = useAuthStore((s) => s.isHydrated);
  const isCheckingAuth = useAuthStore((s) => s.isCheckingAuth);
  const setSession = useAuthStore((s) => s.setSession);
  const updateUser = useAuthStore((s) => s.updateUser);
  const clearSession = useAuthStore((s) => s.clearSession);

  return {
    user,
    token,
    isAuthenticated: Boolean(token && user && user.role === 'OWNER'),
    isHydrated,
    isCheckingAuth,
    setSession,
    updateUser,
    clearSession,
  };
};
