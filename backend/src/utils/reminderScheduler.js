import { evaluateDueReminders } from '../services/notificationService.js';
import { DEFAULT_DEADLINE_TIMEZONE } from './deadline.js';

let activeTimer = null;
let isEvaluating = false;
let activeRunOptions = null;

/**
 * Parses Step 9 scheduler environment configuration safely with fallbacks.
 * @returns {{ enabled: boolean, intervalMinutes: number, intervalMs: number, reminderTime: string, timeZone: string }}
 */
export const getSchedulerConfig = () => {
  const enabled = String(process.env.CRAFTFLOW_REMINDERS_ENABLED ?? 'true').toLowerCase() !== 'false';
  const rawMinutes = Number(process.env.CRAFTFLOW_REMINDER_INTERVAL_MINUTES);
  const intervalMinutes = Number.isFinite(rawMinutes) && rawMinutes > 0 ? rawMinutes : 15;
  const rawReminderTime = String(process.env.CRAFTFLOW_REMINDER_TIME || '09:00').trim();
  const reminderTime = /^([01]?\d|2[0-3]):[0-5]\d$/.test(rawReminderTime) ? rawReminderTime : '09:00';
  const timeZone = String(process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE).trim() || DEFAULT_DEADLINE_TIMEZONE;

  return {
    enabled,
    intervalMinutes,
    intervalMs: Math.round(intervalMinutes * 60 * 1000),
    reminderTime,
    timeZone,
  };
};

/**
 * Runs a single reminder evaluation pass with overlap protection and error isolation.
 * @param {object} options
 * @returns {Promise<object>}
 */
export const runScheduledEvaluation = async ({
  now,
  respectReminderTime = false,
  reminderTime,
  timeZone,
  batchSize = 100,
  ownerId = null,
  evaluator = evaluateDueReminders,
} = {}) => {
  if (isEvaluating) {
    return {
      status: 'skipped',
      skippedOverlap: true,
    };
  }

  isEvaluating = true;
  const config = getSchedulerConfig();

  try {
    const summary = await evaluator({
      now: now || new Date(),
      timeZone: timeZone || config.timeZone,
      respectReminderTime,
      reminderTime: reminderTime || config.reminderTime,
      batchSize,
      ownerId,
    });

    return {
      status: 'completed',
      skippedOverlap: false,
      summary,
    };
  } catch (error) {
    console.error(`Reminder scheduler evaluation error: ${error.message}`);
    return {
      status: 'error',
      skippedOverlap: false,
      error: error.message,
    };
  } finally {
    isEvaluating = false;
  }
};

/**
 * Stops the background reminder scheduler if running.
 * @returns {boolean}
 */
export const stopReminderScheduler = () => {
  if (!activeTimer) {
    activeRunOptions = null;
    return false;
  }

  clearInterval(activeTimer);
  activeTimer = null;
  activeRunOptions = null;
  return true;
};

/**
 * Returns whether the background reminder interval is currently active.
 * @returns {boolean}
 */
export const isReminderSchedulerRunning = () => activeTimer !== null;

/**
 * Starts the background reminder scheduler.
 * Uses timer.unref() so background intervals never keep standalone scripts or test processes alive.
 * @param {object} options
 * @returns {Promise<{ started: boolean, reason?: string, config: object, initialResult?: object, stop: Function }>}
 */
export const startReminderScheduler = async ({
  runImmediately = true,
  evaluator = evaluateDueReminders,
  intervalMs,
  enabled,
  reminderTime,
  timeZone,
  batchSize = 100,
} = {}) => {
  const baseConfig = getSchedulerConfig();
  const effectiveConfig = {
    enabled: typeof enabled === 'boolean' ? enabled : baseConfig.enabled,
    intervalMs: Number.isFinite(intervalMs) && intervalMs > 0 ? intervalMs : baseConfig.intervalMs,
    reminderTime: reminderTime || baseConfig.reminderTime,
    timeZone: timeZone || baseConfig.timeZone,
    batchSize,
  };

  if (!effectiveConfig.enabled) {
    return {
      started: false,
      reason: 'disabled',
      config: effectiveConfig,
      stop: stopReminderScheduler,
    };
  }

  if (activeTimer) {
    stopReminderScheduler();
  }

  activeRunOptions = {
    evaluator,
    reminderTime: effectiveConfig.reminderTime,
    timeZone: effectiveConfig.timeZone,
    batchSize: effectiveConfig.batchSize,
  };

  // Recover missed reminders immediately on startup without waiting for reminderTime.
  let initialResult = null;
  if (runImmediately) {
    initialResult = await runScheduledEvaluation({
      respectReminderTime: false,
      ...activeRunOptions,
    });
  }

  activeTimer = setInterval(() => {
    void runScheduledEvaluation({
      respectReminderTime: false,
      ...activeRunOptions,
    });
  }, effectiveConfig.intervalMs);

  if (typeof activeTimer.unref === 'function') {
    activeTimer.unref();
  }

  return {
    started: true,
    config: effectiveConfig,
    initialResult,
    stop: stopReminderScheduler,
  };
};
