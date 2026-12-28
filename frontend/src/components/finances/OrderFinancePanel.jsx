import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Calendar,
  Edit3,
  ExternalLink,
  Plus,
  Receipt,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import {
  EXPENSE_CATEGORY_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
} from '../../services/financeService';
import { formatDate, formatINR } from '../../utils/formatters';
import { RecordPaymentModal } from './RecordPaymentModal';
import { RecordExpenseModal } from './RecordExpenseModal';
import { EditPricingModal } from './EditPricingModal';
import { VoidTransactionModal } from './VoidTransactionModal';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatusBadge,
} from '../ui';
import { cn } from '../../utils/cn';

/**
 * Reusable Order-level Finance panel embedded inside /orders/:id.
 * Reuses the exact shared financial modals and hooks as /finances.
 */
export function OrderFinancePanel({ order, onRequiresApproval }) {
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showPricingModal, setShowPricingModal] = useState(false);
  const [voidTarget, setVoidTarget] = useState(null);

  if (!order) return null;

  const paySummary = order.financeSummary?.paymentSummary || {};
  const expSummary = order.financeSummary?.expenseSummary || {};
  const prof = order.financeSummary?.profitability || {};
  const payDeadline = order.financeSummary?.paymentDeadlineSummary || {};
  const isCancelled = order.status === 'CANCELLED';

  const canRecordPayment =
    !isCancelled &&
    paySummary.pricingStatus === 'PRICED' &&
    (paySummary.pendingBalance ?? 0) > 0;

  const payments = [...(order.payments || [])].reverse();
  const expenses = [...(order.expenses || [])].reverse();

  return (
    <div className="space-y-5">
      {/* Financial Summary Card */}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader
          action={
            <div className="flex flex-wrap items-center gap-2">
              {canRecordPayment && (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => setShowPaymentModal(true)}
                >
                  Record Payment
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="secondary"
                leftIcon={<Receipt className="h-3.5 w-3.5" />}
                onClick={() => setShowExpenseModal(true)}
              >
                Add Expense
              </Button>
              {!isCancelled && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                  onClick={() => setShowPricingModal(true)}
                >
                  Edit Pricing
                </Button>
              )}
              <Link to={ROUTES.FINANCES}>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                >
                  Finances
                </Button>
              </Link>
            </div>
          }
        >
          <CardTitle>Order Financial Summary</CardTitle>
          <CardDescription>
            Agreed pricing, collected payments, order-linked expenses, and profitability.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge status={paySummary.pricingStatus || 'UNPRICED'} size="sm" />
            <StatusBadge status={paySummary.paymentStatus || 'UNPRICED'} size="sm" />
            {payDeadline.isPaymentOverdue && !isCancelled && (
              <StatusBadge status="OVERDUE" label="Payment Overdue" size="sm" />
            )}
            {order.pricing?.paymentDueDate && (
              <span className="inline-flex items-center gap-1 text-brand-secondary">
                <Calendar className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                Payment Due: <strong className="text-brand-ink">{formatDate(order.pricing.paymentDueDate)}</strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <div className="rounded-xl bg-brand-bg/60 border border-brand-border/80 p-3">
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Order Total
              </p>
              <p className="font-semibold text-brand-ink mt-1 text-sm">
                {paySummary.finalOrderAmount !== null && paySummary.finalOrderAmount !== undefined
                  ? formatINR(paySummary.finalOrderAmount)
                  : 'Unpriced'}
              </p>
            </div>
            <div className="rounded-xl bg-brand-bg/60 border border-brand-border/80 p-3">
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Received
              </p>
              <p className="font-semibold text-brand-teal mt-1 text-sm">
                {formatINR(paySummary.totalReceived ?? 0)}
              </p>
            </div>
            <div className="rounded-xl bg-brand-bg/60 border border-brand-border/80 p-3">
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Outstanding
              </p>
              <p
                className={cn(
                  'font-bold mt-1 text-sm',
                  (paySummary.pendingBalance ?? 0) > 0 ? 'text-[#B8442F]' : 'text-brand-ink'
                )}
              >
                {paySummary.pendingBalance !== null && paySummary.pendingBalance !== undefined
                  ? formatINR(paySummary.pendingBalance)
                  : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-brand-bg/60 border border-brand-border/80 p-3">
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Expenses
              </p>
              <p className="font-semibold text-brand-ink mt-1 text-sm">
                {formatINR(expSummary.totalExpenses ?? 0)}
              </p>
            </div>
            <div className="rounded-xl bg-brand-bg/60 border border-brand-border/80 p-3">
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Est. Profit
              </p>
              <p
                className={cn(
                  'font-semibold mt-1 text-sm',
                  (prof.estimatedOrderProfit ?? 0) < 0 ? 'text-[#B02A1E]' : 'text-brand-teal'
                )}
              >
                {prof.estimatedOrderProfit !== null && prof.estimatedOrderProfit !== undefined
                  ? formatINR(prof.estimatedOrderProfit)
                  : '—'}
              </p>
            </div>
            <div className="rounded-xl bg-brand-bg/60 border border-brand-border/80 p-3">
              <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                Net Cash Flow
              </p>
              <p className="font-semibold text-brand-ink mt-1 text-sm">
                {formatINR(prof.netRecordedCashFlow ?? 0)}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Two-Column Payment History & Expense History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Payment History */}
        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle>Payment History ({payments.length})</CardTitle>
            <CardDescription>
              Recorded advance, instalment, and final payments for this order.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {payments.length === 0 ? (
              <p className="text-xs text-brand-secondary py-2">
                No payments recorded on this order yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {payments.map((p) => {
                  const isVoided = (p.status || 'ACTIVE') === 'VOIDED';
                  return (
                    <div
                      key={p.id}
                      className={cn(
                        'rounded-xl border p-3 text-xs flex items-start justify-between gap-2.5',
                        isVoided
                          ? 'border-brand-border/70 bg-brand-bg/50 opacity-80'
                          : 'border-brand-border bg-brand-bg/35'
                      )}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={cn(
                            'h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
                            isVoided
                              ? 'bg-[#EEF2F1] text-brand-secondary'
                              : 'bg-[#E6F5EE] text-[#1F7A5A]'
                          )}
                        >
                          <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                'font-bold text-sm',
                                isVoided ? 'line-through text-brand-secondary' : 'text-[#1F7A5A]'
                              )}
                            >
                              {formatINR(p.amount)}
                            </span>
                            <span className="font-medium text-brand-ink">
                              {PAYMENT_TYPE_LABELS[p.paymentType] || p.paymentType} ·{' '}
                              {PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                            </span>
                            <StatusBadge
                              status={isVoided ? 'CANCELLED' : 'COMPLETED'}
                              label={isVoided ? 'Voided' : 'Active'}
                              size="sm"
                            />
                          </div>
                          <p className="text-brand-secondary">
                            {p.paymentDate ? formatDate(p.paymentDate) : '—'}
                            {p.transactionReference ? ` · Ref: ${p.transactionReference}` : ''}
                          </p>
                          {p.notes && <p className="text-brand-secondary break-words">{p.notes}</p>}
                          {isVoided && p.voidReason && (
                            <p className="text-[#B02A1E] break-words">Voided: {p.voidReason}</p>
                          )}
                        </div>
                      </div>
                      {!isVoided && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          leftIcon={<Ban className="h-3 w-3" />}
                          onClick={() =>
                            setVoidTarget({
                              kind: 'PAYMENT',
                              orderId: order.id,
                              orderNumber: order.orderNumber,
                              recordId: p.id,
                              amount: p.amount,
                              paymentType: p.paymentType,
                              paymentMethod: p.paymentMethod,
                              date: p.paymentDate,
                            })
                          }
                          className="shrink-0"
                        >
                          Void
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Expense History */}
        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle>Expense History ({expenses.length})</CardTitle>
            <CardDescription>
              Order-linked material, packaging, labour, and delivery costs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {expenses.length === 0 ? (
              <p className="text-xs text-brand-secondary py-2">
                No expenses recorded on this order yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {expenses.map((exp) => {
                  const isVoided = (exp.status || 'ACTIVE') === 'VOIDED';
                  return (
                    <div
                      key={exp.id}
                      className={cn(
                        'rounded-xl border p-3 text-xs flex items-start justify-between gap-2.5',
                        isVoided
                          ? 'border-brand-border/70 bg-brand-bg/50 opacity-80'
                          : 'border-brand-border bg-brand-bg/35'
                      )}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span
                          className={cn(
                            'h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
                            isVoided
                              ? 'bg-[#EEF2F1] text-brand-secondary'
                              : 'bg-[#FCEBE5] text-[#B8442F]'
                          )}
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                'font-bold text-sm',
                                isVoided ? 'line-through text-brand-secondary' : 'text-[#B8442F]'
                              )}
                            >
                              {formatINR(exp.amount)}
                            </span>
                            <span className="font-medium text-brand-ink break-words">
                              {exp.description}
                            </span>
                            <StatusBadge
                              status={isVoided ? 'CANCELLED' : 'COMPLETED'}
                              label={isVoided ? 'Voided' : 'Active'}
                              size="sm"
                            />
                          </div>
                          <p className="text-brand-secondary">
                            {EXPENSE_CATEGORY_LABELS[exp.category] || exp.category} ·{' '}
                            {exp.expenseDate ? formatDate(exp.expenseDate) : '—'}
                          </p>
                          {exp.notes && (
                            <p className="text-brand-secondary break-words">{exp.notes}</p>
                          )}
                          {isVoided && exp.voidReason && (
                            <p className="text-[#B02A1E] break-words">Voided: {exp.voidReason}</p>
                          )}
                        </div>
                      </div>
                      {!isVoided && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          leftIcon={<Ban className="h-3 w-3" />}
                          onClick={() =>
                            setVoidTarget({
                              kind: 'EXPENSE',
                              orderId: order.id,
                              orderNumber: order.orderNumber,
                              recordId: exp.id,
                              amount: exp.amount,
                              category: exp.category,
                              description: exp.description,
                              date: exp.expenseDate,
                            })
                          }
                          className="shrink-0"
                        >
                          Void
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Shared Financial Modals */}
      <RecordPaymentModal
        isOpen={showPaymentModal}
        onClose={() => setShowPaymentModal(false)}
        order={order}
      />

      <RecordExpenseModal
        isOpen={showExpenseModal}
        onClose={() => setShowExpenseModal(false)}
        order={order}
      />

      <EditPricingModal
        isOpen={showPricingModal}
        onClose={() => setShowPricingModal(false)}
        order={order}
        onRequiresApproval={onRequiresApproval}
      />

      <VoidTransactionModal
        isOpen={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        target={voidTarget}
      />
    </div>
  );
}
