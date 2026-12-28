import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_TYPE_OPTIONS,
  generateIdempotencyKey,
  getTodayIstDateString,
  toIstTransactionDateIso,
} from '../../services/financeService';
import { useRecordOrderPaymentMutation } from '../../hooks/useFinances';
import { formatINR } from '../../utils/formatters';
import { Button, Input, Modal, Select, Textarea } from '../ui';

const TWO_DECIMAL_REGEX = /^\d+(\.\d{1,2})?$/;

/**
 * Shared manual payment recording modal used across /finances and /orders/:id.
 * Displays remaining balance up-front and guards against duplicate submissions via Idempotency-Key.
 */
export function RecordPaymentModal({ isOpen, onClose, order, onRecorded }) {
  const recordPaymentMutation = useRecordOrderPaymentMutation(order?.id || null);
  const idempotencyKeyRef = useRef(null);

  const [amount, setAmount] = useState('');
  const [paymentType, setPaymentType] = useState('ADVANCE');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [paymentDate, setPaymentDate] = useState(getTodayIstDateString());
  const [transactionReference, setTransactionReference] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const paySummary = order?.financeSummary?.paymentSummary || {};
  const finalAmount = paySummary.finalOrderAmount ?? order?.pricing?.finalOrderAmount ?? null;
  const totalReceived = paySummary.totalReceived ?? 0;
  const pendingBalance = paySummary.pendingBalance ?? null;
  const pricingStatus = paySummary.pricingStatus || order?.pricing?.pricingStatus || 'UNPRICED';
  const isCancelled = order?.status === 'CANCELLED';

  useEffect(() => {
    if (!isOpen || !order) return;
    idempotencyKeyRef.current = generateIdempotencyKey('pay');
    const summary = order.financeSummary?.paymentSummary || {};
    const remaining = summary.pendingBalance;
    const received = summary.totalReceived ?? 0;

    setAmount(
      remaining !== null && remaining !== undefined && remaining > 0
        ? String(remaining)
        : ''
    );
    setPaymentType(received > 0 ? 'FINAL' : 'ADVANCE');
    setPaymentMethod('UPI');
    setPaymentDate(getTodayIstDateString());
    setTransactionReference('');
    setNotes('');
    setFormError('');
  }, [isOpen, order]);

  if (!order) return null;

  const canRecord =
    !isCancelled &&
    pricingStatus === 'PRICED' &&
    pendingBalance !== null &&
    pendingBalance > 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (recordPaymentMutation.isPending) return;
    setFormError('');

    if (isCancelled) {
      setFormError('Cannot record new payments for a cancelled order.');
      return;
    }
    if (pricingStatus !== 'PRICED') {
      setFormError('Complete order pricing is required before recording payments.');
      return;
    }

    const trimmedAmount = String(amount).trim();
    if (!trimmedAmount || !TWO_DECIMAL_REGEX.test(trimmedAmount)) {
      setFormError('Enter a valid positive amount with up to 2 decimal places.');
      return;
    }
    const numericAmount = Number(trimmedAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Payment amount must be greater than zero.');
      return;
    }
    if (pendingBalance !== null && numericAmount > pendingBalance + 0.0001) {
      setFormError(
        `Payment amount (${formatINR(numericAmount)}) exceeds remaining balance (${formatINR(pendingBalance)}).`
      );
      return;
    }
    if (!paymentDate) {
      setFormError('Payment date is required.');
      return;
    }

    try {
      const result = await recordPaymentMutation.mutateAsync({
        orderId: order.id,
        idempotencyKey: idempotencyKeyRef.current || generateIdempotencyKey('pay'),
        amount: numericAmount,
        paymentDate: toIstTransactionDateIso(paymentDate),
        paymentMethod,
        paymentType,
        transactionReference: transactionReference.trim(),
        notes: notes.trim(),
      });
      toast.success(
        `Recorded ${formatINR(numericAmount)} payment for ${order.orderNumber}.`
      );
      onClose?.();
      onRecorded?.(result);
    } catch (err) {
      const msg = err?.message || 'Unable to record payment.';
      setFormError(msg);
      toast.error(msg);
      // Generate a fresh key only if payload validation failed so user can correct & retry cleanly
      idempotencyKeyRef.current = generateIdempotencyKey('pay');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Record Payment — ${order.orderNumber}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Order & Remaining Balance Summary */}
        <div className="rounded-xl border border-brand-border bg-brand-subtle p-3.5 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-brand-ink">
              {order.customerSnapshot?.name || 'Customer'}
            </span>
            <span className="text-brand-secondary">
              {order.templateSnapshot?.templateName || 'Custom Order'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-brand-border/70">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Order Total
              </p>
              <p className="font-semibold text-brand-ink mt-0.5">
                {finalAmount !== null ? formatINR(finalAmount) : 'Pending'}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Received
              </p>
              <p className="font-semibold text-brand-teal mt-0.5">
                {formatINR(totalReceived)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Remaining
              </p>
              <p className="font-bold text-[#B8442F] mt-0.5">
                {pendingBalance !== null ? formatINR(pendingBalance) : '—'}
              </p>
            </div>
          </div>
        </div>

        {!canRecord && (
          <div
            role="alert"
            className="rounded-xl border border-[#F5D6A7] bg-semantic-warning-bg px-3.5 py-2.5 text-xs text-[#9A5409]"
          >
            {isCancelled
              ? 'Payments cannot be recorded on a cancelled order.'
              : pricingStatus !== 'PRICED'
                ? 'Complete all item unit prices before recording customer payments.'
                : 'This order has no remaining balance to collect.'}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id="payment-amount"
            name="paymentAmount"
            label="Payment Amount (INR)"
            type="number"
            min="0.01"
            step="0.01"
            required
            disabled={!canRecord || recordPaymentMutation.isPending}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            hint={
              pendingBalance !== null && pendingBalance > 0
                ? `Max remaining: ${formatINR(pendingBalance)}`
                : undefined
            }
          />
          <Input
            id="payment-date"
            name="paymentDate"
            label="Payment Date"
            type="date"
            required
            disabled={!canRecord || recordPaymentMutation.isPending}
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            id="payment-type"
            name="paymentType"
            label="Payment Type"
            required
            placeholder=""
            disabled={!canRecord || recordPaymentMutation.isPending}
            value={paymentType}
            onChange={(e) => setPaymentType(e.target.value)}
            options={PAYMENT_TYPE_OPTIONS}
          />
          <Select
            id="payment-method"
            name="paymentMethod"
            label="Payment Method"
            required
            placeholder=""
            disabled={!canRecord || recordPaymentMutation.isPending}
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            options={PAYMENT_METHOD_OPTIONS}
          />
        </div>

        <Input
          id="payment-reference"
          name="transactionReference"
          label="Transaction Reference (Optional)"
          disabled={!canRecord || recordPaymentMutation.isPending}
          value={transactionReference}
          onChange={(e) => setTransactionReference(e.target.value)}
          placeholder="e.g. UPI UTR / Bank Ref / Receipt #"
        />

        <Textarea
          id="payment-notes"
          name="paymentNotes"
          label="Notes (Optional)"
          rows={2}
          disabled={!canRecord || recordPaymentMutation.isPending}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. 50% advance received before starting production"
        />

        <div className="flex justify-end gap-2 pt-2 border-t border-brand-border">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={recordPaymentMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={!canRecord}
            loading={recordPaymentMutation.isPending}
          >
            Confirm Payment
          </Button>
        </div>
      </form>
    </Modal>
  );
}
