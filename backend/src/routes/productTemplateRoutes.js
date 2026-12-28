import express from 'express';
import {
  createTemplate,
  getTemplates,
  getTemplate,
  updateTemplate,
  deleteTemplate,
} from '../controllers/productTemplateController.js';
import { protect } from '../middleware/authMiddleware.js';
import { authorizeRoles } from '../middleware/roleMiddleware.js';

const router = express.Router();

// All product template routes require an authenticated OWNER
router.use(protect, authorizeRoles('OWNER'));

router.post('/', createTemplate);
router.get('/', getTemplates);
router.get('/:id', getTemplate);
router.patch('/:id', updateTemplate);
router.delete('/:id', deleteTemplate);

export default router;
