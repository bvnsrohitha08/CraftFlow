import axios from 'axios';
import { toast } from 'sonner';
import { useAuthStore } from '../stores/authStore';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api';

const DEFAULT_STATUS_MESSAGES = {
  400: 'Please check the entered information and try again.',
  401: 'Authentication required. Please sign in.',
  403: 'You do not have permission to perform this action.',
  404: 'The requested record could not be found.',
  409: 'This record was updated or is in a state that conflicts with this action.',
  413: 'The submitted data exceeds the maximum allowed request size.',
  429: 'Too many requests. Please wait a moment before trying again.',
  500: 'An unexpected server error occurred. Please try again later.',
};

/**
 * Normalize Axios errors into a predictable shape covering all documented backend status codes.
 */
export const normalizeApiError = (error) => {
  if (!error.response) {
    return {
      status: 0,
      message: 'Unable to reach CraftFlow server. Check your connection and try again.',
      isNetworkError: true,
    };
  }

  const { status, data, headers } = error.response;
  const backendMessage =
    typeof data?.message === 'string' && data.message.trim()
      ? data.message.trim()
      : null;

  return {
    status,
    message:
      backendMessage ||
      DEFAULT_STATUS_MESSAGES[status] ||
      'Request failed. Please try again.',
    retryAfter: headers?.['retry-after'] || null,
    isNetworkError: false,
  };
};

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
});

apiClient.interceptors.request.use(
  (config) => {
    const token = useAuthStore.getState().token;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    if (config.data instanceof FormData && config.headers) {
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalized = normalizeApiError(error);
    const requestUrl = error.config?.url || '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (normalized.status === 401 && !isAuthEndpoint) {
      const hadToken = Boolean(useAuthStore.getState().token);
      useAuthStore.getState().clearSession();
      if (hadToken) {
        toast.error('Session expired or invalid. Please sign in again.');
      }
    } else if (normalized.status === 429) {
      toast.error(normalized.message);
    }

    const enrichedError = new Error(normalized.message);
    enrichedError.status = normalized.status;
    enrichedError.retryAfter = normalized.retryAfter;
    enrichedError.isNetworkError = normalized.isNetworkError;
    return Promise.reject(enrichedError);
  }
);
