import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Clock,
  ExternalLink,
  Package,
  Truck,
  User,
  Wrench,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import {
  CALENDAR_EVENT_TYPE_META,
  DEFAULT_CALENDAR_TIMEZONE,
  SCHEDULING_ELIGIBLE_ORDER_STATUSES,
  diffCalendarDays,
  formatCalendarDateLabel,
  getCalendarDateString,
} from '../../services/calendarService';
import { useOrderDetail } from '../../hooks/useOrders';
import {
  Button,
  ProgressBar,
  StatusBadge,
} from '../ui';
import { cn } from '../../utils/cn';

const PRODUCTION_MODAL_ELIGIBLE_STATUSES = new Set([
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
  'READY_FOR_DELIVERY',
]);

const FULFILMENT_METHOD_LABELS = {
  COURIER: 'Courier Shipping',
  LOCAL_DELIVERY: 'Local Delivery',
  CUSTOMER_PICKUP: 'Customer Pickup',
};

const formatRelativeDayTag = (selectedDate, todayDate) => {
  const diff = diffCalendarDays(selectedDate, todayDate);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff < 0) return `${Math.abs(diff)}d ago`;
  return `In ${diff}d`;
};

const buildProductSummaryText = (order, event) => {
  const templateName =
    event?.productTemplateName ||
    order?.templateSnapshot?.templateName ||
    'Custom Order';
  const items = order?.items || [];
  if (items.length === 0) {
    return templateName;
  }
  const totalQty =
    order?.productionSummary?.totalOrderedQuantity ??
    items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const itemLabel = items.length === 1 ? '1 line item' : `${items.length} line items`;
  return `${templateName} · ${totalQty} ${totalQty === 1 ? 'unit' : 'units'} (${itemLabel})`;
};

/**
 * Displays all events for the selected calendar date and detailed metadata for the active event.
 */
export function CalendarEventInspector({
  selectedDate,
  todayDate,
  selectedDateEvents = [],
  dayWorkload = null,
  selectedEvent = null,
  ordersById = new Map(),
  timeZone = DEFAULT_CALENDAR_TIMEZONE,
  onSelectEvent,
  onOpenProductionWorkspace,
  onOpenScheduleModal,
}) {
  const cachedOrder = selectedEvent?.orderId
    ? ordersById.get(selectedEvent.orderId) || null
    : null;

  const { order: detailedOrder } = useOrderDetail(selectedEvent?.orderId, {
    enabled: Boolean(selectedEvent?.orderId),
  });

  const activeOrder = detailedOrder || cachedOrder;

  const selectedDateHeading = selectedDate
    ? formatCalendarDateLabel(
        selectedDate,
        { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' },
        timeZone
      )
    : 'Select a date';

  const relTag = selectedDate ? formatRelativeDayTag(selectedDate, todayDate) : '';

  const eventMeta = selectedEvent
    ? CALENDAR_EVENT_TYPE_META[selectedEvent.eventType] || {
        label: selectedEvent.eventType,
        pillClass: 'bg-[#EEF4F2] text-[#4B5E59] border-brand-border',
        dotColor: '#287D78',
      }
    : null;

  const orderStatus =
    activeOrder?.status || selectedEvent?.currentOrderStatus || 'NEW';
  const approvalStatus = activeOrder?.approvalStatus || null;
  const fulfilmentMethod = activeOrder?.fulfilment?.method || null;
  const productionProgress =
    activeOrder?.productionSummary?.productionProgressPercentage ??
    selectedEvent?.productionProgress ??
    0;
  const orderedQty = activeOrder?.productionSummary?.totalOrderedQuantity ?? null;
  const completedQty = activeOrder?.productionSummary?.totalCompletedQuantity ?? null;

  const deliveryCalDate = activeOrder?.expectedDeliveryDate
    ? getCalendarDateString(activeOrder.expectedDeliveryDate, timeZone)
    : null;
  const pickupCalDate = activeOrder?.fulfilment?.scheduledPickupDate
    ? getCalendarDateString(activeOrder.fulfilment.scheduledPickupDate, timeZone)
    : null;

  const urgencyBadgeStatus =
    selectedEvent?.eventStatus === 'UPCOMING' &&
    selectedEvent?.calendarDate &&
    todayDate
      ? (() => {
          const daysLeft = diffCalendarDays(selectedEvent.calendarDate, todayDate);
          return daysLeft !== null && daysLeft > 0 && daysLeft <= 3
            ? 'DUE_SOON'
            : 'UPCOMING';
        })()
      : selectedEvent?.eventStatus || 'UPCOMING';

  const canOpenProduction =
    Boolean(selectedEvent?.orderId) &&
    PRODUCTION_MODAL_ELIGIBLE_STATUSES.has(orderStatus);
  const canScheduleProduction =
    Boolean(selectedEvent?.orderId) &&
    SCHEDULING_ELIGIBLE_ORDER_STATUSES.has(orderStatus);

  return (
    <div className="space-y-4">
      {/* Selected Date Event List */}
      <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card">
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-brand-border">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-brand-ink leading-snug">
                {selectedDateHeading}
              </h2>
              {relTag && (
                <span
                  className={cn(
                    'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border',
                    relTag === 'Today'
                      ? 'bg-[#FCEBE5] text-[#B8442F] border-[#F5C4B6]'
                      : 'bg-[#EEF4F2] text-brand-secondary border-brand-border'
                  )}
                >
                  {relTag}
                </span>
              )}
            </div>
            <p className="text-xs text-brand-secondary mt-0.5">
              {selectedDateEvents.length === 0
                ? 'No scheduled commitments on this date.'
                : `${selectedDateEvents.length} ${
                    selectedDateEvents.length === 1 ? 'event' : 'events'
                  } matching current filters`}
            </p>
          </div>
          <Calendar className="h-5 w-5 text-brand-teal shrink-0 mt-0.5" aria-hidden="true" />
        </div>

        {dayWorkload &&
          (dayWorkload.scheduledProductionOrdersCount > 0 ||
            dayWorkload.conflictingOrdersCount > 0) && (
            <div className="mt-3 p-2.5 rounded-xl bg-brand-subtle border border-brand-border text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-brand-ink">
                <span className="font-semibold">
                  {dayWorkload.scheduledProductionOrdersCount}
                </span>{' '}
                planned production{' '}
                {dayWorkload.scheduledProductionOrdersCount === 1
                  ? 'order'
                  : 'orders'}
                {dayWorkload.scheduledOrdersRemainingQuantity > 0
                  ? ` (${dayWorkload.scheduledOrdersRemainingQuantity} remaining units)`
                  : ''}
              </span>
              {dayWorkload.conflictingOrdersCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[#9A5409] font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {dayWorkload.conflictingOrdersCount} schedule conflict
                  </span>
                </span>
              )}
            </div>
          )}

        {selectedDateEvents.length === 0 ? (
          <div className="py-6 text-center text-xs text-brand-secondary">
            Select another highlighted calendar date or clear active filters to view
            order deadlines, pickups, and schedules.
          </div>
        ) : (
          <ul className="mt-3 space-y-2 max-h-64 overflow-y-auto pr-0.5">
            {selectedDateEvents.map((ev) => {
              const typeMeta = CALENDAR_EVENT_TYPE_META[ev.eventType] || {
                label: ev.eventType,
                pillClass: 'bg-[#EEF4F2] text-[#4B5E59] border-brand-border',
                dotColor: '#287D78',
              };
              const isActive = selectedEvent?.eventId === ev.eventId;

              return (
                <li key={ev.eventId}>
                  <button
                    type="button"
                    onClick={() => onSelectEvent?.(ev)}
                    className={cn(
                      'w-full text-left p-3 rounded-xl border transition-colors cursor-pointer',
                      isActive
                        ? 'bg-[#EAF5F1] border-brand-teal ring-1 ring-brand-teal/25'
                        : 'bg-[#FAFCFB] border-brand-border hover:bg-[#F3F9F7]'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border',
                              typeMeta.pillClass
                            )}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: typeMeta.dotColor }}
                              aria-hidden="true"
                            />
                            {typeMeta.label}
                          </span>
                          <StatusBadge status={ev.eventStatus} size="sm" />
                        </div>
                        <p className="text-sm font-semibold text-brand-ink mt-1.5 truncate">
                          {ev.orderNumber} · {ev.customerName}
                        </p>
                        <p className="text-xs text-brand-secondary truncate">
                          {ev.productTemplateName}
                        </p>
                      </div>
                      <StatusBadge
                        status={ev.currentOrderStatus}
                        size="sm"
                        className="shrink-0"
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Selected Event Full Details Card */}
      <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card">
        {!selectedEvent ? (
          <div className="py-6 text-center space-y-1.5">
            <Package className="h-6 w-6 text-brand-teal mx-auto opacity-80" aria-hidden="true" />
            <p className="text-sm font-semibold text-brand-ink">Event Details</p>
            <p className="text-xs text-brand-secondary">
              Select a date or click any event above to inspect order details,
              production progress, approval status, and quick actions.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-brand-border">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  {eventMeta && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border',
                        eventMeta.pillClass
                      )}
                    >
                      {eventMeta.label}
                    </span>
                  )}
                  <StatusBadge status={urgencyBadgeStatus} />
                </div>
                <h3 className="font-display text-lg font-bold text-brand-ink break-words">
                  {selectedEvent.orderNumber}
                </h3>
              </div>
              <StatusBadge status={orderStatus} size="md" className="shrink-0" />
            </div>

            {selectedEvent.hasScheduleConflict && (
              <div className="p-2.5 rounded-xl bg-semantic-warning-bg border border-[#F5D6A7] text-xs text-[#9A5409] flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Planned production ends after delivery deadline.</span>
              </div>
            )}

            <dl className="space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-brand-secondary flex items-center gap-1.5 shrink-0">
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Customer</span>
                </dt>
                <dd className="font-medium text-brand-ink text-right break-words">
                  {selectedEvent.customerName}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-3">
                <dt className="text-brand-secondary flex items-center gap-1.5 shrink-0">
                  <Package className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Product</span>
                </dt>
                <dd className="font-medium text-brand-ink text-right break-words">
                  {buildProductSummaryText(activeOrder, selectedEvent)}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-3">
                <dt className="text-brand-secondary flex items-center gap-1.5 shrink-0">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {selectedEvent.eventType === 'CUSTOMER_PICKUP'
                      ? 'Scheduled Pickup'
                      : selectedEvent.eventType === 'PAYMENT_DUE'
                        ? 'Payment Due'
                        : selectedEvent.eventType === 'PRODUCTION_START'
                          ? 'Planned Start'
                          : selectedEvent.eventType === 'PRODUCTION_END'
                            ? 'Planned End'
                            : 'Expected Delivery'}
                  </span>
                </dt>
                <dd className="font-medium text-brand-ink text-right">
                  {formatCalendarDateLabel(
                    selectedEvent.calendarDate,
                    { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
                    timeZone
                  )}
                </dd>
              </div>

              {selectedEvent.eventType !== 'ORDER_DEADLINE' && deliveryCalDate && (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-brand-secondary shrink-0">
                    Order Delivery Due
                  </dt>
                  <dd className="font-medium text-brand-ink text-right">
                    {formatCalendarDateLabel(
                      deliveryCalDate,
                      { day: 'numeric', month: 'short', year: 'numeric' },
                      timeZone
                    )}
                  </dd>
                </div>
              )}

              {selectedEvent.eventType !== 'CUSTOMER_PICKUP' && pickupCalDate && (
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-brand-secondary shrink-0">
                    Scheduled Pickup
                  </dt>
                  <dd className="font-medium text-brand-ink text-right">
                    {formatCalendarDateLabel(
                      pickupCalDate,
                      { day: 'numeric', month: 'short', year: 'numeric' },
                      timeZone
                    )}
                  </dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <dt className="text-brand-secondary shrink-0">
                  Customer Approval
                </dt>
                <dd>
                  {approvalStatus ? (
                    <span className="inline-flex items-center gap-1.5">
                      <StatusBadge status={approvalStatus} size="sm" />
                      {activeOrder?.customerRevisionNumber ? (
                        <span className="text-[11px] text-brand-secondary">
                          v{activeOrder.customerRevisionNumber}
                        </span>
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-brand-secondary">—</span>
                  )}
                </dd>
              </div>

              <div className="flex items-start justify-between gap-3">
                <dt className="text-brand-secondary flex items-center gap-1.5 shrink-0">
                  <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Fulfilment</span>
                </dt>
                <dd className="font-medium text-brand-ink text-right">
                  {fulfilmentMethod
                    ? FULFILMENT_METHOD_LABELS[fulfilmentMethod] || fulfilmentMethod
                    : 'Not configured'}
                  {fulfilmentMethod === 'CUSTOMER_PICKUP' &&
                    activeOrder?.fulfilment?.pickupLocation && (
                      <span className="block text-[11px] font-normal text-brand-secondary">
                        {activeOrder.fulfilment.pickupLocation}
                      </span>
                    )}
                </dd>
              </div>
            </dl>

            <div className="pt-2 border-t border-brand-border space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-brand-secondary font-medium">
                  Production Completion
                </span>
                <span className="font-semibold text-brand-ink">
                  {Math.round(Number(productionProgress || 0))}%
                  {orderedQty !== null && completedQty !== null
                    ? ` (${completedQty}/${orderedQty} units)`
                    : ''}
                </span>
              </div>
              <ProgressBar value={Number(productionProgress || 0)} />
            </div>

            <div className="pt-2 flex flex-col gap-2">
              <Link
                to={ROUTES.ORDER_DETAIL.replace(':id', selectedEvent.orderId)}
                className="w-full"
              >
                <Button
                  variant="primary"
                  size="sm"
                  className="w-full"
                  rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                >
                  View Order
                </Button>
              </Link>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {canOpenProduction && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onOpenProductionWorkspace?.(selectedEvent.orderId)}
                    leftIcon={<Wrench className="h-3.5 w-3.5" />}
                    className={!canScheduleProduction ? 'sm:col-span-2' : ''}
                  >
                    Production
                  </Button>
                )}

                {canScheduleProduction && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => onOpenScheduleModal?.(selectedEvent.orderId)}
                    leftIcon={<Calendar className="h-3.5 w-3.5" />}
                    className={!canOpenProduction ? 'sm:col-span-2' : ''}
                  >
                    Schedule Work
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
