import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  APPROVAL_CHANNEL_OPTIONS,
  APPROVAL_DECISION_OPTIONS,
} from '../../services/orderService';
import { useRecordOrderApprovalMutation } from '../../hooks/useOrders';
import { Button, Modal, Select, Textarea } from '../ui';

/**
 * Shared manual customer approval modal anchored to the order's current customerRevisionNumber.
 * Reused across Order Details and Deliveries workspace so approval safeguards stay identical.
 */
export function OrderApprovalModal({
  isOpen,
  onClose,
  order,
  defaultDecision = 'APPROVED',
  contextMessage = '',
  onRecorded,
}) {
  const recordApprovalMutation = useRecordOrderApprovalMutation(order?.id || null);

  const [decision, setDecision] = useState(defaultDecision);
  const [channel, setChannel] = useState('WHATSAPP');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setDecision(defaultDecision || 'APPROVED');
    setChannel(order?.approvalChannel || 'WHATSAPP');
    setNotes('');
    setFormError('');
  }, [isOpen, defaultDecision, order?.id, order?.approvalChannel]);

  if (!order) return null;

  const currentCustomerRev =
    order.customerRevisionNumber ?? order.revisionNumber ?? 1;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (recordApprovalMutation.isPending) return;
    setFormError('');

    try {
      const updated = await recordApprovalMutation.mutateAsync({
        orderId: order.id,
        approvalStatus: decision,
        approvalChannel: channel,
        customerRevisionNumber: currentCustomerRev,
        approvalNotes: notes.trim(),
      });
      toast.success(
        decision === 'APPROVED'
          ? `Customer approval recorded for Revision v${currentCustomerRev}.`
          : `Customer rejection recorded for Revision v${currentCustomerRev}.`
      );
      onClose?.();
      onRecorded?.(updated, decision);
    } catch (err) {
      const msg = err?.message || 'Unable to record approval decision.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Record Customer Approval — Rev v${currentCustomerRev}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {contextMessage ? (
          <div className="rounded-xl border border-[#F5D6A7] bg-semantic-warning-bg px-3.5 py-2.5 text-xs text-[#9A5409]">
            {contextMessage}
          </div>
        ) : (
          <p className="text-xs text-brand-secondary">
            Customer-facing order details are tracked on{' '}
            <strong>Revision v{currentCustomerRev}</strong>. Record the
            customer&apos;s manual response below.
          </p>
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
          <Select
            id="shared-approval-decision"
            name="approvalDecision"
            label="Decision"
            required
            placeholder=""
            value={decision}
            onChange={(e) => setDecision(e.target.value)}
            options={APPROVAL_DECISION_OPTIONS}
          />
          <Select
            id="shared-approval-channel"
            name="approvalChannel"
            label="Approval Channel"
            required
            placeholder=""
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            options={APPROVAL_CHANNEL_OPTIONS}
          />
        </div>

        <Textarea
          id="shared-approval-notes"
          name="approvalNotes"
          label="Approval Notes (Optional)"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. Customer confirmed courier/pickup details on WhatsApp"
        />

        <div className="flex justify-end gap-2 pt-2 border-t border-brand-border">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={recordApprovalMutation.isPending}
          >
            Close
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={recordApprovalMutation.isPending}
          >
            Save Approval Decision
          </Button>
        </div>
      </form>
    </Modal>
  );
}
