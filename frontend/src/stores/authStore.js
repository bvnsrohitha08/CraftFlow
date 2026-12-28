import { create } from 'zustand';
import { getAuthenticatedOwner } from '../services/authService';

const TOKEN_KEY = 'craftflow_auth_token';
const USER_KEY = 'craftflow_auth_user';

const loadInitialState = () => {
  try {
    const token = localStorage.getItem(TOKEN_KEY) || null;
    const rawUser = localStorage.getItem(USER_KEY);
    const parsed = rawUser ? JSON.parse(rawUser) : null;
    const safeUser =
      parsed && parsed.role === 'OWNER'
        ? {
            id: parsed.id,
            name: parsed.name,
            email: parsed.email,
            role: parsed.role,
          }
        : null;

    return {
      token: token && safeUser ? token : null,
      user: token && safeUser ? safeUser : null,
    };
  } catch {
    return { token: null, user: null };
  }
};

const initial = loadInitialState();

/**
 * Auth foundation store holding JWT token and minimal OWNER profile only
 * (no customer, order, or financial data persisted to browser storage).
 */
export const useAuthStore = create((set, get) => ({
  token: initial.token,
  user: initial.user,
  isHydrated: !initial.token,
  isCheckingAuth: false,

  setSession: (user, token) => {
    if (!token || !user || user.role !== 'OWNER') return;
    const minimalUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(minimalUser));
    set({ token, user: minimalUser, isHydrated: true });
  },

  updateUser: (nextUser) => {
    const { token } = get();
    if (!token || !nextUser || nextUser.role !== 'OWNER') return;
    const minimalUser = {
      id: nextUser.id,
      name: nextUser.name,
      email: nextUser.email,
      role: nextUser.role,
    };
    localStorage.setItem(USER_KEY, JSON.stringify(minimalUser));
    set({ user: minimalUser });
  },

  clearSession: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    set({ token: null, user: null, isHydrated: true, isCheckingAuth: false });
  },

  hydrateAuth: async () => {
    const { token, isCheckingAuth } = get();
    if (!token) {
      set({ isHydrated: true, isCheckingAuth: false });
      return;
    }
    if (isCheckingAuth) return;

    set({ isCheckingAuth: true });
    try {
      const owner = await getAuthenticatedOwner();
      if (owner && owner.role === 'OWNER') {
        const minimalUser = {
          id: owner.id,
          name: owner.name,
          email: owner.email,
          role: owner.role,
        };
        localStorage.setItem(USER_KEY, JSON.stringify(minimalUser));
        set({ user: minimalUser, isHydrated: true, isCheckingAuth: false });
      } else {
        get().clearSession();
      }
    } catch (error) {
      if (!error || error.status === 401 || error.status === 403) {
        get().clearSession();
      } else {
        set({ isHydrated: true, isCheckingAuth: false });
      }
    }
  },
}));
