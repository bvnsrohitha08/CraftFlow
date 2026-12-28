import { useEffect, useState } from 'react';
import { CheckCircle2, Play, Plus } from 'lucide-react';
import { Button, Input, ProgressBar, StatusBadge } from '../ui';

/**
 * Displays item-level production metrics and interactive progress controls
 * when the order is IN_PROGRESS and customer-approved on its current revision.
 */
export function ItemProductionControl({
  item,
  productName = 'Custom Product',
  canUpdate = false,
  lockMessage = '',
  isUpdating = false,
  onUpdateProgress,
}) {
  const orderedQty = Number(item.quantity) || 0;
  const completedQty = Number(item.completedQuantity ?? 0);
  const remainingQty = Math.max(0, orderedQty - completedQty);
  const progressPct =
    orderedQty > 0 ? Math.round((completedQty * 100) / orderedQty) : 0;

  const [draftQty, setDraftQty] = useState(String(completedQty));
  const [draftNotes, setDraftNotes] = useState(item.productionNotes || '');
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    setDraftQty(String(item.completedQuantity ?? 0));
    setDraftNotes(item.productionNotes || '');
    setLocalError('');
  }, [item.completedQuantity, item.productionNotes]);

  const validateAndSubmit = (targetQty, notesOverride = draftNotes) => {
    setLocalError('');
    const parsed = Number(targetQty);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setLocalError('Completed quantity must be a whole number (0 or greater).');
      return;
    }
    if (parsed > orderedQty) {
      setLocalError(
        `Completed quantity (${parsed}) cannot exceed ordered quantity (${orderedQty}).`
      );
      return;
    }

    onUpdateProgress?.(item.id, {
      completedQuantity: parsed,
      productionNotes: notesOverride.trim(),
    });
  };

  return (
    <div className="rounded-xl border border-brand-border bg-white p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-brand-primary flex items-center gap-1.5">
            <Play className="h-3.5 w-3.5 text-brand-teal" />
            Production Tracking — {productName} (Item #{item.itemNumber})
          </p>
          <p className="text-[11px] text-brand-secondary tabular-nums">
            Ordered: <strong className="text-brand-primary">{orderedQty}</strong> •
            Completed: <strong className="text-brand-teal">{completedQty}</strong> •
            Remaining: <strong className="text-brand-primary">{remainingQty}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <StatusBadge status={item.productionStatus || 'NOT_STARTED'} size="sm" />
          <span className="text-xs font-semibold text-brand-teal tabular-nums">
            {progressPct}%
          </span>
        </div>
      </div>

      <ProgressBar
        value={progressPct}
        showPercentage={false}
        size="sm"
        tone={completedQty >= orderedQty ? 'success' : 'teal'}
      />

      {canUpdate ? (
        <div className="space-y-2.5 pt-1 border-t border-brand-border/60">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-3">
              <Input
                label="Completed Units"
                type="number"
                min={0}
                max={orderedQty}
                step={1}
                disabled={isUpdating}
                value={draftQty}
                onChange={(e) => {
                  setDraftQty(e.target.value);
                  setLocalError('');
                }}
              />
            </div>

            <div className="sm:col-span-5">
              <Input
                label="Production Notes (Optional)"
                disabled={isUpdating}
                value={draftNotes}
                placeholder="e.g. Glazed and firing in kiln"
                onChange={(e) => setDraftNotes(e.target.value)}
              />
            </div>

            <div className="sm:col-span-4 flex flex-wrap items-center gap-1.5 justify-end">
              {completedQty < orderedQty && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isUpdating}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => validateAndSubmit(Math.min(orderedQty, completedQty + 1))}
                >
                  +1
                </Button>
              )}
              {completedQty < orderedQty && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isUpdating}
                  leftIcon={<CheckCircle2 className="h-3.5 w-3.5 text-semantic-success" />}
                  onClick={() => validateAndSubmit(orderedQty)}
                >
                  Complete
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="primary"
                loading={isUpdating}
                onClick={() => validateAndSubmit(draftQty)}
              >
                Update
              </Button>
            </div>
          </div>

          {localError && (
            <p role="alert" className="text-xs font-medium text-semantic-error">
              {localError}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-brand-secondary pt-1 border-t border-brand-border/60">
          <span>
            {item.productionNotes
              ? `Production note: ${item.productionNotes}`
              : 'No item production notes recorded.'}
          </span>
          {lockMessage && (
            <span className="font-medium text-brand-primary">{lockMessage}</span>
          )}
        </div>
      )}
    </div>
  );
}
