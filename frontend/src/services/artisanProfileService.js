import { apiClient } from './apiClient';

export const getArtisanProfileQueryKey = (userId) => [
  'artisan-profile',
  'me',
  userId || 'anonymous',
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]*[(]?[0-9]{1,4}[)]?[-\s./0-9]{6,15}$/;

export const isValidEmailValue = (value) => {
  if (!value || !String(value).trim()) return true;
  return EMAIL_REGEX.test(String(value).trim());
};

export const isValidPhoneValue = (value) => {
  if (!value || !String(value).trim()) return true;
  return PHONE_REGEX.test(String(value).trim());
};

export const isValidWebsiteUrlValue = (value) => {
  if (!value || !String(value).trim()) return true;
  const trimmed = String(value).trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return false;
  }
  try {
    const formatted =
      lower.startsWith('http://') || lower.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`;
    const parsed = new URL(formatted);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const isValidLogoStringValue = (value) => {
  if (!value || !String(value).trim()) return true;
  const trimmed = String(value).trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return false;
  }
  if (trimmed.startsWith('/')) {
    return true;
  }
  return isValidWebsiteUrlValue(trimmed);
};

/**
 * Fetch the authenticated artisan's business profile.
 * Distinguishes a missing profile (HTTP 404 -> returns null) from network or server failures (re-thrown).
 */
export async function getMyArtisanProfile() {
  try {
    const response = await apiClient.get('/artisan-profile/me');
    return response.data?.data?.profile ?? null;
  } catch (error) {
    if (error?.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * Build payload matching backend ArtisanProfile schema cleanly without inventing extra fields.
 */
export function buildArtisanProfilePayload(formData) {
  return {
    businessName: String(formData.businessName || '').trim(),
    craftCategory: String(formData.craftCategory || '').trim(),
    businessDescription: String(formData.businessDescription || '').trim(),
    businessLogo: String(formData.businessLogo || '').trim(),
    contactEmail: String(formData.contactEmail || '').trim().toLowerCase(),
    contactPhone: String(formData.contactPhone || '').trim(),
    address: String(formData.address || '').trim(),
    city: String(formData.city || '').trim(),
    state: String(formData.state || '').trim(),
    postalCode: String(formData.postalCode || '').trim(),
    country: String(formData.country || '').trim(),
    socialLinks: {
      instagram: String(formData.instagram || '').trim(),
      whatsapp: String(formData.whatsapp || '').trim(),
      facebook: String(formData.facebook || '').trim(),
      website: String(formData.website || '').trim(),
    },
  };
}

/**
 * Create a new business profile for the authenticated artisan OWNER.
 */
export async function createArtisanProfile(profileInput) {
  const payload = buildArtisanProfilePayload(profileInput);
  const response = await apiClient.post('/artisan-profile', payload);
  return response.data?.data?.profile;
}

/**
 * Update the authenticated artisan OWNER's existing business profile.
 */
export async function updateMyArtisanProfile(profileInput) {
  const payload = buildArtisanProfilePayload(profileInput);
  const response = await apiClient.patch('/artisan-profile/me', payload);
  return response.data?.data?.profile;
}
