import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  FULFILMENT_METHOD_OPTIONS,
  POST_DISPATCH_LOCKED_ORDER_STATUSES,
  buildChangedFulfilmentPatch,
  isOrderCurrentRevisionApproved,
  toOrderDateInputValue,
} from '../../services/orderService';
import {
  useUpdateOrderFulfilmentMutation,
  useUpdateOrderStatusMutation,
} from '../../hooks/useOrders';
import { Button, Input, Modal, Select } from '../ui';

const MODAL_TITLES = {
  FULFILMENT: 'Edit Fulfilment Details',
  DISPATCHED: 'Dispatch Order',
  AWAITING_PICKUP: 'Prepare Customer Pickup',
  DELIVERED: 'Mark Order Delivered',
  PICKED_UP: 'Mark Order Picked Up',
  REOPEN: 'Reopen Order Production',
  WITHDRAW_PICKUP: 'Withdraw Pickup Readiness',
};

/**
 * Shared handover, fulfilment editing, pickup, and production-reopen modal.
 * Used identically by OrderDetailPage and DeliveriesPage to preserve all backend
 * customer-revision approval rules and status transition safeguards without duplication.
 */
export function OrderFulfilmentActionModal({
  mode,
  order,
  onClose,
  onCompleted,
  onRequiresApproval,
}) {
  const isOpen = Boolean(mode && order);
  const updateFulfilmentMutation = useUpdateOrderFulfilmentMutation(order?.id || null);
  const updateStatusMutation = useUpdateOrderStatusMutation(order?.id || null);

  const [handoverMethod, setHandoverMethod] = useState('COURIER');
  const [courierName, setCourierName] = useState('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [deliveryPersonName, setDeliveryPersonName] = useState('');
  const [deliveryPersonPhone, setDeliveryPersonPhone] = useState('');
  const [pickupLocation, setPickupLocation] = useState('');
  const [scheduledPickupDate, setScheduledPickupDate] = useState('');
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [fulfilmentNotes, setFulfilmentNotes] = useState('');
  const [receivedBy, setReceivedBy] = useState('');
  const [reasonOrNotes, setReasonOrNotes] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen || !order) return;
    const f = order.fulfilment || {};
    const defaultMethod =
      mode === 'AWAITING_PICKUP'
        ? 'CUSTOMER_PICKUP'
        : f.method === 'LOCAL_DELIVERY' || f.method === 'CUSTOMER_PICKUP'
          ? f.method
          : 'COURIER';

    setHandoverMethod(defaultMethod);
    setCourierName(f.courierName || '');
    setTrackingNumber(f.trackingNumber || '');
    setTrackingUrl(f.trackingUrl || '');
    setDeliveryPersonName(f.deliveryPersonName || '');
    setDeliveryPersonPhone(f.deliveryPersonPhone || '');
    setPickupLocation(
      f.pickupLocation ||
        (mode === 'AWAITING_PICKUP' || defaultMethod === 'CUSTOMER_PICKUP'
          ? 'Studio Counter'
          : '')
    );
    setScheduledPickupDate(toOrderDateInputValue(f.scheduledPickupDate));
    setPickupInstructions(f.pickupInstructions || '');
    setFulfilmentNotes(f.fulfilmentNotes || '');
    setReceivedBy(f.receivedBy || '');
    setReasonOrNotes('');
    setFormError('');
  }, [isOpen, mode, order]);

  if (!order) return null;

  const isPostDispatchLocked = POST_DISPATCH_LOCKED_ORDER_STATUSES.has(order.status);
  const isFulfilledHandover =
    order.status === 'DELIVERED' || order.status === 'PICKED_UP';
  const isSubmitting =
    updateFulfilmentMutation.isPending || updateStatusMutation.isPending;

  const currentValues = {
    courierName,
    trackingNumber,
    trackingUrl,
    deliveryPersonName,
    deliveryPersonPhone,
    pickupLocation,
    scheduledPickupDate,
    pickupInstructions,
    fulfilmentNotes,
    receivedBy,
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError('');

    try {
      if (mode === 'FULFILMENT') {
        const patch = buildChangedFulfilmentPatch(order, {
          ...currentValues,
          targetMethod: handoverMethod,
          includeNotes: true,
          includeReceivedBy: isFulfilledHandover,
        });

        if (Object.keys(patch).length === 0) {
          onClose?.();
          return;
        }

        const updatedOrder = await updateFulfilmentMutation.mutateAsync({
          orderId: order.id,
          ...patch,
          ...(reasonOrNotes.trim() ? { reason: reasonOrNotes.trim() } : {}),
        });
        onClose?.();

        if (!isOrderCurrentRevisionApproved(updatedOrder)) {
          const revMsg = `Fulfilment updated (Revision v${updatedOrder.customerRevisionNumber}). Customer approval is required for this updated revision before handover.`;
          toast.info(revMsg);
          onRequiresApproval?.(updatedOrder, mode, revMsg);
        } else {
          toast.success('Fulfilment details updated.');
          onCompleted?.(updatedOrder, mode);
        }
        return;
      }

      if (mode === 'DISPATCHED') {
        const chosenMethod = order.fulfilment?.method || handoverMethod;
        if (!order.deliveryAddress?.addressLine1) {
          const msg =
            'A valid delivery address is required before dispatching. Use Customer Pickup or add an address on the Order page.';
          setFormError(msg);
          toast.error(msg);
          return;
        }
        if (chosenMethod === 'COURIER' && !courierName.trim()) {
          setFormError('Courier name is required before dispatching a COURIER order.');
          return;
        }

        let latestOrder = order;
        const patch = buildChangedFulfilmentPatch(order, {
          ...currentValues,
          targetMethod: chosenMethod,
          includeNotes: true,
        });

        if (Object.keys(patch).length > 0) {
          latestOrder = await updateFulfilmentMutation.mutateAsync({
            orderId: order.id,
            ...patch,
          });
        }

        if (!isOrderCurrentRevisionApproved(latestOrder)) {
          onClose?.();
          const revMsg = `Fulfilment details updated (Revision v${latestOrder.customerRevisionNumber}). Record customer approval for Revision v${latestOrder.customerRevisionNumber}, then click Dispatch Order.`;
          toast.info(revMsg);
          onRequiresApproval?.(latestOrder, mode, revMsg);
          return;
        }

        const dispatchedOrder = await updateStatusMutation.mutateAsync({
          orderId: order.id,
          status: 'DISPATCHED',
          ...(reasonOrNotes.trim() ? { notes: reasonOrNotes.trim() } : {}),
        });
        toast.success(`Order ${order.orderNumber} marked as Dispatched.`);
        onClose?.();
        onCompleted?.(dispatchedOrder, mode);
        return;
      }

      if (mode === 'AWAITING_PICKUP') {
        if (!pickupLocation.trim()) {
          setFormError('Pickup location is required before marking Awaiting Pickup.');
          return;
        }

        let latestOrder = order;
        const patch = buildChangedFulfilmentPatch(order, {
          ...currentValues,
          targetMethod: 'CUSTOMER_PICKUP',
          includeNotes: true,
        });

        if (Object.keys(patch).length > 0) {
          latestOrder = await updateFulfilmentMutation.mutateAsync({
            orderId: order.id,
            ...patch,
          });
        }

        if (!isOrderCurrentRevisionApproved(latestOrder)) {
          onClose?.();
          const revMsg = `Pickup details updated (Revision v${latestOrder.customerRevisionNumber}). Record customer approval for Revision v${latestOrder.customerRevisionNumber}, then click Mark Awaiting Pickup.`;
          toast.info(revMsg);
          onRequiresApproval?.(latestOrder, mode, revMsg);
          return;
        }

        const pickupOrder = await updateStatusMutation.mutateAsync({
          orderId: order.id,
          status: 'AWAITING_PICKUP',
          ...(reasonOrNotes.trim() ? { notes: reasonOrNotes.trim() } : {}),
        });
        toast.success(`Order ${order.orderNumber} marked as Awaiting Pickup.`);
        onClose?.();
        onCompleted?.(pickupOrder, mode);
        return;
      }

      if (mode === 'DELIVERED') {
        const updated = await updateStatusMutation.mutateAsync({
          orderId: order.id,
          status: 'DELIVERED',
          ...(receivedBy.trim() ? { receivedBy: receivedBy.trim() } : {}),
          ...(reasonOrNotes.trim() ? { notes: reasonOrNotes.trim() } : {}),
        });
        toast.success(`Order ${order.orderNumber} marked as Delivered.`);
        onClose?.();
        onCompleted?.(updated, mode);
        return;
      }

      if (mode === 'PICKED_UP') {
        const updated = await updateStatusMutation.mutateAsync({
          orderId: order.id,
          status: 'PICKED_UP',
          ...(receivedBy.trim() ? { receivedBy: receivedBy.trim() } : {}),
          ...(reasonOrNotes.trim() ? { notes: reasonOrNotes.trim() } : {}),
        });
        toast.success(`Order ${order.orderNumber} marked as Picked Up.`);
        onClose?.();
        onCompleted?.(updated, mode);
        return;
      }

      if (mode === 'REOPEN') {
        if (!reasonOrNotes.trim()) {
          setFormError('Please enter a reason for reopening production.');
          return;
        }
        const updated = await updateStatusMutation.mutateAsync({
          orderId: order.id,
          status: 'IN_PROGRESS',
          reason: reasonOrNotes.trim(),
        });
        toast.success(`Order ${order.orderNumber} reopened back to In Progress.`);
        onClose?.();
        onCompleted?.(updated, mode);
        return;
      }

      if (mode === 'WITHDRAW_PICKUP') {
        if (!reasonOrNotes.trim()) {
          setFormError('Please enter a reason for withdrawing pickup readiness.');
          return;
        }
        const updated = await updateStatusMutation.mutateAsync({
          orderId: order.id,
          status: 'READY_FOR_DELIVERY',
          reason: reasonOrNotes.trim(),
        });
        toast.success(`Order ${order.orderNumber} moved back to Ready for Delivery.`);
        onClose?.();
        onCompleted?.(updated, mode);
      }
    } catch (err) {
      const msg = err?.message || 'Unable to update order fulfilment.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  const activeMethodInForm =
    mode === 'DISPATCHED'
      ? order.fulfilment?.method || handoverMethod
      : handoverMethod;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${MODAL_TITLES[mode] || 'Fulfilment Action'} — ${order.orderNumber}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-[#B02A1E]"
          >
            {formError}
          </div>
        )}

        {mode === 'FULFILMENT' && (
          <>
            <Select
              id="fulfilment-method"
              name="fulfilmentMethod"
              label="Fulfilment Method"
              required
              placeholder=""
              value={handoverMethod}
              disabled={isPostDispatchLocked}
              onChange={(e) => setHandoverMethod(e.target.value)}
              options={FULFILMENT_METHOD_OPTIONS}
              hint={
                isPostDispatchLocked
                  ? 'Fulfilment method cannot be changed after dispatch or handover.'
                  : order.fulfilment?.method !== handoverMethod
                    ? 'Changing the fulfilment method will create a new customer revision requiring manual approval.'
                    : undefined
              }
            />

            {handoverMethod === 'COURIER' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Courier Name"
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    placeholder="e.g. BlueDart / Delhivery"
                  />
                  <Input
                    label="Tracking Number (Optional)"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    placeholder="e.g. DLV12345678"
                  />
                </div>
                <Input
                  label="Tracking URL (Optional)"
                  type="url"
                  value={trackingUrl}
                  onChange={(e) => setTrackingUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            )}

            {handoverMethod === 'LOCAL_DELIVERY' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Delivery Person Name (Optional)"
                  value={deliveryPersonName}
                  onChange={(e) => setDeliveryPersonName(e.target.value)}
                />
                <Input
                  label="Delivery Person Phone (Optional)"
                  value={deliveryPersonPhone}
                  onChange={(e) => setDeliveryPersonPhone(e.target.value)}
                />
              </div>
            )}

            {handoverMethod === 'CUSTOMER_PICKUP' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Pickup Location"
                    disabled={isFulfilledHandover}
                    value={pickupLocation}
                    onChange={(e) => setPickupLocation(e.target.value)}
                    placeholder="e.g. Studio Counter"
                  />
                  <Input
                    label="Scheduled Pickup Date (Optional)"
                    type="date"
                    disabled={isFulfilledHandover}
                    value={scheduledPickupDate}
                    onChange={(e) => setScheduledPickupDate(e.target.value)}
                  />
                </div>
                <Input
                  label="Pickup Instructions (Optional)"
                  disabled={isFulfilledHandover}
                  value={pickupInstructions}
                  onChange={(e) => setPickupInstructions(e.target.value)}
                  placeholder="e.g. Ring studio bell at front gate"
                />
              </div>
            )}

            {isFulfilledHandover && (
              <Input
                label="Received By (Optional)"
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
                placeholder="Recipient name"
              />
            )}

            <Input
              label="Fulfilment Notes (Optional)"
              value={fulfilmentNotes}
              onChange={(e) => setFulfilmentNotes(e.target.value)}
              placeholder="Packaging, fragile handling, or dispatch notes..."
            />
          </>
        )}

        {mode === 'DISPATCHED' && (
          <>
            {!order.fulfilment?.method && (
              <Select
                id="dispatch-delivery-method"
                name="dispatchDeliveryMethod"
                label="Delivery Method"
                required
                placeholder=""
                value={handoverMethod}
                onChange={(e) => setHandoverMethod(e.target.value)}
                options={FULFILMENT_METHOD_OPTIONS.filter(
                  (opt) => opt.value !== 'CUSTOMER_PICKUP'
                )}
              />
            )}

            {activeMethodInForm === 'COURIER' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Courier Name"
                    required
                    value={courierName}
                    onChange={(e) => setCourierName(e.target.value)}
                    placeholder="e.g. BlueDart / Delhivery"
                  />
                  <Input
                    label="Tracking Number (Optional)"
                    value={trackingNumber}
                    onChange={(e) => setTrackingNumber(e.target.value)}
                    placeholder="e.g. DLV98765"
                  />
                </div>
                <Input
                  label="Tracking URL (Optional)"
                  type="url"
                  value={trackingUrl}
                  onChange={(e) => setTrackingUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  label="Delivery Person Name (Optional)"
                  value={deliveryPersonName}
                  onChange={(e) => setDeliveryPersonName(e.target.value)}
                />
                <Input
                  label="Delivery Person Phone (Optional)"
                  value={deliveryPersonPhone}
                  onChange={(e) => setDeliveryPersonPhone(e.target.value)}
                />
              </div>
            )}
          </>
        )}

        {mode === 'AWAITING_PICKUP' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Pickup Location"
                required
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                placeholder="e.g. Studio Counter"
              />
              <Input
                label="Scheduled Pickup Date (Optional)"
                type="date"
                value={scheduledPickupDate}
                onChange={(e) => setScheduledPickupDate(e.target.value)}
              />
            </div>
            <Input
              label="Pickup Instructions (Optional)"
              value={pickupInstructions}
              onChange={(e) => setPickupInstructions(e.target.value)}
              placeholder="e.g. Ask for custom ceramics order at counter"
            />
          </div>
        )}

        {(mode === 'DELIVERED' || mode === 'PICKED_UP') && (
          <Input
            label="Received By (Optional)"
            value={receivedBy}
            onChange={(e) => setReceivedBy(e.target.value)}
            placeholder="Recipient name"
          />
        )}

        <Input
          label={
            mode === 'REOPEN' || mode === 'WITHDRAW_PICKUP'
              ? 'Reason'
              : 'Notes (Optional)'
          }
          required={mode === 'REOPEN' || mode === 'WITHDRAW_PICKUP'}
          value={reasonOrNotes}
          onChange={(e) => setReasonOrNotes(e.target.value)}
          placeholder={
            mode === 'REOPEN'
              ? 'e.g. Final glaze touch-up needed before dispatch'
              : 'Optional handover or correction notes...'
          }
        />

        <div className="flex justify-end gap-2 pt-2 border-t border-brand-border">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting}>
            Confirm
          </Button>
        </div>
      </form>
    </Modal>
  );
}
