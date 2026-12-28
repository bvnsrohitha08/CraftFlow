import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  EXPENSE_CATEGORY_OPTIONS,
  generateIdempotencyKey,
  getTodayIstDateString,
  toIstTransactionDateIso,
} from '../../services/financeService';
import { useRecordOrderExpenseMutation } from '../../hooks/useFinances';
import { formatINR } from '../../utils/formatters';
import { Button, Input, Modal, Select, Textarea } from '../ui';

const TWO_DECIMAL_REGEX = /^\d+(\.\d{1,2})?$/;

/**
 * Shared order-linked expense recording modal used across /finances and /orders/:id.
 */
export function RecordExpenseModal({ isOpen, onClose, order, onRecorded }) {
  const recordExpenseMutation = useRecordOrderExpenseMutation(order?.id || null);
  const idempotencyKeyRef = useRef(null);

  const [category, setCategory] = useState('MATERIAL');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayIstDateString());
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen || !order) return;
    idempotencyKeyRef.current = generateIdempotencyKey('exp');
    setCategory('MATERIAL');
    setDescription('');
    setAmount('');
    setExpenseDate(getTodayIstDateString());
    setNotes('');
    setFormError('');
  }, [isOpen, order]);

  if (!order) return null;

  const existingTotalExpenses = order.financeSummary?.expenseSummary?.totalExpenses ?? 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (recordExpenseMutation.isPending) return;
    setFormError('');

    if (!description.trim()) {
      setFormError('Expense description is required.');
      return;
    }

    const trimmedAmount = String(amount).trim();
    if (!trimmedAmount || !TWO_DECIMAL_REGEX.test(trimmedAmount)) {
      setFormError('Enter a valid positive amount with up to 2 decimal places.');
      return;
    }
    const numericAmount = Number(trimmedAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Expense amount must be greater than zero.');
      return;
    }
    if (!expenseDate) {
      setFormError('Expense date is required.');
      return;
    }

    try {
      const result = await recordExpenseMutation.mutateAsync({
        orderId: order.id,
        idempotencyKey: idempotencyKeyRef.current || generateIdempotencyKey('exp'),
        category,
        description: description.trim(),
        amount: numericAmount,
        expenseDate: toIstTransactionDateIso(expenseDate),
        notes: notes.trim(),
      });
      toast.success(
        `Recorded ${formatINR(numericAmount)} expense on ${order.orderNumber}.`
      );
      onClose?.();
      onRecorded?.(result);
    } catch (err) {
      const msg = err?.message || 'Unable to record expense.';
      setFormError(msg);
      toast.error(msg);
      idempotencyKeyRef.current = generateIdempotencyKey('exp');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Record Expense — ${order.orderNumber}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-brand-border bg-brand-subtle p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-semibold text-brand-ink">
              {order.customerSnapshot?.name || 'Customer'} ·{' '}
              {order.templateSnapshot?.templateName || 'Custom Order'}
            </p>
            <p className="text-brand-secondary mt-0.5">
              Expenses are linked directly to this order for accurate order profitability.
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
              Recorded Expenses
            </p>
            <p className="font-semibold text-brand-ink">
              {formatINR(existingTotalExpenses)}
            </p>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-[#B02A1E]"
          >
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            id="expense-category"
            name="expenseCategory"
            label="Expense Category"
            required
            placeholder=""
            disabled={recordExpenseMutation.isPending}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            options={EXPENSE_CATEGORY_OPTIONS}
          />
          <Input
            id="expense-date"
            name="expenseDate"
            label="Expense Date"
            type="date"
            required
            disabled={recordExpenseMutation.isPending}
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
          />
        </div>

        <Input
          id="expense-description"
          name="expenseDescription"
          label="Description"
          required
          disabled={recordExpenseMutation.isPending}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="e.g. Terracotta clay, bubble wrap, courier packing"
        />

        <Input
          id="expense-amount"
          name="expenseAmount"
          label="Amount (INR)"
          type="number"
          min="0.01"
          step="0.01"
          required
          disabled={recordExpenseMutation.isPending}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
        />

        <Textarea
          id="expense-notes"
          name="expenseNotes"
          label="Notes (Optional)"
          rows={2}
          disabled={recordExpenseMutation.isPending}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Supplier name, bill reference, or remarks..."
        />

        <div className="flex justify-end gap-2 pt-2 border-t border-brand-border">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={recordExpenseMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={recordExpenseMutation.isPending}
          >
            Save Expense
          </Button>
        </div>
      </form>
    </Modal>
  );
}
