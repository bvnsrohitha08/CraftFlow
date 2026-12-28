import express from 'express';
import {
  createOrder,
  getOrders,
  getOrder,
  updateOrder,
  getOrderHistory,
  updateOrderApproval,
  getOrderApproval,
  getOrderProduction,
  getOrderProductionHistory,
  updateItemProduction,
  getOrderFulfilment,
  updateOrderFulfilment,
  getOrderFulfilmentHistory,
  updateOrderStatus,
  deleteOrder,
  addOrderReferenceImages,
  removeOrderReferenceImage,
  getOrderReferenceImageFile,
} from '../controllers/orderController.js';
import {
  optionalOrderMultipartUpload,
  uploadReferenceImagesMiddleware,
} from '../middleware/uploadMiddleware.js';
import {
  getOrderFinance,
  updateOrderPricing,
  getOrderPayments,
  recordOrderPayment,
  voidOrderPayment,
  getOrderExpenses,
  recordOrderExpense,
  voidOrderExpense,
  getOrderFinancialHistory,
} from '../controllers/financeController.js';
import {
  getOrderSchedule,
  updateOrderSchedule,
} from '../controllers/calendarController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

// All order routes require an authenticated OWNER
router.use(protect, authorizeRoles('OWNER'));

router.post('/', optionalOrderMultipartUpload, createOrder);
router.get('/', getOrders);
router.get('/:id', getOrder);
router.patch('/:id', updateOrder);
router.post('/:id/reference-images', uploadReferenceImagesMiddleware, addOrderReferenceImages);
router.get('/:id/reference-images/:imageId/file', getOrderReferenceImageFile);
router.delete('/:id/reference-images/:imageId', removeOrderReferenceImage);
router.get('/:id/history', getOrderHistory);
router.patch('/:id/approval', updateOrderApproval);
router.get('/:id/approval', getOrderApproval);
router.get('/:id/production', getOrderProduction);
router.get('/:id/production/history', getOrderProductionHistory);
router.patch('/:id/items/:itemId/production', updateItemProduction);
router.get('/:id/schedule', getOrderSchedule);
router.patch('/:id/schedule', updateOrderSchedule);
router.get('/:id/fulfilment', getOrderFulfilment);
router.patch('/:id/fulfilment', updateOrderFulfilment);
router.get('/:id/fulfilment/history', getOrderFulfilmentHistory);
router.get('/:id/finance', getOrderFinance);
router.patch('/:id/pricing', updateOrderPricing);
router.get('/:id/payments', getOrderPayments);
router.post('/:id/payments', recordOrderPayment);
router.patch('/:id/payments/:paymentId/void', voidOrderPayment);
router.get('/:id/expenses', getOrderExpenses);
router.post('/:id/expenses', recordOrderExpense);
router.patch('/:id/expenses/:expenseId/void', voidOrderExpense);
router.get('/:id/finance/history', getOrderFinancialHistory);
router.patch('/:id/status', updateOrderStatus);
router.delete('/:id', deleteOrder);

export default router;
