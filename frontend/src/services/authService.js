import { apiClient } from './apiClient';

export const getAuthenticatedOwner = async () => {
  const response = await apiClient.get('/auth/me');
  return response.data?.data?.user || null;
};

export const updateAuthenticatedOwnerProfile = async ({ name }) => {
  const response = await apiClient.patch('/auth/me', {
    name: String(name || '').trim(),
  });
  return response.data?.data?.user || null;
};

export const loginOwner = async ({ email, password }) => {
  const response = await apiClient.post('/auth/login', {
    email: email.trim(),
    password,
  });
  return response.data?.data;
};

export const registerOwner = async ({ name, email, password }) => {
  const response = await apiClient.post('/auth/register', {
    name: name.trim(),
    email: email.trim(),
    password,
  });
  return response.data?.data;
};

/**
 * Determine whether the authenticated OWNER already has an ArtisanProfile.
 * Accepts an explicit token when called right after login before store hydration settles.
 * Re-throws network/server errors so failures are never misread as missing profiles.
 */
export const fetchArtisanProfileStatus = async (explicitToken = null) => {
  try {
    const response = await apiClient.get('/artisan-profile/me', {
      ...(explicitToken
        ? { headers: { Authorization: `Bearer ${explicitToken}` } }
        : {}),
    });
    return {
      hasProfile: true,
      profile: response.data?.data?.profile || null,
    };
  } catch (error) {
    if (error.status === 404) {
      return { hasProfile: false, profile: null };
    }
    throw error;
  }
};
