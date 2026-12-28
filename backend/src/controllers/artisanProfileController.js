import {
  createProfile as createProfileService,
  getProfileByOwnerId,
  updateProfileByOwnerId,
} from '../services/artisanProfileService.js';

/**
 * Create Artisan Profile for the authenticated owner.
 * POST /api/artisan-profile
 */
export const createProfile = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const profile = await createProfileService(ownerId, req.body);

    res.status(201).json({
      success: true,
      message: 'Artisan profile created successfully',
      data: {
        profile,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get Artisan Profile of the authenticated owner.
 * GET /api/artisan-profile/me
 */
export const getMyProfile = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const profile = await getProfileByOwnerId(ownerId);

    res.status(200).json({
      success: true,
      message: 'Artisan profile retrieved successfully',
      data: {
        profile,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update Artisan Profile of the authenticated owner.
 * PATCH /api/artisan-profile/me
 */
export const updateMyProfile = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const profile = await updateProfileByOwnerId(ownerId, req.body);

    res.status(200).json({
      success: true,
      message: 'Artisan profile updated successfully',
      data: {
        profile,
      },
    });
  } catch (error) {
    next(error);
  }
};
