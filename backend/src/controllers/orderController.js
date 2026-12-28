import {
  createOrder as createOrderService,
  getOrdersByOwner,
  getOrderById,
  updateOrderById,
  getOrderHistoryById,
  recordOrderApprovalById,
  getOrderApprovalById,
  getOrderProductionById,
  getOrderProductionHistoryById,
  updateItemProductionById,
  getOrderFulfilmentById,
  updateOrderFulfilmentById,
  getOrderFulfilmentHistoryById,
  updateOrderStatusById,
  deleteOrderById,
  addOrderReferenceImagesById,
  removeOrderReferenceImageById,
  getOrderReferenceImageFileById,
} from '../services/orderService.js';

/**
 * Create a new custom order for the authenticated OWNER.
 * POST /api/orders
 */
export const createOrder = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const idempotencyKey =
      req.get('Idempotency-Key') || req.body?.clientRequestId || null;
    const order = await createOrderService(ownerId, req.body, req.files || [], {
      idempotencyKey,
    });

    res.status(201).json({
      success: true,
      message: 'Order created successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List orders belonging to the authenticated OWNER.
 * GET /api/orders
 */
export const getOrders = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const {
      status,
      customerId,
      productTemplateId,
      orderNumber,
      deadlineStatus,
      fulfilmentMethod,
      paymentStatus,
      paymentDeadlineStatus,
    } = req.query;
    const orders = await getOrdersByOwner(ownerId, {
      status,
      customerId,
      productTemplateId,
      orderNumber,
      deadlineStatus,
      fulfilmentMethod,
      paymentStatus,
      paymentDeadlineStatus,
    });

    res.status(200).json({
      success: true,
      message: 'Orders retrieved successfully',
      data: {
        orders,
        count: orders.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get a single order belonging to the authenticated OWNER.
 * GET /api/orders/:id
 */
export const getOrder = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const order = await getOrderById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Order retrieved successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update permitted order details for the authenticated OWNER.
 * PATCH /api/orders/:id
 */
export const updateOrder = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const order = await updateOrderById(ownerId, req.params.id, req.body);

    res.status(200).json({
      success: true,
      message: 'Order updated successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve modification history for an order belonging to the authenticated OWNER.
 * GET /api/orders/:id/history
 */
export const getOrderHistory = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const history = await getOrderHistoryById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Order modification history retrieved successfully',
      data: history,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Record manual customer approval or rejection for an order.
 * PATCH /api/orders/:id/approval
 */
export const updateOrderApproval = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const order = await recordOrderApprovalById(ownerId, req.params.id, req.body);

    res.status(200).json({
      success: true,
      message: 'Order approval recorded successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve approval details and approval history for an order.
 * GET /api/orders/:id/approval
 */
export const getOrderApproval = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const approval = await getOrderApprovalById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Order approval details retrieved successfully',
      data: approval,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve item-level production details and summary for an order.
 * GET /api/orders/:id/production
 */
export const getOrderProduction = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const production = await getOrderProductionById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Order production details retrieved successfully',
      data: production,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve embedded production history for an order.
 * GET /api/orders/:id/production/history
 */
export const getOrderProductionHistory = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const history = await getOrderProductionHistoryById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Order production history retrieved successfully',
      data: history,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update completed quantity and/or production notes for a single item.
 * PATCH /api/orders/:id/items/:itemId/production
 */
export const updateItemProduction = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const order = await updateItemProductionById(
      ownerId,
      req.params.id,
      req.params.itemId,
      req.body
    );

    res.status(200).json({
      success: true,
      message: 'Item production updated successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve fulfilment details and calculated summary for an order.
 * GET /api/orders/:id/fulfilment
 */
export const getOrderFulfilment = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const fulfilment = await getOrderFulfilmentById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Order fulfilment details retrieved successfully',
      data: fulfilment,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update permitted fulfilment details for an order.
 * PATCH /api/orders/:id/fulfilment
 */
export const updateOrderFulfilment = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const order = await updateOrderFulfilmentById(ownerId, req.params.id, req.body);

    res.status(200).json({
      success: true,
      message: 'Order fulfilment updated successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve embedded fulfilment history for an order.
 * GET /api/orders/:id/fulfilment/history
 */
export const getOrderFulfilmentHistory = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const history = await getOrderFulfilmentHistoryById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Order fulfilment history retrieved successfully',
      data: history,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update order status for the authenticated OWNER.
 * PATCH /api/orders/:id/status
 */
export const updateOrderStatus = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const order = await updateOrderStatusById(
      ownerId,
      req.params.id,
      req.body?.status,
      {
        reason: req.body?.reason,
        reopenReason: req.body?.reopenReason,
        eventDate: req.body?.eventDate,
        actualDate: req.body?.actualDate,
        dispatchedAt: req.body?.dispatchedAt,
        deliveredAt: req.body?.deliveredAt,
        pickedUpAt: req.body?.pickedUpAt,
        completedAt: req.body?.completedAt,
        receivedBy: req.body?.receivedBy,
        notes: req.body?.notes,
      }
    );

    res.status(200).json({
      success: true,
      message: 'Order status updated successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete an order belonging to the authenticated OWNER when permitted by lifecycle.
 * DELETE /api/orders/:id
 */
export const deleteOrder = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const result = await deleteOrderById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Order deleted successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Add one or more reference images at order-level or item-level.
 * POST /api/orders/:id/reference-images
 */
export const addOrderReferenceImages = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const order = await addOrderReferenceImagesById(ownerId, req.params.id, {
      files: req.files || [],
      scope: req.body?.scope,
      itemId: req.body?.itemId,
      captions: req.body?.captions,
      reason: req.body?.reason,
    });

    res.status(200).json({
      success: true,
      message: 'Reference images added successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Remove a reference image from an order or item.
 * DELETE /api/orders/:id/reference-images/:imageId
 */
export const removeOrderReferenceImage = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const order = await removeOrderReferenceImageById(
      ownerId,
      req.params.id,
      req.params.imageId,
      req.body?.reason ?? req.query?.reason
    );

    res.status(200).json({
      success: true,
      message: 'Reference image removed successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Stream an authorized reference image belonging to an owned order.
 * GET /api/orders/:id/reference-images/:imageId/file
 */
export const getOrderReferenceImageFile = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const fileData = await getOrderReferenceImageFileById(
      ownerId,
      req.params.id,
      req.params.imageId
    );

    res.setHeader('Content-Type', fileData.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${fileData.originalFilename.replace(/"/g, '')}"`
    );
    res.status(200).send(fileData.buffer);
  } catch (error) {
    next(error);
  }
};
