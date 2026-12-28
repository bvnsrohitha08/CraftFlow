import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  History,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  ShieldAlert,
  Truck,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  FULFILMENT_METHOD_LABELS,
  getSafeTrackingUrl,
  isOrderCurrentRevisionApproved,
} from '../../services/orderService';
import {
  useOrderDetail,
  useOrderFulfilment,
  useOrderFulfilmentHistory,
  useUpdateOrderStatusMutation,
} from '../../hooks/useOrders';
import { formatDate } from '../../utils/formatters';
import {
  Button,
  ConfirmationDialog,
  ErrorState,
  Modal,
  ProgressBar,
  Skeleton,
  StatusBadge,
} from '../ui';
import { OrderApprovalModal } from '../orders/OrderApprovalModal';
import { OrderFulfilmentActionModal } from '../orders/OrderFulfilmentActionModal';

const formatAddressSnapshot = (addr) => {
  if (!addr || !addr.addressLine1) return null;
  return [
    addr.addressLine1,
    addr.addressLine2,
    [addr.city, addr.state].filter(Boolean).join(', '),
    addr.postalCode,
    addr.country,
  ]
    .filter(Boolean)
    .join(', ');
};

/**
 * Detailed Delivery & Fulfilment Workspace modal for inspecting full handover state,
 * timestamps, history, approval safeguards, and executing valid lifecycle actions
 * directly from /deliveries.
 */
export function DeliveryWorkspaceModal({ orderId, onClose }) {
  const isOpen = Boolean(orderId);

  const {
    order,
    isLoading: isLoadingOrder,
    isError: isOrderError,
    error: orderError,
    refetch: refetchOrder,
  } = useOrderDetail(orderId, { enabled: isOpen });

  const { fulfilmentData } = useOrderFulfilment(orderId, { enabled: isOpen });
  const { fulfilmentHistoryData } = useOrderFulfilmentHistory(orderId, {
    enabled: isOpen,
  });

  const updateStatusMutation = useUpdateOrderStatusMutation(orderId);

  const [actionMode, setActionMode] = useState(null);
  const [approvalPrompt, setApprovalPrompt] = useState({
    open: false,
    message: '',
  });
  const [showCompleteConfirm, setShowCompleteConfirm] = useState(false);

  const fulfilment = fulfilmentData?.fulfilment || order?.fulfilment || {};
  const fulfilmentSummary =
    fulfilmentData?.fulfilmentSummary || order?.fulfilmentSummary || {};
  const historyEntries =
    fulfilmentHistoryData?.fulfilmentHistory || order?.fulfilmentHistory || [];

  const isTerminal =
    order?.status === 'COMPLETED' || order?.status === 'CANCELLED';
  const currentCustRev =
    order?.customerRevisionNumber ?? order?.revisionNumber ?? 1;
  const isApproved = isOrderCurrentRevisionApproved(order);

  const method = fulfilment.method || null;
  const methodLabel = method ? FULFILMENT_METHOD_LABELS[method] || method : 'Not Set';
  const safeTrackingHref = getSafeTrackingUrl(fulfilment.trackingUrl);
  const formattedAddress = formatAddressSnapshot(order?.deliveryAddress);

  const prodSummary = order?.productionSummary || {};
  const orderedQty = prodSummary.totalOrderedQuantity ?? 0;
  const completedQty = prodSummary.totalCompletedQuantity ?? 0;
  const progressPct = prodSummary.productionProgressPercentage ?? 0;

  const canComplete =
    order?.status === 'DELIVERED' || order?.status === 'PICKED_UP';

  const handleConfirmComplete = async () => {
    if (!order || updateStatusMutation.isPending) return;
    try {
      await updateStatusMutation.mutateAsync({
        orderId: order.id,
        status: 'COMPLETED',
      });
      toast.success(`Order ${order.orderNumber} completed!`);
      setShowCompleteConfirm(false);
    } catch (err) {
      toast.error(err?.message || 'Unable to complete order.');
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={
          order?.orderNumber
            ? `Delivery Workspace — ${order.orderNumber}`
            : 'Delivery Workspace'
        }
        size="xl"
      >
        {isLoadingOrder ? (
          <div className="space-y-4">
            <Skeleton className="h-24 rounded-xl" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Skeleton className="h-44 rounded-xl" />
              <Skeleton className="h-44 rounded-xl" />
            </div>
            <Skeleton className="h-36 rounded-xl" />
          </div>
        ) : isOrderError || !order ? (
          <ErrorState
            title="Unable to load delivery details"
            message={orderError?.message || 'Could not retrieve order fulfilment record.'}
            onRetry={() => void refetchOrder()}
          />
        ) : (
          <div className="space-y-5">
            {/* Top Summary Header */}
            <div className="p-4 rounded-xl bg-brand-subtle border border-brand-border flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-lg font-bold text-brand-ink">
                    {order.orderNumber}
                  </h3>
                  <StatusBadge status={order.status} size="md" />
                  <StatusBadge status={order.approvalStatus} />
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-brand-card border border-brand-border text-brand-ink">
                    {methodLabel}
                  </span>
                  {order.deadlineSummary?.deadlineStatus && (
                    <StatusBadge status={order.deadlineSummary.deadlineStatus} />
                  )}
                </div>
                <p className="text-xs text-brand-secondary">
                  {order.templateSnapshot?.templateName || 'Custom Order'} ·{' '}
                  {orderedQty} {orderedQty === 1 ? 'unit' : 'units'} ({order.items?.length || 0}{' '}
                  {(order.items?.length || 0) === 1 ? 'item' : 'items'})
                </p>
              </div>

              <Link
                to={ROUTES.ORDER_DETAIL.replace(':id', order.id)}
                onClick={onClose}
              >
                <Button
                  variant="secondary"
                  size="sm"
                  rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                >
                  View Order
                </Button>
              </Link>
            </div>

            {/* Customer Approval Safeguard Banner */}
            {!isApproved && !isTerminal && (
              <div className="p-3.5 rounded-xl bg-semantic-warning-bg border border-[#F5D6A7] flex flex-wrap items-center justify-between gap-3 text-xs text-[#9A5409]">
                <div className="flex items-start gap-2 min-w-0">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-semibold">
                      Customer Approval Required (Revision v{currentCustRev})
                    </p>
                    <p className="mt-0.5">
                      Dispatch and pickup handover require manual customer approval on the current revision before proceeding.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
                  onClick={() =>
                    setApprovalPrompt({
                      open: true,
                      message: '',
                    })
                  }
                >
                  Record Approval
                </Button>
              </div>
            )}

            {/* Two-Column Customer / Destination & Courier / Pickup Details */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* Customer, Contact & Address/Pickup Destination */}
              <div className="p-4 rounded-xl border border-brand-border bg-brand-card space-y-3">
                <h4 className="font-semibold text-brand-ink flex items-center gap-1.5 text-sm">
                  <User className="h-4 w-4 text-brand-teal" aria-hidden="true" />
                  <span>Customer & Destination</span>
                </h4>
                <div className="space-y-1.5">
                  <p className="font-semibold text-brand-ink text-sm">
                    {order.customerSnapshot?.name || 'Customer'}
                  </p>
                  <p className="text-brand-secondary flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{order.customerSnapshot?.phone || '—'}</span>
                  </p>
                  {order.customerSnapshot?.email && (
                    <p className="text-brand-secondary truncate">
                      Email: {order.customerSnapshot.email}
                    </p>
                  )}
                  {order.customerSnapshot?.whatsappNumber && (
                    <p className="text-brand-secondary">
                      WhatsApp: {order.customerSnapshot.whatsappNumber}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-brand-border/70 space-y-1">
                  {method === 'CUSTOMER_PICKUP' ? (
                    <>
                      <p className="font-semibold text-brand-ink flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                        <span>Pickup Location</span>
                      </p>
                      <p className="text-brand-secondary">
                        {fulfilment.pickupLocation || 'Not specified yet'}
                      </p>
                      {fulfilment.scheduledPickupDate && (
                        <p className="text-brand-ink font-medium">
                          Scheduled Pickup: {formatDate(fulfilment.scheduledPickupDate)}
                        </p>
                      )}
                      {fulfilment.pickupInstructions && (
                        <p className="text-brand-secondary">
                          Instructions: {fulfilment.pickupInstructions}
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-brand-ink flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                        <span>Delivery Address Snapshot</span>
                      </p>
                      <p className="text-brand-secondary leading-relaxed">
                        {formattedAddress || 'No delivery address recorded on this order.'}
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* Fulfilment & Schedule Details */}
              <div className="p-4 rounded-xl border border-brand-border bg-brand-card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-semibold text-brand-ink flex items-center gap-1.5 text-sm">
                    <Truck className="h-4 w-4 text-brand-teal" aria-hidden="true" />
                    <span>Fulfilment & Tracking</span>
                  </h4>
                  {!isTerminal && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setActionMode('FULFILMENT')}
                    >
                      Edit Fulfilment
                    </Button>
                  )}
                </div>

                <dl className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <dt className="text-brand-secondary">Expected Delivery</dt>
                    <dd className="font-medium text-brand-ink">
                      {order.expectedDeliveryDate
                        ? formatDate(order.expectedDeliveryDate)
                        : 'No deadline'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-brand-secondary">Method</dt>
                    <dd className="font-medium text-brand-ink">{methodLabel}</dd>
                  </div>
                  {method === 'COURIER' && (
                    <>
                      <div className="flex justify-between gap-2">
                        <dt className="text-brand-secondary">Courier</dt>
                        <dd className="font-medium text-brand-ink">
                          {fulfilment.courierName || '—'}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-brand-secondary">Tracking #</dt>
                        <dd className="font-medium text-brand-ink">
                          {fulfilment.trackingNumber || '—'}
                        </dd>
                      </div>
                    </>
                  )}
                  {method === 'LOCAL_DELIVERY' && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-brand-secondary">Delivery Person</dt>
                      <dd className="font-medium text-brand-ink">
                        {[fulfilment.deliveryPersonName, fulfilment.deliveryPersonPhone]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </dd>
                    </div>
                  )}
                  {fulfilment.receivedBy && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-brand-secondary">Received By</dt>
                      <dd className="font-medium text-brand-ink">
                        {fulfilment.receivedBy}
                      </dd>
                    </div>
                  )}
                </dl>

                {safeTrackingHref && (
                  <div className="pt-1">
                    <a
                      href={safeTrackingHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:underline"
                    >
                      <span>Track Shipment</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                )}

                {fulfilment.fulfilmentNotes && (
                  <div className="pt-2 border-t border-brand-border/70">
                    <p className="text-[11px] font-semibold text-brand-ink">
                      Fulfilment Notes
                    </p>
                    <p className="text-brand-secondary mt-0.5">
                      {fulfilment.fulfilmentNotes}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Production Progress & Actual Fulfilment Timestamps */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl border border-brand-border bg-[#FAFCFB] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-brand-ink flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                    <span>Production Completion</span>
                  </span>
                  <span className="font-semibold text-brand-ink">
                    {completedQty}/{orderedQty} units ({Math.round(progressPct)}%)
                  </span>
                </div>
                <ProgressBar value={progressPct} />
                {['NEW', 'CONFIRMED', 'IN_PROGRESS'].includes(order.status) && (
                  <p className="text-[11px] text-brand-secondary">
                    Finish item production and mark order Ready for Delivery before dispatch or pickup handover.
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl border border-brand-border bg-[#FAFCFB] space-y-1.5">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-semibold text-brand-ink flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                    <span>Actual Fulfilment Timestamps</span>
                  </span>
                  {fulfilmentSummary.wasDeliveredOnTime === true && (
                    <StatusBadge status="COMPLETED" label="Delivered On Time" />
                  )}
                  {fulfilmentSummary.wasDeliveredOnTime === false && (
                    <StatusBadge
                      status="OVERDUE"
                      label={`Late by ${fulfilmentSummary.daysLate || 1}d`}
                    />
                  )}
                </div>
                <div className="grid grid-cols-2 gap-y-1 text-[11px]">
                  <span className="text-brand-secondary">Dispatched:</span>
                  <span className="font-medium text-brand-ink text-right">
                    {fulfilment.dispatchedAt ? formatDate(fulfilment.dispatchedAt) : '—'}
                  </span>
                  <span className="text-brand-secondary">
                    {method === 'CUSTOMER_PICKUP' ? 'Picked Up:' : 'Delivered:'}
                  </span>
                  <span className="font-medium text-brand-ink text-right">
                    {fulfilment.pickedUpAt
                      ? formatDate(fulfilment.pickedUpAt)
                      : fulfilment.deliveredAt
                        ? formatDate(fulfilment.deliveredAt)
                        : '—'}
                  </span>
                  <span className="text-brand-secondary">Order Completed:</span>
                  <span className="font-medium text-brand-ink text-right">
                    {fulfilment.completedAt ? formatDate(fulfilment.completedAt) : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Action Bar */}
            {!isTerminal && (
              <div className="p-3.5 rounded-xl bg-brand-subtle border border-brand-border flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-brand-secondary">
                  {order.status === 'READY_FOR_DELIVERY' && !isApproved
                    ? `Approve Revision v${currentCustRev} before dispatch or pickup.`
                    : canComplete
                      ? 'Handover recorded. Complete order to close out fulfilment.'
                      : 'Execute the next valid fulfilment action below.'}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {order.status === 'READY_FOR_DELIVERY' && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() => setActionMode('REOPEN')}
                      >
                        Reopen Production
                      </Button>
                      {(!method || method === 'CUSTOMER_PICKUP') && (
                        <Button
                          type="button"
                          size="sm"
                          variant={method === 'CUSTOMER_PICKUP' ? 'primary' : 'secondary'}
                          leftIcon={<MapPin className="h-4 w-4" />}
                          onClick={() => setActionMode('AWAITING_PICKUP')}
                        >
                          Mark Awaiting Pickup
                        </Button>
                      )}
                      {(!method || method === 'COURIER' || method === 'LOCAL_DELIVERY') && (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          leftIcon={<Truck className="h-4 w-4" />}
                          onClick={() => setActionMode('DISPATCHED')}
                        >
                          Dispatch Order
                        </Button>
                      )}
                    </>
                  )}

                  {order.status === 'DISPATCHED' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => setActionMode('DELIVERED')}
                    >
                      Mark Delivered
                    </Button>
                  )}

                  {order.status === 'AWAITING_PICKUP' && (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() => setActionMode('WITHDRAW_PICKUP')}
                      >
                        Withdraw Pickup
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                        onClick={() => setActionMode('PICKED_UP')}
                      >
                        Mark Picked Up
                      </Button>
                    </>
                  )}

                  {canComplete && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => setShowCompleteConfirm(true)}
                    >
                      Complete Order
                    </Button>
                  )}
                </div>
              </div>
            )}

            {/* Fulfilment Audit History */}
            <div className="space-y-2.5 pt-2 border-t border-brand-border">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-brand-secondary flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                <span>Fulfilment History ({historyEntries.length})</span>
              </h4>
              {historyEntries.length === 0 ? (
                <p className="text-xs text-brand-secondary py-2">
                  No fulfilment events recorded yet.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                  {[...historyEntries].reverse().map((evt, idx) => (
                    <div
                      key={evt.id || idx}
                      className="rounded-xl border border-brand-border bg-brand-bg/50 p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-brand-ink">
                          {String(evt.eventType || 'UPDATE').replaceAll('_', ' ')}
                        </span>
                        <span className="text-brand-secondary">
                          {evt.recordedAt ? formatDate(evt.recordedAt) : '—'}
                        </span>
                      </div>
                      {evt.previousStatus && evt.updatedStatus && evt.previousStatus !== evt.updatedStatus && (
                        <p className="text-brand-secondary">
                          Status: {evt.previousStatus} → {evt.updatedStatus}
                        </p>
                      )}
                      {evt.reason && (
                        <p className="text-brand-secondary">Note: {evt.reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <OrderFulfilmentActionModal
        mode={actionMode}
        order={order}
        onClose={() => setActionMode(null)}
        onRequiresApproval={(_, __, msg) =>
          setApprovalPrompt({ open: true, message: msg })
        }
      />

      <OrderApprovalModal
        isOpen={approvalPrompt.open}
        onClose={() => setApprovalPrompt({ open: false, message: '' })}
        order={order}
        contextMessage={approvalPrompt.message}
      />

      <ConfirmationDialog
        isOpen={showCompleteConfirm}
        onClose={() => setShowCompleteConfirm(false)}
        onConfirm={() => void handleConfirmComplete()}
        title="Complete Custom Order?"
        message={`Mark ${order?.orderNumber || 'this order'} as Completed? Handover has been recorded and this closes out active fulfilment.`}
        confirmLabel="Complete Order"
        variant="primary"
        loading={updateStatusMutation.isPending}
      />
    </>
  );
}
