import express from 'express';
import {
  register,
  login,
  getMe,
  updateMe,
} from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';
import { createAuthRateLimiter } from '../middleware/securityMiddleware.js';

export const createAuthRouter = (rateLimiter = createAuthRateLimiter()) => {
  const router = express.Router();

  // Public authentication routes (rate limited)
  router.post('/register', rateLimiter, register);
  router.post('/login', rateLimiter, login);

  // Protected OWNER routes
  router.get('/me', protect, authorizeRoles('OWNER'), getMe);
  router.patch('/me', protect, authorizeRoles('OWNER'), updateMe);

  return router;
};

export default createAuthRouter();
