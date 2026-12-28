import {
  getOwnerNotifications,
  getOwnerNotificationSummary,
  getOwnerNotificationById,
  markNotificationReadById,
  markAllOwnerNotificationsRead,
} from '../services/notificationService.js';

/**
 * Retrieve notifications for the authenticated OWNER.
 * GET /api/notifications
 */
export const getNotifications = async (req, res, next) => {
  try {
    const { isRead, isResolved, type, priority, orderId, page, limit } = req.query;
    const result = await getOwnerNotifications(req.user.id, {
      isRead,
      isResolved,
      type,
      priority,
      orderId,
      page,
      limit,
    });

    res.status(200).json({
      success: true,
      message: 'Notifications retrieved successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve notification summary counts for the authenticated OWNER.
 * GET /api/notifications/summary
 */
export const getNotificationSummary = async (req, res, next) => {
  try {
    const summary = await getOwnerNotificationSummary(req.user.id);
    res.status(200).json({
      success: true,
      message: 'Notification summary retrieved successfully',
      data: { summary },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Mark all unread notifications as read for the authenticated OWNER.
 * PATCH /api/notifications/read-all
 */
export const markAllNotificationsRead = async (req, res, next) => {
  try {
    const result = await markAllOwnerNotificationsRead(req.user.id);
    res.status(200).json({
      success: true,
      message: 'All unread notifications marked as read',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve a single notification belonging to the authenticated OWNER.
 * GET /api/notifications/:id
 */
export const getNotification = async (req, res, next) => {
  try {
    const notification = await getOwnerNotificationById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      message: 'Notification retrieved successfully',
      data: { notification },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Mark an individual notification as read for the authenticated OWNER.
 * PATCH /api/notifications/:id/read
 */
export const markNotificationRead = async (req, res, next) => {
  try {
    const notification = await markNotificationReadById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      message: 'Notification marked as read',
      data: { notification },
    });
  } catch (error) {
    next(error);
  }
};
