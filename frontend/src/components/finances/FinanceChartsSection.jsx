import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, PieChart as PieChartIcon, Receipt } from 'lucide-react';
import {
  EXPENSE_CATEGORY_LABELS,
  isDateStringInResolvedPeriod,
  toIstCalendarDateString,
} from '../../services/financeService';
import { formatINR } from '../../utils/formatters';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from '../ui';

const PAYMENT_STATUS_CHART_META = [
  { key: 'PAID', label: 'Paid', color: '#287D78' },
  { key: 'PARTIALLY_PAID', label: 'Partially Paid', color: '#5BA39E' },
  { key: 'UNPAID', label: 'Unpaid', color: '#ED947E' },
  { key: 'OVERPAID', label: 'Overpaid', color: '#D97706' },
  { key: 'UNPRICED', label: 'Unpriced', color: '#94A8A2' },
];

const EXPENSE_CATEGORY_COLORS = {
  MATERIAL: '#287D78',
  LABOUR: '#5BA39E',
  PACKAGING: '#ED947E',
  DELIVERY: '#D97706',
  OTHER: '#647872',
};

const formatShortBucketLabel = (bucketKey, useMonthly) => {
  if (!bucketKey) return '';
  if (useMonthly) {
    const [y, m] = bucketKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 1));
    return dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  }
  const [y, m, d] = bucketKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
};

/**
 * Recharts financial analytics visualizations grounded strictly in recorded transactions
 * and backend-computed order payment statuses (never generating artificial points).
 */
export function FinanceChartsSection({ orders = [], resolvedPeriod, financialAnalytics }) {
  // 1. Payments Received vs Expenses Over Time (actual recorded dates within period)
  const cashFlowSeries = useMemo(() => {
    const activeEntries = [];
    for (const order of orders) {
      for (const p of order.payments || []) {
        if ((p.status || 'ACTIVE') !== 'ACTIVE') continue;
        const cal = toIstCalendarDateString(p.paymentDate);
        if (!cal || !isDateStringInResolvedPeriod(cal, resolvedPeriod)) continue;
        activeEntries.push({ cal, type: 'payment', amount: Number(p.amount || 0) });
      }
      for (const e of order.expenses || []) {
        if ((e.status || 'ACTIVE') !== 'ACTIVE') continue;
        const cal = toIstCalendarDateString(e.expenseDate);
        if (!cal || !isDateStringInResolvedPeriod(cal, resolvedPeriod)) continue;
        activeEntries.push({ cal, type: 'expense', amount: Number(e.amount || 0) });
      }
    }

    if (activeEntries.length === 0) return [];

    const dates = activeEntries.map((x) => x.cal).sort();
    const firstMs = Date.parse(`${dates[0]}T00:00:00Z`);
    const lastMs = Date.parse(`${dates[dates.length - 1]}T00:00:00Z`);
    const spanDays = Math.round((lastMs - firstMs) / (24 * 60 * 60 * 1000));
    const useMonthly = spanDays > 60;

    const bucketMap = new Map();
    for (const entry of activeEntries) {
      const key = useMonthly ? entry.cal.slice(0, 7) : entry.cal;
      if (!bucketMap.has(key)) {
        bucketMap.set(key, {
          key,
          label: formatShortBucketLabel(key, useMonthly),
          paymentsReceived: 0,
          expenses: 0,
        });
      }
      const bucket = bucketMap.get(key);
      if (entry.type === 'payment') {
        bucket.paymentsReceived = Number((bucket.paymentsReceived + entry.amount).toFixed(2));
      } else {
        bucket.expenses = Number((bucket.expenses + entry.amount).toFixed(2));
      }
    }

    return Array.from(bucketMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [orders, resolvedPeriod]);

  // 2. Payment Status Distribution across non-cancelled owner orders
  const paymentStatusData = useMemo(() => {
    const counts = {
      PAID: 0,
      PARTIALLY_PAID: 0,
      UNPAID: 0,
      OVERPAID: 0,
      UNPRICED: 0,
    };

    for (const order of orders) {
      if (order.status === 'CANCELLED') continue;
      const st = order.financeSummary?.paymentSummary?.paymentStatus || 'UNPRICED';
      if (counts[st] !== undefined) counts[st] += 1;
    }

    return PAYMENT_STATUS_CHART_META.map((item) => ({
      name: item.label,
      value: counts[item.key],
      color: item.color,
    })).filter((item) => item.value > 0);
  }, [orders]);

  // 3. Expense Category Distribution (filtered by selected period when active)
  const expenseCategoryData = useMemo(() => {
    const totals = {
      MATERIAL: 0,
      PACKAGING: 0,
      LABOUR: 0,
      DELIVERY: 0,
      OTHER: 0,
    };

    if (!resolvedPeriod?.isFiltered && financialAnalytics?.expensesByCategory) {
      for (const key of Object.keys(totals)) {
        totals[key] = Number(financialAnalytics.expensesByCategory[key] || 0);
      }
    } else {
      for (const order of orders) {
        for (const e of order.expenses || []) {
          if ((e.status || 'ACTIVE') !== 'ACTIVE') continue;
          const cal = toIstCalendarDateString(e.expenseDate);
          if (!isDateStringInResolvedPeriod(cal, resolvedPeriod)) continue;
          if (totals[e.category] !== undefined) {
            totals[e.category] = Number((totals[e.category] + Number(e.amount || 0)).toFixed(2));
          }
        }
      }
    }

    return Object.entries(totals)
      .map(([key, amount]) => ({
        category: key,
        name: EXPENSE_CATEGORY_LABELS[key] || key,
        amount,
        color: EXPENSE_CATEGORY_COLORS[key] || '#287D78',
      }))
      .filter((item) => item.amount > 0);
  }, [orders, resolvedPeriod, financialAnalytics]);

  return (
    <div className="space-y-5">
      {/* Payments Received vs Expenses Over Time */}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader>
          <CardTitle>Payments Received vs. Expenses Over Time</CardTitle>
          <CardDescription>
            Recorded cash inflows and order-linked expenses by actual transaction date (
            {resolvedPeriod?.label || 'All Time'}). Voided records are excluded.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {cashFlowSeries.length === 0 ? (
            <EmptyState
              icon={<BarChart3 className="h-6 w-6" />}
              title="No recorded transactions in this period"
              description="Record a customer payment or order expense to view cash flow trends over time."
            />
          ) : (
            <div className="h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={cashFlowSeries}
                  margin={{ top: 8, right: 16, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E6F0EC" />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#647872', fontSize: 12 }}
                    axisLine={{ stroke: '#DCE8E4' }}
                  />
                  <YAxis
                    tick={{ fill: '#647872', fontSize: 12 }}
                    axisLine={{ stroke: '#DCE8E4' }}
                    tickFormatter={(v) => `₹${v}`}
                    width={68}
                  />
                  <Tooltip
                    formatter={(val, name) => [formatINR(val), name]}
                    contentStyle={{
                      borderRadius: '12px',
                      borderColor: '#DCE8E4',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="paymentsReceived"
                    name="Payments Received"
                    fill="#287D78"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                  <Bar
                    dataKey="expenses"
                    name="Expenses"
                    fill="#ED947E"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={42}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Two-column Distribution Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Payment Status Distribution */}
        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle>Order Payment Status Distribution</CardTitle>
            <CardDescription>
              Current payment status across all non-cancelled orders.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {paymentStatusData.length === 0 ? (
              <EmptyState
                icon={<PieChartIcon className="h-6 w-6" />}
                title="No active orders yet"
                description="Create custom orders to track payment completion across your studio."
              />
            ) : (
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentStatusData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={84}
                      paddingAngle={3}
                    >
                      {paymentStatusData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val, name) => [
                        `${val} ${val === 1 ? 'order' : 'orders'}`,
                        name,
                      ]}
                      contentStyle={{
                        borderRadius: '12px',
                        borderColor: '#DCE8E4',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Expense Category Distribution */}
        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle>Expense Category Breakdown</CardTitle>
            <CardDescription>
              Active order-linked expenses by category ({resolvedPeriod?.label || 'All Time'}).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {expenseCategoryData.length === 0 ? (
              <EmptyState
                icon={<Receipt className="h-6 w-6" />}
                title="No expenses recorded in this period"
                description="Log material, packaging, labour, or delivery expenses against orders to see category distribution."
              />
            ) : (
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={expenseCategoryData}
                    layout="vertical"
                    margin={{ top: 8, right: 20, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E6F0EC" />
                    <XAxis
                      type="number"
                      tick={{ fill: '#647872', fontSize: 12 }}
                      axisLine={{ stroke: '#DCE8E4' }}
                      tickFormatter={(v) => `₹${v}`}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      tick={{ fill: '#263D3B', fontSize: 12 }}
                      axisLine={{ stroke: '#DCE8E4' }}
                      width={96}
                    />
                    <Tooltip
                      formatter={(val) => [formatINR(val), 'Expenses']}
                      contentStyle={{
                        borderRadius: '12px',
                        borderColor: '#DCE8E4',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="amount" name="Expenses" radius={[0, 6, 6, 0]} maxBarSize={28}>
                      {expenseCategoryData.map((entry) => (
                        <Cell key={entry.category} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
