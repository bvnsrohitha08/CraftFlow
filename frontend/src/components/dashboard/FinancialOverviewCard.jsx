import { Link } from 'react-router-dom';
import { BarChart2, ChevronDown } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ROUTES } from '../../constants/routes';
import { DASHBOARD_PERIOD_PRESETS } from '../../services/dashboardService';
import { formatCompactINR, formatINR, formatPaiseINR } from '../../utils/formatters';

function FinancialTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-xl border border-brand-border bg-brand-card px-3.5 py-2.5 shadow-elevated text-xs">
      <div className="flex items-center gap-2 font-semibold text-brand-ink">
        <span
          className="h-2.5 w-2.5 rounded-full shrink-0"
          style={{ backgroundColor: item.color }}
        />
        <span>{item.name}</span>
      </div>
      <p className="mt-1 text-sm font-bold text-brand-ink tabular-nums">
        {formatINR(item.amount)}
      </p>
      <p className="mt-0.5 text-[11px] text-brand-muted max-w-[220px]">
        {item.description}
      </p>
    </div>
  );
}

export function FinancialOverviewCard({
  financialAnalytics,
  preset,
  startDate,
  endDate,
  dateRangeError = '',
  isFetching = false,
  onPresetChange,
  onStartDateChange,
  onEndDateChange,
}) {
  const isFiltered = preset !== 'ALL_TIME';
  const periodCashFlow = financialAnalytics?.periodCashFlow;

  const salesRupees =
    (financialAnalytics?.totalPricedOrderValuePaise ?? 0) / 100;
  const paymentsPaise = isFiltered
    ? periodCashFlow?.paymentsReceivedPaise ?? 0
    : financialAnalytics?.totalPaymentsReceivedPaise ?? 0;
  const expensesPaise = isFiltered
    ? periodCashFlow?.expensesRecordedPaise ?? 0
    : financialAnalytics?.totalRecordedExpensesPaise ?? 0;
  const profitPaise = financialAnalytics?.estimatedOrderProfitPaise ?? 0;
  const pendingPaise = financialAnalytics?.totalPendingPaymentsPaise ?? 0;

  const paymentsRupees = paymentsPaise / 100;
  const expensesRupees = expensesPaise / 100;
  const profitRupees = profitPaise / 100;
  const pendingRupees = pendingPaise / 100;

  const chartData = [
    {
      key: 'sales',
      name: 'Sales Value',
      shortName: 'Sales',
      amount: salesRupees,
      color: '#287D78',
      description: 'Total value across non-cancelled priced orders.',
    },
    {
      key: 'payments',
      name: isFiltered ? 'Period Receipts' : 'Payments Received',
      shortName: isFiltered ? 'Receipts' : 'Payments',
      amount: paymentsRupees,
      color: '#52AD9C',
      description: isFiltered
        ? 'Actual non-voided payments recorded in the selected period.'
        : 'All recorded non-voided customer payments.',
    },
    {
      key: 'expenses',
      name: isFiltered ? 'Period Expenses' : 'Expenses',
      shortName: 'Expenses',
      amount: expensesRupees,
      color: '#ED947E',
      description: isFiltered
        ? 'Actual non-voided expenses recorded in the selected period.'
        : 'All recorded non-voided studio expenses.',
    },
    {
      key: 'profit',
      name: 'Est. Profit',
      shortName: 'Profit',
      amount: profitRupees,
      color: profitRupees < 0 ? '#C94A38' : '#206963',
      description: 'Estimated profit across priced orders minus expenses.',
    },
    {
      key: 'pending',
      name: 'Pending',
      shortName: 'Pending',
      amount: pendingRupees,
      color: '#E6AD6F',
      description: 'Remaining receivable balance on active priced orders.',
    },
  ];

  const hasFinancialActivity = chartData.some((d) => d.amount !== 0);

  return (
    <div className="lg:col-span-7 bg-brand-card rounded-2xl border border-brand-border p-5 shadow-[0_2px_12px_rgba(38,61,59,0.045)] flex flex-col justify-between">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2.5">
            <BarChart2 className="h-5 w-5 text-brand-teal" aria-hidden="true" />
            <div>
              <h2 className="font-display text-[18px] font-bold text-brand-ink">
                Financial Overview
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isFetching && (
              <span className="text-[11px] font-medium text-brand-muted">
                Updating...
              </span>
            )}
            <div className="relative">
              <select
                id="dashboard-financial-period"
                name="financialPeriod"
                aria-label="Financial overview period"
                value={preset}
                onChange={(e) => onPresetChange(e.target.value)}
                className="appearance-none h-8 rounded-lg border border-brand-border bg-brand-card pl-3 pr-8 text-xs font-medium text-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-teal/25"
              >
                {DASHBOARD_PERIOD_PRESETS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-brand-muted"
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {/* Custom Range Controls */}
        {preset === 'CUSTOM' && (
          <div className="mb-3 rounded-xl bg-[#F4F9F7] border border-brand-border px-3 py-2.5 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <label
                htmlFor="dashboard-start-date"
                className="text-xs font-medium text-brand-muted"
              >
                From
              </label>
              <input
                id="dashboard-start-date"
                name="startDate"
                type="date"
                value={startDate}
                onChange={(e) => onStartDateChange(e.target.value)}
                className="h-8 rounded-lg border border-brand-border bg-white px-2.5 text-xs text-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-teal/25"
              />
            </div>
            <div className="flex items-center gap-2">
              <label
                htmlFor="dashboard-end-date"
                className="text-xs font-medium text-brand-muted"
              >
                To
              </label>
              <input
                id="dashboard-end-date"
                name="endDate"
                type="date"
                value={endDate}
                onChange={(e) => onEndDateChange(e.target.value)}
                className="h-8 rounded-lg border border-brand-border bg-white px-2.5 text-xs text-brand-ink focus:outline-none focus:ring-2 focus:ring-brand-teal/25"
              />
            </div>
            {dateRangeError && (
              <p className="text-xs font-medium text-semantic-error">
                {dateRangeError}
              </p>
            )}
          </div>
        )}

        {/* Transparent period cash-flow readout */}
        {isFiltered && periodCashFlow && (
          <div className="mb-3 rounded-xl bg-[#F4F9F7] border border-brand-border/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <span className="font-medium text-brand-ink">
              Period Cash Flow:
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
              <span className="text-brand-teal font-semibold">
                Receipts: {formatPaiseINR(periodCashFlow.paymentsReceivedPaise)}
              </span>
              <span className="text-[#B8442F] font-semibold">
                Expenses: {formatPaiseINR(periodCashFlow.expensesRecordedPaise)}
              </span>
              <span className="text-brand-ink font-semibold">
                Net: {formatPaiseINR(periodCashFlow.netCashFlowPaise)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Chart Area */}
      {hasFinancialActivity ? (
        <>
          <div className="w-full h-[228px] mt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 8, left: -8, bottom: 4 }}
                barCategoryGap="24%"
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E7F0ED"
                />
                <XAxis
                  dataKey="shortName"
                  interval={0}
                  tick={{ fill: '#647872', fontSize: 11 }}
                  axisLine={{ stroke: '#DCE8E4' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactINR}
                  tick={{ fill: '#647872', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <ReferenceLine y={0} stroke="#CBDCD7" strokeWidth={1} />
                <Tooltip
                  cursor={{ fill: 'rgba(215, 236, 230, 0.28)' }}
                  content={<FinancialTooltip />}
                />
                <Bar dataKey="amount" radius={[8, 8, 2, 2]} maxBarSize={44}>
                  {chartData.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 pt-2 text-[11.5px] font-medium text-brand-ink border-t border-[#EEF4F2] mt-2">
            {chartData.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1.5 tabular-nums">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                <span>
                  {item.name} ({formatCompactINR(item.amount)})
                </span>
              </span>
            ))}
          </div>
        </>
      ) : (
        <div className="h-[248px] rounded-2xl border border-dashed border-brand-border bg-[#F8FCFA] flex flex-col items-center justify-center text-center px-6">
          <BarChart2 className="h-9 w-9 text-brand-teal/55 mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-brand-ink">
            No financial activity recorded yet
          </p>
          <p className="text-xs text-brand-muted max-w-sm mt-1">
            Create priced orders, log payments, or record studio expenses to view real INR sales, cash flow, and profitability comparisons.
          </p>
          <Link
            to={ROUTES.ORDER_NEW}
            className="mt-3 text-xs font-semibold text-brand-teal hover:underline"
          >
            Create your first order →
          </Link>
        </div>
      )}
    </div>
  );
}
