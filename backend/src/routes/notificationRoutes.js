import express from 'express';
import {
  getNotifications,
  getNotificationSummary,
  markAllNotificationsRead,
  getNotification,
  markNotificationRead,
} from '../controllers/notificationController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

// All notification routes require an authenticated OWNER
router.use(protect, authorizeRoles('OWNER'));

// Static routes registered before dynamic :id routes
router.get('/', getNotifications);
router.get('/summary', getNotificationSummary);
router.patch('/read-all', markAllNotificationsRead);

// Dynamic notification routes
router.get('/:id', getNotification);
router.patch('/:id/read', markNotificationRead);

export default router;
