import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  History,
  Package,
  Play,
  RotateCcw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  APPROVAL_CHANNEL_OPTIONS,
  APPROVAL_DECISION_OPTIONS,
  formatCustomizationValue,
  isOrderCurrentRevisionApproved,
} from '../../services/orderService';
import {
  useOrderDetail,
  useOrderProduction,
  useOrderProductionHistory,
  useRecordOrderApprovalMutation,
  useUpdateItemProductionMutation,
  useUpdateOrderStatusMutation,
} from '../../hooks/useOrders';
import { formatDate } from '../../utils/formatters';
import { ItemProductionControl } from '../orders/ItemProductionControl';
import { ReferenceImageGallery } from '../orders/ReferenceImageGallery';
import {
  Button,
  Input,
  Modal,
  ProgressBar,
  Select,
  Skeleton,
  StatusBadge,
  Textarea,
} from '../ui';

/**
 * Reusable Detailed Production Workspace modal for inspecting and updating an order's
 * approval status, lifecycle transitions, item production progress, reference images,
 * and historical production timeline directly from /production.
 */
export function ProductionWorkspaceModal({
  orderId,
  initialFocusSection = null,
  onClose,
}) {
  const isOpen = Boolean(orderId);

  const { order, isLoading: isLoadingOrder, refetch: refetchOrder } = useOrderDetail(
    orderId,
    { enabled: isOpen }
  );
  const {
    productionData,
    isLoading: isLoadingProd,
    refetch: refetchProduction,
  } = useOrderProduction(orderId, { enabled: isOpen });
  const {
    productionHistoryData,
    isLoading: isLoadingHistory,
    refetch: refetchHistory,
  } = useOrderProductionHistory(orderId, { enabled: isOpen });

  const updateItemProductionMutation = useUpdateItemProductionMutation(orderId);
  const recordApprovalMutation = useRecordOrderApprovalMutation(orderId);
  const updateStatusMutation = useUpdateOrderStatusMutation(orderId);

  const [updatingItemId, setUpdatingItemId] = useState(null);
  const [showApprovalForm, setShowApprovalForm] = useState(false);
  const [approvalDecision, setApprovalDecision] = useState('APPROVED');
  const [approvalChannel, setApprovalChannel] = useState('WHATSAPP');
  const [approvalNotes, setApprovalNotes] = useState('');

  const [showReopenForm, setShowReopenForm] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  useEffect(() => {
    setShowApprovalForm(initialFocusSection === 'approval');
    setShowReopenForm(initialFocusSection === 'reopen');
    setApprovalDecision('APPROVED');
    setApprovalNotes('');
    setReopenReason('');
  }, [orderId, initialFocusSection]);

  if (!isOpen) return null;

  const summary = productionData?.productionSummary || order?.productionSummary || {};
  const items = productionData?.items || order?.items || [];
  const historyEntries =
    productionHistoryData?.productionHistory || order?.productionHistory || [];

  const totalOrderedQty = summary.totalOrderedQuantity ?? 0;
  const totalCompletedQty = summary.totalCompletedQuantity ?? 0;
  const remainingQty =
    summary.remainingQuantity ?? Math.max(0, totalOrderedQty - totalCompletedQty);
  const progressPct = summary.productionProgressPercentage ?? 0;
  const allItemsProduced = summary.productionStatus === 'COMPLETED';

  const currentStatus = productionData?.status || order?.status;
  const isTerminal = currentStatus === 'COMPLETED' || currentStatus === 'CANCELLED';
  const currentCustomerRev =
    order?.customerRevisionNumber ?? order?.revisionNumber ?? 1;
  const isApproved = order ? isOrderCurrentRevisionApproved(order) : false;
  const canUpdateItems = currentStatus === 'IN_PROGRESS' && isApproved;

  const itemLockMessage =
    currentStatus !== 'IN_PROGRESS'
      ? currentStatus === 'NEW' || currentStatus === 'CONFIRMED'
        ? 'Confirm order and click Start Production to track item units.'
        : currentStatus === 'CANCELLED'
          ? 'Cancelled orders are read-only.'
          : 'Production updates locked for the current lifecycle stage.'
      : !isApproved
        ? `Customer approval for Revision v${currentCustomerRev} is required before updating production.`
        : '';

  const refreshWorkspace = async () => {
    await Promise.all([refetchOrder(), refetchProduction(), refetchHistory()]);
  };

  const handleUpdateItem = async (itemId, payload) => {
    if (!orderId || updatingItemId) return;
    setUpdatingItemId(itemId);
    try {
      await updateItemProductionMutation.mutateAsync({ orderId, itemId, payload });
      toast.success('Item production progress updated.');
      await refreshWorkspace();
    } catch (err) {
      toast.error(err?.message || 'Unable to update item production.');
    } finally {
      setUpdatingItemId(null);
    }
  };

  const handleSaveApproval = async (e) => {
    e.preventDefault();
    if (!order || recordApprovalMutation.isPending) return;
    try {
      await recordApprovalMutation.mutateAsync({
        orderId: order.id,
        approvalStatus: approvalDecision,
        approvalChannel,
        customerRevisionNumber: currentCustomerRev,
        approvalNotes: approvalNotes.trim(),
      });
      toast.success(
        approvalDecision === 'APPROVED'
          ? `Approval recorded for Revision v${currentCustomerRev}.`
          : `Rejection recorded for Revision v${currentCustomerRev}.`
      );
      setShowApprovalForm(false);
      setApprovalNotes('');
      await refreshWorkspace();
    } catch (err) {
      toast.error(err?.message || 'Unable to record customer approval.');
    }
  };

  const handleTransitionStatus = async (nextStatus, successText, reasonText = '') => {
    if (!order || updateStatusMutation.isPending) return;
    try {
      await updateStatusMutation.mutateAsync({
        orderId: order.id,
        status: nextStatus,
        ...(reasonText ? { reason: reasonText } : {}),
      });
      toast.success(successText);
      setShowReopenForm(false);
      setReopenReason('');
      await refreshWorkspace();
    } catch (err) {
      toast.error(err?.message || 'Unable to update order lifecycle status.');
    }
  };

  const handleConfirmReopen = async (e) => {
    e.preventDefault();
    if (!reopenReason.trim()) {
      toast.error('Please enter a mandatory reason to reopen production.');
      return;
    }
    await handleTransitionStatus(
      'IN_PROGRESS',
      `${order.orderNumber} reopened back to In Progress.`,
      reopenReason.trim()
    );
  };

  const snapshotFields = order?.templateSnapshot?.fields || [];
  const deadlineStatus = order?.deadlineSummary?.deadlineStatus || 'NO_DEADLINE';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        order
          ? `Production Workspace — ${order.orderNumber}`
          : 'Production Workspace'
      }
      size="xl"
    >
      {isLoadingOrder && !order ? (
        <div className="space-y-4 py-2">
          <Skeleton className="h-20 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
        </div>
      ) : !order ? (
        <div className="py-6 text-center text-sm text-brand-secondary">
          Unable to load order production workspace.
        </div>
      ) : (
        <div className="space-y-5 max-h-[76vh] overflow-y-auto pr-1 cf-scrollbar">
          {/* Header Meta Strip */}
          <div className="rounded-xl border border-brand-border bg-brand-bg/55 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-primary">
                  <User className="h-4 w-4 text-brand-teal" />
                  {order.customerSnapshot?.name || 'Customer'}
                </span>
                <StatusBadge status={currentStatus} size="sm" />
                <StatusBadge status={order.approvalStatus} size="sm" />
                <span className="inline-flex items-center rounded-full border border-brand-border bg-white px-2 py-0.5 text-[11px] font-medium text-brand-secondary">
                  Rev v{currentCustomerRev}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-secondary">
                <span>
                  Template:{' '}
                  <strong className="text-brand-primary">
                    {order.templateSnapshot?.templateName || 'Custom Product'}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-brand-teal" />
                  Due:{' '}
                  <strong className="text-brand-primary">
                    {order.expectedDeliveryDate
                      ? formatDate(order.expectedDeliveryDate)
                      : 'No deadline'}
                  </strong>
                </span>
                {deadlineStatus !== 'NO_DEADLINE' && (
                  <StatusBadge status={deadlineStatus} size="sm" dot={false} />
                )}
              </div>
            </div>

            <Link
              to={`/orders/${order.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-teal hover:text-brand-teal-hover hover:underline shrink-0"
            >
              <span>Full Order Details</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Overall Backend Production Summary & Lifecycle Actions */}
          <div className="rounded-xl border border-brand-border bg-white p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-secondary">
                  Overall Production Progress
                </p>
                <p className="text-xs text-brand-secondary mt-0.5 tabular-nums">
                  Ordered: <strong className="text-brand-primary">{totalOrderedQty}</strong> •
                  Completed: <strong className="text-brand-teal">{totalCompletedQty}</strong> •
                  Remaining: <strong className="text-brand-primary">{remainingQty}</strong>
                </p>
              </div>
              <span className="text-base font-bold text-brand-teal tabular-nums">
                {progressPct}%
              </span>
            </div>

            <ProgressBar
              value={progressPct}
              showPercentage={false}
              size="md"
              tone={allItemsProduced ? 'success' : 'teal'}
            />

            {!isTerminal && !isApproved && (
              <div
                role="status"
                className="rounded-xl border border-[#F5D6A7] bg-semantic-warning-bg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9A5409]"
              >
                <div className="flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Revision v{currentCustomerRev} requires manual customer approval before
                    confirming or updating production.
                  </span>
                </div>
                {!showApprovalForm && (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
                    onClick={() => setShowApprovalForm(true)}
                  >
                    Record Customer Approval
                  </Button>
                )}
              </div>
            )}

            {/* Inline Customer Approval Form */}
            {!isTerminal && showApprovalForm && (
              <form
                onSubmit={handleSaveApproval}
                className="rounded-xl border border-[#B9DED6] bg-[#F4FAF8] p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-brand-primary">
                    Record Manual Customer Approval (Revision v{currentCustomerRev})
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowApprovalForm(false)}
                    className="text-xs text-brand-secondary hover:underline"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Select
                    label="Decision"
                    required
                    placeholder=""
                    value={approvalDecision}
                    onChange={(e) => setApprovalDecision(e.target.value)}
                    options={APPROVAL_DECISION_OPTIONS}
                  />
                  <Select
                    label="Channel"
                    required
                    placeholder=""
                    value={approvalChannel}
                    onChange={(e) => setApprovalChannel(e.target.value)}
                    options={APPROVAL_CHANNEL_OPTIONS}
                  />
                </div>
                <Textarea
                  label="Approval Notes (Optional)"
                  rows={2}
                  value={approvalNotes}
                  onChange={(e) => setApprovalNotes(e.target.value)}
                  placeholder="e.g. Customer confirmed colors via WhatsApp"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowApprovalForm(false)}
                  >
                    Close
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={recordApprovalMutation.isPending}
                  >
                    Save Approval Decision
                  </Button>
                </div>
              </form>
            )}

            {/* Inline Reopen Reason Form (READY_FOR_DELIVERY -> IN_PROGRESS) */}
            {currentStatus === 'READY_FOR_DELIVERY' && showReopenForm && (
              <form
                onSubmit={handleConfirmReopen}
                className="rounded-xl border border-[#F5D6A7] bg-semantic-warning-bg/60 p-3.5 space-y-3"
              >
                <Input
                  label="Mandatory Reason to Reopen Production"
                  required
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  placeholder="e.g. Additional touch-up needed on second item"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => setShowReopenForm(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={updateStatusMutation.isPending}
                  >
                    Confirm Reopen
                  </Button>
                </div>
              </form>
            )}

            {/* Lifecycle Action Strip */}
            {!isTerminal && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-border/70">
                <span className="text-xs text-brand-secondary">
                  {currentStatus === 'NEW' && !isApproved && 'Awaiting customer approval.'}
                  {currentStatus === 'NEW' &&
                    isApproved &&
                    'Approved. Confirm order to queue for crafting.'}
                  {currentStatus === 'CONFIRMED' &&
                    'Confirmed. Start production to unlock item unit updates.'}
                  {currentStatus === 'IN_PROGRESS' &&
                    (allItemsProduced
                      ? 'All items completed! Eligible to mark Ready for Delivery.'
                      : `Complete remaining ${remainingQty} unit(s) before marking Ready.`)}
                  {currentStatus === 'READY_FOR_DELIVERY' &&
                    'Crafting complete. Handover/dispatch happens in Step 13.11 Deliveries.'}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {isApproved && !showApprovalForm && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setShowApprovalForm(true)}
                    >
                      Update Approval
                    </Button>
                  )}

                  {currentStatus === 'NEW' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={!isApproved || updateStatusMutation.isPending}
                      loading={updateStatusMutation.isPending}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() =>
                        void handleTransitionStatus(
                          'CONFIRMED',
                          `${order.orderNumber} confirmed.`
                        )
                      }
                    >
                      Confirm Order
                    </Button>
                  )}

                  {currentStatus === 'CONFIRMED' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={!isApproved || updateStatusMutation.isPending}
                      loading={updateStatusMutation.isPending}
                      leftIcon={<Play className="h-3.5 w-3.5" />}
                      onClick={() =>
                        void handleTransitionStatus(
                          'IN_PROGRESS',
                          `Production started for ${order.orderNumber}.`
                        )
                      }
                    >
                      Start Production
                    </Button>
                  )}

                  {currentStatus === 'IN_PROGRESS' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={
                        !allItemsProduced || !isApproved || updateStatusMutation.isPending
                      }
                      loading={updateStatusMutation.isPending}
                      leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      onClick={() =>
                        void handleTransitionStatus(
                          'READY_FOR_DELIVERY',
                          `${order.orderNumber} marked Ready for Delivery.`
                        )
                      }
                    >
                      Mark Ready for Delivery
                    </Button>
                  )}

                  {currentStatus === 'READY_FOR_DELIVERY' && !showReopenForm && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                      onClick={() => setShowReopenForm(true)}
                    >
                      Reopen Production
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Order Notes & Order-Level Reference Pictures */}
          {(order.notes || (order.referenceImages?.length || 0) > 0) && (
            <div className="rounded-xl border border-brand-border bg-white p-4 space-y-3">
              {order.notes && (
                <div className="text-xs">
                  <p className="font-semibold text-brand-primary mb-0.5">
                    Order / Studio Notes
                  </p>
                  <p className="text-brand-secondary leading-relaxed">{order.notes}</p>
                </div>
              )}
              <div>
                <p className="text-xs font-semibold text-brand-primary mb-2">
                  Order-Level Reference Pictures ({order.referenceImages?.length || 0})
                </p>
                <ReferenceImageGallery
                  compact
                  images={order.referenceImages || []}
                  emptyText="No order-level reference pictures attached."
                />
              </div>
            </div>
          )}

          {/* Individual Item Production Controls, Historical Customizations & Reference Pictures */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-brand-secondary flex items-center gap-1.5">
              <Package className="h-3.5 w-3.5 text-brand-teal" />
              Order Items & Specifications ({items.length})
              {isLoadingProd ? ' (refreshing...)' : ''}
            </h3>

            {items.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-xl border border-brand-border bg-brand-bg/45 p-3.5 space-y-3"
              >
                <ItemProductionControl
                  item={item}
                  productName={order.templateSnapshot?.templateName || 'Custom Item'}
                  canUpdate={canUpdateItems}
                  lockMessage={itemLockMessage}
                  isUpdating={updatingItemId === item.id}
                  onUpdateProgress={handleUpdateItem}
                />

                {item.itemNotes && (
                  <p className="text-xs text-brand-secondary px-1">
                    <strong>Item Note:</strong> {item.itemNotes}
                  </p>
                )}

                {snapshotFields.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {snapshotFields.map((field) => (
                      <div
                        key={field.label}
                        className="rounded-lg bg-white border border-brand-border/80 px-2.5 py-1.5"
                      >
                        <p className="text-[11px] text-brand-secondary">{field.label}</p>
                        <p className="text-xs font-semibold text-brand-primary break-words">
                          {formatCustomizationValue(
                            field,
                            item.customizationValues?.[field.label],
                            formatDate
                          )}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <p className="text-[11px] font-semibold text-brand-secondary mb-1.5">
                    Item #{item.itemNumber || idx + 1} Reference Pictures (
                    {item.referenceImages?.length || 0})
                  </p>
                  <ReferenceImageGallery
                    compact
                    images={item.referenceImages || []}
                    emptyText="No item-specific reference pictures attached."
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Embedded Production History Log */}
          <div className="rounded-xl border border-brand-border bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-secondary flex items-center gap-1.5">
                <History className="h-3.5 w-3.5 text-brand-teal" />
                Production History ({historyEntries.length})
              </p>
              {isLoadingHistory && (
                <span className="text-[11px] text-brand-secondary">Loading...</span>
              )}
            </div>

            {historyEntries.length === 0 ? (
              <p className="text-xs text-brand-secondary">
                No production progress logs recorded for this order yet.
              </p>
            ) : (
              <div className="space-y-2">
                {[...historyEntries].reverse().map((evt, idx) => {
                  const matched = items.find(
                    (it) => String(it.id) === String(evt.itemId)
                  );
                  return (
                    <div
                      key={evt.id || idx}
                      className="rounded-lg border border-brand-border/80 bg-brand-bg/45 px-3 py-2 text-xs space-y-0.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-brand-primary">
                          Item #{matched?.itemNumber || '?'} — Completed:{' '}
                          {evt.previousCompletedQuantity} → {evt.updatedCompletedQuantity}
                        </span>
                        <span className="text-brand-secondary">
                          {formatDate(evt.updatedAt)}
                        </span>
                      </div>
                      {evt.notes && (
                        <p className="text-brand-secondary">Notes: {evt.notes}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {currentStatus === 'CANCELLED' && (
            <div className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-semantic-error flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>This order is cancelled and historical data is read-only.</span>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
