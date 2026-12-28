import express from 'express';
import {
  getDashboard,
  getDeadlinesStats,
  getFinanceStats,
  getFulfilmentStats,
  getOrdersAnalytics,
  getOverview,
  getProductionStats,
} from '../controllers/dashboardController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

router.use(protect, authorizeRoles('OWNER'));

router.get('/', getDashboard);
router.get('/overview', getOverview);
router.get('/orders', getOrdersAnalytics);
router.get('/production', getProductionStats);
router.get('/deadlines', getDeadlinesStats);
router.get('/finance', getFinanceStats);
router.get('/fulfilment', getFulfilmentStats);

export default router;
