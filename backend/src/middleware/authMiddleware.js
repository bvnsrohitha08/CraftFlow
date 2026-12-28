import { verifyToken } from '../utils/jwt.js';
import User from '../models/User.js';

/**
 * Protect routes by verifying JWT in Authorization header and attaching active user to req.user.
 */
export const protect = async (req, res, next) => {
  try {
    let token;

    if (
      req.headers.authorization &&
      req.headers.authorization.startsWith('Bearer')
    ) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required. No token provided.',
      });
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch (err) {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired token.',
      });
    }

    // Retrieve corresponding user from database
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User belonging to this token no longer exists.',
      });
    }

    if (user.role !== 'OWNER') {
      return res.status(401).json({
        success: false,
        message: 'Access restricted to artisan owner accounts.',
      });
    }

    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'User account is inactive.',
      });
    }

    // Attach safe user profile to req.user
    req.user = user.toJSON();

    next();
  } catch (error) {
    next(error);
  }
};
