import express from 'express';
import {
  createCustomer,
  getCustomers,
  getCustomer,
  updateCustomer,
  deleteCustomer,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
} from '../controllers/customerController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

// All customer routes require an authenticated OWNER
router.use(protect, authorizeRoles('OWNER'));

// Customer CRUD routes
router.post('/', createCustomer);
router.get('/', getCustomers);
router.get('/:id', getCustomer);
router.patch('/:id', updateCustomer);
router.delete('/:id', deleteCustomer);

// Nested address management routes
router.post('/:id/addresses', addAddress);
router.patch('/:id/addresses/:addressId', updateAddress);
router.delete('/:id/addresses/:addressId', deleteAddress);
router.patch('/:id/addresses/:addressId/default', setDefaultAddress);

export default router;
