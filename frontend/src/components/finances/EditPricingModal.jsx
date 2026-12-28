import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  POST_DISPATCH_LOCKED_ORDER_STATUSES,
  isOrderCurrentRevisionApproved,
  toOrderDateInputValue,
} from '../../services/orderService';
import { useUpdateOrderPricingMutation } from '../../hooks/useFinances';
import { formatINR } from '../../utils/formatters';
import { Button, Input, Modal, Textarea } from '../ui';

/**
 * Shared order pricing editor backed by PATCH /api/orders/:id/pricing.
 * Preserves post-dispatch locks and customer-facing revision approval reset safeguards.
 */
export function EditPricingModal({
  isOpen,
  onClose,
  order,
  onUpdated,
  onRequiresApproval,
}) {
  const updatePricingMutation = useUpdateOrderPricingMutation(order?.id || null);

  const [itemPrices, setItemPrices] = useState([]);
  const [deliveryCharges, setDeliveryCharges] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [financialNotes, setFinancialNotes] = useState('');
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen || !order) return;
    setItemPrices(
      (order.items || []).map((it, idx) => ({
        itemId: it.id,
        itemNumber: it.itemNumber || idx + 1,
        quantity: Number(it.quantity || 1),
        unitPrice:
          it.unitPrice !== null && it.unitPrice !== undefined ? String(it.unitPrice) : '',
      }))
    );
    setDeliveryCharges(String(order.pricing?.deliveryCharges ?? 0));
    setDiscount(String(order.pricing?.discount ?? 0));
    setPaymentDueDate(toOrderDateInputValue(order.pricing?.paymentDueDate));
    setFinancialNotes(order.pricing?.financialNotes || '');
    setReason('');
    setFormError('');
  }, [isOpen, order]);

  const previewTotals = useMemo(() => {
    let allPriced = itemPrices.length > 0;
    let subtotal = 0;
    for (const row of itemPrices) {
      if (row.unitPrice === '' || Number.isNaN(Number(row.unitPrice))) {
        allPriced = false;
        continue;
      }
      subtotal += Number(row.unitPrice) * row.quantity;
    }
    const del = Number(deliveryCharges || 0);
    const disc = Number(discount || 0);
    const finalTotal =
      allPriced && !Number.isNaN(del) && !Number.isNaN(disc)
        ? Math.max(0, subtotal + del - disc)
        : null;
    return { allPriced, subtotal, delivery: del, discount: disc, finalTotal };
  }, [itemPrices, deliveryCharges, discount]);

  if (!order) return null;

  const isCancelled = order.status === 'CANCELLED';
  const isPostDispatchLocked = POST_DISPATCH_LOCKED_ORDER_STATUSES.has(order.status);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (updatePricingMutation.isPending) return;
    setFormError('');

    if (isCancelled) {
      setFormError('Cannot update pricing on a cancelled order.');
      return;
    }

    try {
      const payload = {
        orderId: order.id,
        financialNotes: financialNotes.trim(),
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      };

      if (!isPostDispatchLocked) {
        payload.itemPrices = itemPrices.map((row) => ({
          itemId: row.itemId,
          unitPrice: row.unitPrice === '' ? null : Number(row.unitPrice),
        }));
        payload.deliveryCharges = deliveryCharges === '' ? 0 : Number(deliveryCharges);
        payload.discount = discount === '' ? 0 : Number(discount);
        payload.paymentDueDate = paymentDueDate || null;
      }

      const updatedOrder = await updatePricingMutation.mutateAsync(payload);
      onClose?.();

      const revBumped =
        updatedOrder &&
        (updatedOrder.customerRevisionNumber ?? updatedOrder.revisionNumber) !==
          (order.customerRevisionNumber ?? order.revisionNumber);

      if (revBumped && !isOrderCurrentRevisionApproved(updatedOrder)) {
        const msg = `Order pricing updated (Revision v${updatedOrder.customerRevisionNumber}). Customer approval is required for this updated revision before proceeding.`;
        toast.info(msg);
        onRequiresApproval?.(updatedOrder, msg);
      } else {
        toast.success(`Pricing updated for ${order.orderNumber}.`);
        onUpdated?.(updatedOrder);
      }
    } catch (err) {
      const msg = err?.message || 'Unable to update order pricing.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Update Pricing — ${order.orderNumber}`}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isPostDispatchLocked && !isCancelled && (
          <div className="rounded-xl border border-[#F5D6A7] bg-semantic-warning-bg px-3.5 py-2.5 text-xs text-[#9A5409]">
            Agreed pricing is locked because this order is <strong>{order.status.replaceAll('_', ' ')}</strong>. You may still update internal financial notes below.
          </div>
        )}

        {!isPostDispatchLocked && (
          <div className="rounded-xl border border-brand-border bg-brand-subtle px-3.5 py-2.5 text-xs text-brand-secondary">
            Updating item prices, delivery charges, discount, or payment due date creates a new customer revision requiring manual customer approval.
          </div>
        )}

        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-[#B02A1E]"
          >
            {formError}
          </div>
        )}

        {!isPostDispatchLocked && (
          <>
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-brand-ink">Item Unit Prices (INR)</p>
              <div className="space-y-2">
                {itemPrices.map((row) => (
                  <div
                    key={row.itemId}
                    className="rounded-xl border border-brand-border bg-brand-bg/50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="text-xs">
                      <p className="font-semibold text-brand-ink">
                        Item #{row.itemNumber} · Qty {row.quantity}
                      </p>
                      <p className="text-brand-secondary">
                        Line Total:{' '}
                        {row.unitPrice !== '' && !Number.isNaN(Number(row.unitPrice))
                          ? formatINR(Number(row.unitPrice) * row.quantity)
                          : 'Pending'}
                      </p>
                    </div>
                    <div className="w-full sm:w-44">
                      <Input
                        id={`pricing-item-${row.itemNumber}`}
                        aria-label={`Item ${row.itemNumber} unit price`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.unitPrice}
                        onChange={(e) =>
                          setItemPrices((prev) =>
                            prev.map((it) =>
                              it.itemId === row.itemId
                                ? { ...it, unitPrice: e.target.value }
                                : it
                            )
                          )
                        }
                        placeholder="Unit price (INR)"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                id="pricing-delivery-charges"
                name="deliveryCharges"
                label="Delivery Charges (INR)"
                type="number"
                min="0"
                step="0.01"
                value={deliveryCharges}
                onChange={(e) => setDeliveryCharges(e.target.value)}
              />
              <Input
                id="pricing-discount"
                name="discount"
                label="Discount (INR)"
                type="number"
                min="0"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
              <Input
                id="pricing-due-date"
                name="paymentDueDate"
                label="Payment Due Date"
                type="date"
                value={paymentDueDate}
                onChange={(e) => setPaymentDueDate(e.target.value)}
              />
            </div>

            {/* Live Preview Summary */}
            <div className="rounded-xl border border-brand-border bg-brand-subtle p-3.5 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-brand-secondary">Items Subtotal</span>
                <span className="font-medium text-brand-ink">
                  {previewTotals.allPriced ? formatINR(previewTotals.subtotal) : 'Incomplete'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-brand-secondary">Delivery Charges</span>
                <span className="font-medium text-brand-ink">
                  {formatINR(previewTotals.delivery || 0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-brand-secondary">Discount</span>
                <span className="font-medium text-[#B8442F]">
                  − {formatINR(previewTotals.discount || 0)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-brand-border text-sm font-bold text-brand-ink">
                <span>Projected Agreed Total</span>
                <span className="text-brand-teal">
                  {previewTotals.finalTotal !== null
                    ? formatINR(previewTotals.finalTotal)
                    : 'Incomplete'}
                </span>
              </div>
            </div>
          </>
        )}

        <Textarea
          id="pricing-financial-notes"
          name="financialNotes"
          label="Internal Financial Notes (Optional)"
          rows={2}
          disabled={isCancelled || updatePricingMutation.isPending}
          value={financialNotes}
          onChange={(e) => setFinancialNotes(e.target.value)}
          placeholder="Internal pricing breakdown notes or instalment schedule remarks..."
        />

        <Input
          id="pricing-reason"
          name="pricingReason"
          label="Reason for Update (Optional)"
          disabled={isCancelled || updatePricingMutation.isPending}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Added custom gift box packaging charge"
        />

        <div className="flex justify-end gap-2 pt-2 border-t border-brand-border">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={updatePricingMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={isCancelled}
            loading={updatePricingMutation.isPending}
          >
            Save Pricing
          </Button>
        </div>
      </form>
    </Modal>
  );
}
