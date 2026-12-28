import {
  createProductTemplate,
  getProductTemplatesByOwner,
  getProductTemplateById,
  updateProductTemplateById,
  deleteProductTemplateById,
} from '../services/productTemplateService.js';

/**
 * Create a new product template for the authenticated OWNER.
 * POST /api/product-templates
 */
export const createTemplate = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const template = await createProductTemplate(ownerId, req.body);

    res.status(201).json({
      success: true,
      message: 'Product template created successfully',
      data: { template },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List product templates belonging to the authenticated OWNER.
 * GET /api/product-templates
 */
export const getTemplates = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const { category, isActive } = req.query;
    const templates = await getProductTemplatesByOwner(ownerId, { category, isActive });

    res.status(200).json({
      success: true,
      message: 'Product templates retrieved successfully',
      data: {
        templates,
        count: templates.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get a single product template belonging to the authenticated OWNER.
 * GET /api/product-templates/:id
 */
export const getTemplate = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const template = await getProductTemplateById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Product template retrieved successfully',
      data: { template },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update a product template belonging to the authenticated OWNER.
 * PATCH /api/product-templates/:id
 */
export const updateTemplate = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const template = await updateProductTemplateById(ownerId, req.params.id, req.body);

    res.status(200).json({
      success: true,
      message: 'Product template updated successfully',
      data: { template },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete a product template belonging to the authenticated OWNER.
 * DELETE /api/product-templates/:id
 */
export const deleteTemplate = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const result = await deleteProductTemplateById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Product template deleted successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
