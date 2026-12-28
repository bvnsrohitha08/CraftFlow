import express from 'express';
import {
  createProfile,
  getMyProfile,
  updateMyProfile,
} from '../controllers/artisanProfileController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

// Protected routes (OWNER role required)
router.post('/', protect, authorizeRoles('OWNER'), createProfile);
router.get('/me', protect, authorizeRoles('OWNER'), getMyProfile);
router.patch('/me', protect, authorizeRoles('OWNER'), updateMyProfile);

export default router;
