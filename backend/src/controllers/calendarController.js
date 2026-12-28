import {
  getCalendarEvents,
  getCalendarWorkload,
  getOrderScheduleById,
  getUnscheduledOrders,
  updateOrderScheduleById,
} from '../services/calendarService.js';

/**
 * Retrieve calendar events within a selected view or custom date range.
 * GET /api/calendar/events
 */
export const getEvents = async (req, res, next) => {
  try {
    const result = await getCalendarEvents(req.user.id, req.query);
    res.status(200).json({
      success: true,
      message: 'Calendar events retrieved successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve daily workload summaries across the selected calendar range.
 * GET /api/calendar/workload
 */
export const getWorkload = async (req, res, next) => {
  try {
    const result = await getCalendarWorkload(req.user.id, req.query);
    res.status(200).json({
      success: true,
      message: 'Calendar workload retrieved successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve active orders requiring production without a complete schedule.
 * GET /api/calendar/unscheduled
 */
export const getUnscheduled = async (req, res, next) => {
  try {
    const result = await getUnscheduledOrders(req.user.id);
    res.status(200).json({
      success: true,
      message: 'Unscheduled production orders retrieved successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Retrieve planned production schedule, conflict indicators, and history for an order.
 * GET /api/orders/:id/schedule
 */
export const getOrderSchedule = async (req, res, next) => {
  try {
    const schedule = await getOrderScheduleById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      message: 'Order production schedule retrieved successfully',
      data: schedule,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Create, update, or clear planned production schedule for an order.
 * PATCH /api/orders/:id/schedule
 */
export const updateOrderSchedule = async (req, res, next) => {
  try {
    const order = await updateOrderScheduleById(
      req.user.id,
      req.params.id,
      req.body
    );
    res.status(200).json({
      success: true,
      message: 'Order production schedule updated successfully',
      data: { order },
    });
  } catch (error) {
    next(error);
  }
};
