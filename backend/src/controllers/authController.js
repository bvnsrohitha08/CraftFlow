import {
  registerUser,
  loginUser,
  updateUserProfile,
} from '../services/authService.js';

/**
 * Register a new OWNER user.
 * POST /api/auth/register
 */
export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const result = await registerUser({ name, email, password });

    res.status(201).json({
      success: true,
      message: 'Artisan owner registered successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Login OWNER user.
 * POST /api/auth/login
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const result = await loginUser({ email, password });

    res.status(200).json({
      success: true,
      message: 'Login successful',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get currently authenticated user profile.
 * GET /api/auth/me
 */
export const getMe = async (req, res, next) => {
  try {
    res.status(200).json({
      success: true,
      message: 'User profile retrieved successfully',
      data: {
        user: req.user,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update permitted personal profile fields (name) for the authenticated OWNER.
 * PATCH /api/auth/me
 */
export const updateMe = async (req, res, next) => {
  try {
    const user = await updateUserProfile(req.user.id, { name: req.body?.name });
    res.status(200).json({
      success: true,
      message: 'Account profile updated successfully',
      data: { user },
    });
  } catch (error) {
    next(error);
  }
};
