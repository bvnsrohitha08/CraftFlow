import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  History,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  DEFAULT_CALENDAR_TIMEZONE,
  formatCalendarDateLabel,
  getCalendarDateString,
} from '../../services/calendarService';
import {
  useOrderSchedule,
  useUpdateOrderScheduleMutation,
} from '../../hooks/useCalendar';
import {
  Button,
  Input,
  Modal,
  Skeleton,
  StatusBadge,
  Textarea,
} from '../ui';

/**
 * Reusable modal backed by GET/PATCH /api/orders/:id/schedule for setting, updating,
 * or clearing an order's planned internal production schedule without altering
 * order status, approval status, or customer-facing delivery dates.
 */
export function ScheduleProductionModal({
  orderId,
  timeZone = DEFAULT_CALENDAR_TIMEZONE,
  onClose,
}) {
  const isOpen = Boolean(orderId);
  const { scheduleData, isLoading, isError, error, refetch } = useOrderSchedule(
    orderId,
    { enabled: isOpen }
  );
  const updateScheduleMutation = useUpdateOrderScheduleMutation(orderId);

  const [plannedStartDate, setPlannedStartDate] = useState('');
  const [plannedEndDate, setPlannedEndDate] = useState('');
  const [schedulingNotes, setSchedulingNotes] = useState('');
  const [clearReason, setClearReason] = useState('');
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!scheduleData) return;
    const sched = scheduleData.productionSchedule || {};
    setPlannedStartDate(
      sched.plannedStartDate
        ? getCalendarDateString(sched.plannedStartDate, timeZone)
        : ''
    );
    setPlannedEndDate(
      sched.plannedEndDate
        ? getCalendarDateString(sched.plannedEndDate, timeZone)
        : ''
    );
    setSchedulingNotes(sched.schedulingNotes || '');
    setClearReason('');
    setShowClearConfirm(false);
    setFormError('');
  }, [scheduleData, timeZone]);

  const hasExistingSchedule = Boolean(
    scheduleData?.productionSchedule?.plannedStartDate ||
      scheduleData?.productionSchedule?.plannedEndDate
  );

  const expectedDeliveryCal = scheduleData?.expectedDeliveryDate
    ? getCalendarDateString(scheduleData.expectedDeliveryDate, timeZone)
    : '';

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError('');

    if (!plannedStartDate || !plannedEndDate) {
      setFormError('Both planned start date and planned end date are required.');
      return;
    }

    if (plannedEndDate < plannedStartDate) {
      setFormError('Planned end date cannot precede planned start date.');
      return;
    }

    if (expectedDeliveryCal && plannedEndDate > expectedDeliveryCal) {
      setFormError(
        `Planned end date (${plannedEndDate}) cannot exceed expected delivery deadline (${expectedDeliveryCal}).`
      );
      return;
    }

    try {
      await updateScheduleMutation.mutateAsync({
        orderId,
        plannedStartDate,
        plannedEndDate,
        schedulingNotes: schedulingNotes.trim(),
      });
      toast.success('Production schedule updated.');
      onClose?.();
    } catch (err) {
      const msg = err?.message || 'Unable to save production schedule.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  const handleClearSchedule = async () => {
    setFormError('');
    if (hasExistingSchedule && !clearReason.trim()) {
      setFormError('Please provide a reason before clearing the existing schedule.');
      return;
    }

    try {
      await updateScheduleMutation.mutateAsync({
        orderId,
        clearSchedule: true,
        reason: clearReason.trim() || 'Cleared planned schedule',
      });
      toast.success('Production schedule cleared.');
      onClose?.();
    } catch (err) {
      const msg = err?.message || 'Unable to clear production schedule.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        scheduleData?.orderNumber
          ? `Schedule Production — ${scheduleData.orderNumber}`
          : 'Schedule Production'
      }
      size="lg"
    >
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-36 rounded-xl" />
        </div>
      ) : isError || !scheduleData ? (
        <div className="p-4 rounded-xl bg-semantic-error-bg border border-[#F4C2BD] text-sm text-[#B02A1E] space-y-3">
          <p>{error?.message || 'Failed to load order schedule details.'}</p>
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="p-3.5 rounded-xl bg-brand-subtle border border-brand-border flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-brand-ink">
                  {scheduleData.orderNumber}
                </span>
                <StatusBadge status={scheduleData.status} />
                <StatusBadge status={scheduleData.approvalStatus} />
              </div>
              <p className="text-xs text-brand-secondary">
                {expectedDeliveryCal ? (
                  <>
                    Expected delivery deadline:{' '}
                    <span className="font-medium text-brand-ink">
                      {formatCalendarDateLabel(
                        expectedDeliveryCal,
                        { day: 'numeric', month: 'short', year: 'numeric' },
                        timeZone
                      )}
                    </span>
                  </>
                ) : (
                  'No expected delivery deadline set on this order.'
                )}
              </p>
            </div>
            <Link
              to={ROUTES.ORDER_DETAIL.replace(':id', scheduleData.orderId)}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-teal hover:text-brand-teal-hover"
            >
              <span>Edit customer dates on Order</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {scheduleData.scheduleConflict?.hasConflict && (
            <div className="p-3.5 rounded-xl bg-semantic-warning-bg border border-[#F5D6A7] text-xs text-[#9A5409] space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Schedule Conflict Detected</span>
              </p>
              {scheduleData.scheduleConflict.conflicts.map((conflict, idx) => (
                <p key={conflict.code || idx}>{conflict.message}</p>
              ))}
            </div>
          )}

          <p className="text-xs text-brand-secondary">
            Planned production dates help organize studio crafting time internally
            and never alter customer-facing delivery deadlines or approval state.
          </p>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                type="date"
                label="Planned Start Date"
                value={plannedStartDate}
                onChange={(e) => setPlannedStartDate(e.target.value)}
                required
              />
              <Input
                type="date"
                label="Planned End Date"
                value={plannedEndDate}
                max={expectedDeliveryCal || undefined}
                onChange={(e) => setPlannedEndDate(e.target.value)}
                required
              />
            </div>

            <Textarea
              label="Scheduling Notes (Optional)"
              rows={2}
              value={schedulingNotes}
              onChange={(e) => setSchedulingNotes(e.target.value)}
              placeholder="Bench assignment, kiln firing day, curing window..."
            />

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-semantic-error-bg border border-[#F4C2BD] text-xs text-[#B02A1E]"
              >
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-border">
              <div>
                {hasExistingSchedule && !showClearConfirm && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowClearConfirm(true)}
                    leftIcon={<Trash2 className="h-3.5 w-3.5 text-[#B02A1E]" />}
                    className="text-[#B02A1E] hover:bg-semantic-error-bg"
                  >
                    Clear Schedule
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  loading={updateScheduleMutation.isPending}
                  leftIcon={<Calendar className="h-4 w-4" />}
                >
                  Save Schedule
                </Button>
              </div>
            </div>
          </form>

          {showClearConfirm && hasExistingSchedule && (
            <div className="p-4 rounded-xl bg-[#FDEDEC]/60 border border-[#F4C2BD] space-y-3">
              <p className="text-xs font-semibold text-[#B02A1E]">
                Clear existing production schedule (requires reason for audit log)
              </p>
              <Input
                label="Reason for Clearing"
                value={clearReason}
                onChange={(e) => setClearReason(e.target.value)}
                placeholder="e.g., Rescheduling studio batch after material delay"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowClearConfirm(false)}
                >
                  Keep Schedule
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={updateScheduleMutation.isPending}
                  onClick={handleClearSchedule}
                >
                  Confirm Clear
                </Button>
              </div>
            </div>
          )}

          {Array.isArray(scheduleData.productionScheduleHistory) &&
            scheduleData.productionScheduleHistory.length > 0 && (
              <div className="pt-3 border-t border-brand-border space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-brand-secondary flex items-center gap-1.5">
                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Schedule History</span>
                </h4>
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {scheduleData.productionScheduleHistory
                    .slice()
                    .reverse()
                    .map((entry) => (
                      <div
                        key={entry.id}
                        className="text-xs p-2.5 rounded-lg bg-[#F8FBFA] border border-brand-border flex items-center justify-between gap-2"
                      >
                        <div>
                          <span className="font-medium text-brand-ink">
                            {entry.eventType.replaceAll('_', ' ')}
                          </span>
                          {entry.updatedValues?.plannedStartDate && (
                            <span className="text-brand-secondary ml-2">
                              {getCalendarDateString(
                                entry.updatedValues.plannedStartDate,
                                timeZone
                              )}{' '}
                              →{' '}
                              {getCalendarDateString(
                                entry.updatedValues.plannedEndDate,
                                timeZone
                              )}
                            </span>
                          )}
                          {entry.reason && (
                            <p className="text-[11px] text-brand-secondary mt-0.5">
                              Reason: {entry.reason}
                            </p>
                          )}
                        </div>
                        <span className="text-[11px] text-brand-secondary shrink-0">
                          {entry.updatedAt
                            ? getCalendarDateString(entry.updatedAt, timeZone)
                            : ''}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
        </div>
      )}
    </Modal>
  );
}
