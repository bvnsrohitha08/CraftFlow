import { Link } from 'react-router-dom';
import { Clock, Package, Receipt, Wrench } from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { formatPaiseINR } from '../../utils/formatters';
import { ProgressBar } from '../ui';

export function BusinessOverviewStrip({
  overview,
  financialAnalytics,
  productionAnalytics,
  preset = 'ALL_TIME',
}) {
  const isFiltered = preset !== 'ALL_TIME';
  const totalExpensesPaise = isFiltered
    ? financialAnalytics?.periodCashFlow?.expensesRecordedPaise ?? 0
    : financialAnalytics?.totalRecordedExpensesPaise ?? 0;
  const allTimeExpensesPaise = financialAnalytics?.totalRecordedExpensesPaise ?? 0;
  const pendingPaymentsPaise = financialAnalytics?.totalPendingPaymentsPaise ?? 0;

  const totalActiveOrders = overview?.totalActiveOrders ?? 0;
  const totalOrders = overview?.totalOrders ?? 0;
  const overdueOrders = overview?.overdueOrders ?? 0;
  const ordersDueToday = overview?.ordersDueToday ?? 0;

  const orderedQty = productionAnalytics?.totalOrderedQuantity ?? 0;
  const completedQty = productionAnalytics?.totalCompletedQuantity ?? 0;
  const prodPct = productionAnalytics?.overallProgressPercentage ?? 0;
  const activeProdOrders = productionAnalytics?.activeProductionOrderCount ?? 0;

  return (
    <section
      aria-label="Additional business overview"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      {/* Total Expenses */}
      <Link
        to={ROUTES.FINANCES}
        className="rounded-2xl bg-brand-card border border-brand-border p-4 shadow-[0_1px_6px_rgba(38,61,59,0.03)] hover:border-brand-teal/40 transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-brand-muted">
            {isFiltered ? 'Period Expenses' : 'Total Expenses'}
          </span>
          <span className="h-8 w-8 rounded-lg bg-[#FDF1ED] text-[#D15B44] flex items-center justify-center">
            <Receipt className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 text-lg font-bold text-brand-ink tabular-nums">
          {formatPaiseINR(totalExpensesPaise)}
        </p>
        <p className="text-[11px] text-brand-muted mt-0.5 truncate">
          {isFiltered
            ? `All-time recorded: ${formatPaiseINR(allTimeExpensesPaise)}`
            : 'Recorded studio & order expenses'}
        </p>
      </Link>

      {/* Pending Payments */}
      <Link
        to={ROUTES.FINANCES}
        className="rounded-2xl bg-brand-card border border-brand-border p-4 shadow-[0_1px_6px_rgba(38,61,59,0.03)] hover:border-brand-teal/40 transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-brand-muted">
            Pending Payments
          </span>
          <span className="h-8 w-8 rounded-lg bg-[#EAF6F3] text-brand-teal flex items-center justify-center">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 text-lg font-bold text-brand-ink tabular-nums">
          {formatPaiseINR(pendingPaymentsPaise)}
        </p>
        <p className="text-[11px] text-brand-muted mt-0.5 truncate">
          Remaining balance on active priced orders
        </p>
      </Link>

      {/* Active Orders */}
      <Link
        to={ROUTES.ORDERS}
        className="rounded-2xl bg-brand-card border border-brand-border p-4 shadow-[0_1px_6px_rgba(38,61,59,0.03)] hover:border-brand-teal/40 transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-brand-muted">
            Active Orders
          </span>
          <span className="h-8 w-8 rounded-lg bg-[#EAF6F3] text-brand-teal flex items-center justify-center">
            <Package className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-2 text-lg font-bold text-brand-ink tabular-nums">
          {totalActiveOrders}
          <span className="text-xs font-normal text-brand-muted ml-1.5">
            of {totalOrders} total
          </span>
        </p>
        <p className="text-[11px] text-brand-muted mt-0.5 truncate">
          {overdueOrders > 0
            ? `${overdueOrders} overdue · ${ordersDueToday} due today`
            : `${ordersDueToday} due today`}
        </p>
      </Link>

      {/* Production Progress */}
      <Link
        to={ROUTES.PRODUCTION}
        className="rounded-2xl bg-brand-card border border-brand-border p-4 shadow-[0_1px_6px_rgba(38,61,59,0.03)] hover:border-brand-teal/40 transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-brand-muted">
            Production Progress
          </span>
          <span className="h-8 w-8 rounded-lg bg-[#FDF1ED] text-[#D15B44] flex items-center justify-center">
            <Wrench className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p className="text-lg font-bold text-brand-ink tabular-nums">
            {orderedQty > 0 ? `${Math.round(prodPct)}%` : '0%'}
          </p>
          <span className="text-[11px] text-brand-muted tabular-nums">
            {orderedQty > 0
              ? `${completedQty}/${orderedQty} items`
              : 'No active items'}
          </span>
        </div>
        <div className="mt-1.5">
          <ProgressBar
            value={orderedQty > 0 ? prodPct : 0}
            tone="teal"
            size="sm"
          />
        </div>
        <p className="text-[11px] text-brand-muted mt-1 truncate">
          Across {activeProdOrders} active {activeProdOrders === 1 ? 'order' : 'orders'}
        </p>
      </Link>
    </section>
  );
}
