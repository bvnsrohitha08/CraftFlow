import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  EXPENSE_CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
} from '../../services/financeService';
import {
  useVoidOrderExpenseMutation,
  useVoidOrderPaymentMutation,
} from '../../hooks/useFinances';
import { formatDate, formatINR } from '../../utils/formatters';
import { Button, Modal, Textarea } from '../ui';

/**
 * Shared confirmation modal for voiding an active payment or expense record.
 * Requires a mandatory reason and preserves the audit trail.
 */
export function VoidTransactionModal({ isOpen, onClose, target, onVoided }) {
  const voidPaymentMutation = useVoidOrderPaymentMutation(target?.orderId || null);
  const voidExpenseMutation = useVoidOrderExpenseMutation(target?.orderId || null);

  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setReason('');
    setFormError('');
  }, [isOpen, target?.recordId]);

  if (!target) return null;

  const isPayment = target.kind === 'PAYMENT';
  const isSubmitting = voidPaymentMutation.isPending || voidExpenseMutation.isPending;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError('');

    if (!reason.trim()) {
      setFormError('Please provide a reason for voiding this transaction.');
      return;
    }

    try {
      const result = isPayment
        ? await voidPaymentMutation.mutateAsync({
            orderId: target.orderId,
            paymentId: target.recordId,
            reason: reason.trim(),
          })
        : await voidExpenseMutation.mutateAsync({
            orderId: target.orderId,
            expenseId: target.recordId,
            reason: reason.trim(),
          });
      toast.success(
        isPayment
          ? `Payment of ${formatINR(target.amount)} voided. Balances recalculated.`
          : `Expense of ${formatINR(target.amount)} voided. Totals recalculated.`
      );
      onClose?.();
      onVoided?.(result);
    } catch (err) {
      const msg = err?.message || 'Unable to void transaction.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isPayment ? 'Void Payment Record?' : 'Void Expense Record?'}
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-[#F4C2BD] bg-[#FFF8F7] p-3.5 text-xs space-y-1">
          <p className="font-semibold text-[#B02A1E]">
            {target.orderNumber} · {formatINR(target.amount)}
          </p>
          <p className="text-brand-secondary">
            {isPayment
              ? `${PAYMENT_TYPE_LABELS[target.paymentType] || target.paymentType} via ${PAYMENT_METHOD_LABELS[target.paymentMethod] || target.paymentMethod}`
              : `${EXPENSE_CATEGORY_LABELS[target.category] || target.category}: ${target.description}`}
          </p>
          {target.date && (
            <p className="text-brand-secondary">Date: {formatDate(target.date)}</p>
          )}
          <p className="text-brand-secondary pt-1">
            Voided records remain visible in audit history and are excluded from active totals.
          </p>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-[#B02A1E]"
          >
            {formError}
          </div>
        )}

        <Textarea
          id="void-transaction-reason"
          name="voidReason"
          label="Reason for Voiding"
          required
          rows={2}
          disabled={isSubmitting}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Duplicate entry or incorrect amount recorded"
        />

        <div className="flex justify-end gap-2 pt-2 border-t border-brand-border">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Keep Record
          </Button>
          <Button type="submit" variant="danger" loading={isSubmitting}>
            Confirm Void
          </Button>
        </div>
      </form>
    </Modal>
  );
}
