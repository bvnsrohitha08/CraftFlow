import express from 'express';
import {
  getEvents,
  getUnscheduled,
  getWorkload,
} from '../controllers/calendarController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(protect, authorizeRoles('OWNER'));

router.get('/events', getEvents);
router.get('/workload', getWorkload);
router.get('/unscheduled', getUnscheduled);

export default router;
