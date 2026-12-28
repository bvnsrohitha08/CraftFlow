import ArtisanProfile from '../models/ArtisanProfile.js';

/**
 * Validate email format if provided.
 */
const validateEmail = (email) => {
  if (!email) return true;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

/**
 * Validate basic phone number format if provided.
 */
const validatePhone = (phone) => {
  if (!phone) return true;
  // Allow numbers, spaces, plus sign, hyphens, parentheses, minimum 7 characters
  const phoneRegex = /^[+]*[(]?[0-9]{1,4}[)]?[-\s./0-9]{6,15}$/;
  return phoneRegex.test(phone.trim());
};

/**
 * Validate URL format if provided.
 */
const validateUrl = (url) => {
  if (!url) return true;
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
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
    const formattedUrl =
      lower.startsWith('http://') || lower.startsWith('https://')
        ? trimmed
        : `https://${trimmed}`;
    const parsed = new URL(formattedUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (err) {
    return false;
  }
};

/**
 * Create a new Artisan Profile for an owner.
 * @param {string} ownerId - ID of authenticated OWNER
 * @param {Object} profileData - Input profile fields
 * @returns {Promise<Object>} Created profile JSON
 */
export const createProfile = async (ownerId, profileData) => {
  // Check if profile already exists for this owner
  const existingProfile = await ArtisanProfile.findOne({ ownerId });
  if (existingProfile) {
    const error = new Error('Artisan profile already exists for this owner');
    error.statusCode = 409;
    throw error;
  }

  const {
    businessName,
    businessDescription,
    craftCategory,
    contactEmail,
    contactPhone,
    address,
    city,
    state,
    country,
    postalCode,
    socialLinks,
    businessLogo,
  } = profileData;

  // Validation
  if (!businessName || typeof businessName !== 'string' || !businessName.trim()) {
    const error = new Error('Business name is required');
    error.statusCode = 400;
    throw error;
  }

  if (!craftCategory || typeof craftCategory !== 'string' || !craftCategory.trim()) {
    const error = new Error('Craft category is required');
    error.statusCode = 400;
    throw error;
  }

  if (contactEmail && !validateEmail(contactEmail)) {
    const error = new Error('Please provide a valid contact email');
    error.statusCode = 400;
    throw error;
  }

  if (contactPhone && !validatePhone(contactPhone)) {
    const error = new Error('Please provide a valid contact phone number');
    error.statusCode = 400;
    throw error;
  }

  if (socialLinks) {
    if (socialLinks.website && !validateUrl(socialLinks.website)) {
      const error = new Error('Please provide a valid website URL');
      error.statusCode = 400;
      throw error;
    }
  }

  // Ensure ownerId cannot be overwritten from payload
  const newProfile = await ArtisanProfile.create({
    ownerId,
    businessName: businessName.trim(),
    businessDescription: businessDescription ? businessDescription.trim() : '',
    craftCategory: craftCategory.trim(),
    contactEmail: contactEmail ? contactEmail.trim().toLowerCase() : '',
    contactPhone: contactPhone ? contactPhone.trim() : '',
    address: address ? address.trim() : '',
    city: city ? city.trim() : '',
    state: state ? state.trim() : '',
    country: country ? country.trim() : '',
    postalCode: postalCode ? String(postalCode).trim() : '',
    socialLinks: {
      instagram: socialLinks?.instagram ? socialLinks.instagram.trim() : '',
      whatsapp: socialLinks?.whatsapp ? socialLinks.whatsapp.trim() : '',
      facebook: socialLinks?.facebook ? socialLinks.facebook.trim() : '',
      website: socialLinks?.website ? socialLinks.website.trim() : '',
    },
    businessLogo: businessLogo ? businessLogo.trim() : '',
    isActive: true,
  });

  return newProfile.toJSON();
};

/**
 * Get Artisan Profile of the authenticated owner.
 * @param {string} ownerId - ID of authenticated OWNER
 * @returns {Promise<Object>} Profile JSON
 */
export const getProfileByOwnerId = async (ownerId) => {
  const profile = await ArtisanProfile.findOne({ ownerId });

  if (!profile) {
    const error = new Error('Artisan profile not found for this owner');
    error.statusCode = 404;
    throw error;
  }

  return profile.toJSON();
};

/**
 * Update Artisan Profile of the authenticated owner.
 * @param {string} ownerId - ID of authenticated OWNER
 * @param {Object} updateData - Fields to update
 * @returns {Promise<Object>} Updated profile JSON
 */
export const updateProfileByOwnerId = async (ownerId, updateData) => {
  const profile = await ArtisanProfile.findOne({ ownerId });

  if (!profile) {
    const error = new Error('Artisan profile not found for this owner');
    error.statusCode = 404;
    throw error;
  }

  // Disallow updates to protected system fields
  delete updateData.ownerId;
  delete updateData._id;
  delete updateData.id;
  delete updateData.createdAt;
  delete updateData.updatedAt;

  // Validate fields if supplied in update
  if (updateData.businessName !== undefined) {
    if (!updateData.businessName || typeof updateData.businessName !== 'string' || !updateData.businessName.trim()) {
      const error = new Error('Business name cannot be empty');
      error.statusCode = 400;
      throw error;
    }
    profile.businessName = updateData.businessName.trim();
  }

  if (updateData.craftCategory !== undefined) {
    if (!updateData.craftCategory || typeof updateData.craftCategory !== 'string' || !updateData.craftCategory.trim()) {
      const error = new Error('Craft category cannot be empty');
      error.statusCode = 400;
      throw error;
    }
    profile.craftCategory = updateData.craftCategory.trim();
  }

  if (updateData.contactEmail !== undefined) {
    if (updateData.contactEmail && !validateEmail(updateData.contactEmail)) {
      const error = new Error('Please provide a valid contact email');
      error.statusCode = 400;
      throw error;
    }
    profile.contactEmail = updateData.contactEmail ? updateData.contactEmail.trim().toLowerCase() : '';
  }

  if (updateData.contactPhone !== undefined) {
    if (updateData.contactPhone && !validatePhone(updateData.contactPhone)) {
      const error = new Error('Please provide a valid contact phone number');
      error.statusCode = 400;
      throw error;
    }
    profile.contactPhone = updateData.contactPhone ? updateData.contactPhone.trim() : '';
  }

  if (updateData.postalCode !== undefined) {
    profile.postalCode = updateData.postalCode ? String(updateData.postalCode).trim() : '';
  }

  if (updateData.businessDescription !== undefined) {
    profile.businessDescription = updateData.businessDescription ? updateData.businessDescription.trim() : '';
  }

  if (updateData.address !== undefined) profile.address = updateData.address ? updateData.address.trim() : '';
  if (updateData.city !== undefined) profile.city = updateData.city ? updateData.city.trim() : '';
  if (updateData.state !== undefined) profile.state = updateData.state ? updateData.state.trim() : '';
  if (updateData.country !== undefined) profile.country = updateData.country ? updateData.country.trim() : '';
  if (updateData.businessLogo !== undefined) profile.businessLogo = updateData.businessLogo ? updateData.businessLogo.trim() : '';

  if (updateData.socialLinks) {
    if (updateData.socialLinks.website && !validateUrl(updateData.socialLinks.website)) {
      const error = new Error('Please provide a valid website URL');
      error.statusCode = 400;
      throw error;
    }

    profile.socialLinks = {
      instagram: updateData.socialLinks.instagram !== undefined ? updateData.socialLinks.instagram.trim() : profile.socialLinks.instagram,
      whatsapp: updateData.socialLinks.whatsapp !== undefined ? updateData.socialLinks.whatsapp.trim() : profile.socialLinks.whatsapp,
      facebook: updateData.socialLinks.facebook !== undefined ? updateData.socialLinks.facebook.trim() : profile.socialLinks.facebook,
      website: updateData.socialLinks.website !== undefined ? updateData.socialLinks.website.trim() : profile.socialLinks.website,
    };
  }

  await profile.save();

  return profile.toJSON();
};
