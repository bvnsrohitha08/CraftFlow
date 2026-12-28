import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  Calendar,
  CreditCard,
  Edit3,
  ExternalLink,
  IndianRupee,
  Plus,
  Receipt,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import {
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_CATEGORY_OPTIONS,
  FINANCE_PERIOD_OPTIONS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_OPTIONS,
  PAYMENT_STATUS_FILTER_OPTIONS,
  PAYMENT_TYPE_LABELS,
  isDateStringInResolvedPeriod,
  resolveFinancePeriodQuery,
  toIstCalendarDateString,
} from '../../services/financeService';
import { ORDER_STATUS_FILTER_OPTIONS } from '../../services/orderService';
import { useOrdersList } from '../../hooks/useOrders';
import {
  useFinanceDeadlines,
  useFinancialAnalytics,
} from '../../hooks/useFinances';
import { formatDate, formatINR } from '../../utils/formatters';
import { FinanceChartsSection } from '../../components/finances/FinanceChartsSection';
import { RecordPaymentModal } from '../../components/finances/RecordPaymentModal';
import { RecordExpenseModal } from '../../components/finances/RecordExpenseModal';
import { EditPricingModal } from '../../components/finances/EditPricingModal';
import { VoidTransactionModal } from '../../components/finances/VoidTransactionModal';
import { OrderApprovalModal } from '../../components/orders/OrderApprovalModal';
import {
  Button,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
} from '../../components/ui';
import { cn } from '../../utils/cn';

const ORDERS_PAGE_SIZE = 8;
const HISTORY_PAGE_SIZE = 10;

const ORDER_SORT_OPTIONS = [
  { value: 'balance_desc', label: 'Balance Due (High → Low)' },
  { value: 'due_asc', label: 'Payment Due (Soonest)' },
  { value: 'total_desc', label: 'Order Value (High → Low)' },
  { value: 'newest', label: 'Newest Orders First' },
];

const HISTORY_TYPE_OPTIONS = [
  { value: 'ALL', label: 'All Transactions' },
  { value: 'PAYMENT', label: 'Payments Only' },
  { value: 'EXPENSE', label: 'Expenses Only' },
];

const HISTORY_STATUS_OPTIONS = [
  { value: 'ALL', label: 'Active & Voided' },
  { value: 'ACTIVE', label: 'Active Only' },
  { value: 'VOIDED', label: 'Voided Only' },
];

const HISTORY_SORT_OPTIONS = [
  { value: 'date_desc', label: 'Date (Newest First)' },
  { value: 'date_asc', label: 'Date (Oldest First)' },
  { value: 'amount_desc', label: 'Amount (High → Low)' },
];

function FinancesSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading finances workspace">
      <Skeleton className="h-16 rounded-2xl" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
      <Skeleton className="h-64 rounded-2xl" />
    </div>
  );
}

export function FinancesPage() {
  // Period selection
  const [periodKey, setPeriodKey] = useState('ALL_TIME');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const resolvedPeriod = useMemo(
    () => resolveFinancePeriodQuery(periodKey, customStart, customEnd),
    [periodKey, customStart, customEnd]
  );

  const isCustomRangeInvalid = Boolean(
    periodKey === 'CUSTOM' && customStart && customEnd && customStart > customEnd
  );

  const {
    financialAnalytics,
    isLoading: isLoadingAnalytics,
    isFetching: isFetchingAnalytics,
    isError: isAnalyticsError,
    error: analyticsError,
    refetch: refetchAnalytics,
  } = useFinancialAnalytics(resolvedPeriod, { enabled: !isCustomRangeInvalid });

  const { deadlineAnalytics } = useFinanceDeadlines();
  const {
    orders,
    isLoading: isLoadingOrders,
    isError: isOrdersError,
    error: ordersError,
    refetch: refetchOrders,
  } = useOrdersList();

  // Active workspace tab
  const [activeTab, setActiveTab] = useState('orders');

  // Order Payments filters & pagination
  const [orderSearch, setOrderSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [orderSort, setOrderSort] = useState('balance_desc');
  const [orderPage, setOrderPage] = useState(1);

  // Transaction History filters & pagination
  const [historySearch, setHistorySearch] = useState('');
  const [historyType, setHistoryType] = useState('ALL');
  const [historyStatus, setHistoryStatus] = useState('ALL');
  const [historyCategoryOrMethod, setHistoryCategoryOrMethod] = useState('');
  const [historySort, setHistorySort] = useState('date_desc');
  const [historyPage, setHistoryPage] = useState(1);

  // Shared modal targets
  const [paymentModalOrder, setPaymentModalOrder] = useState(null);
  const [expenseModalOrder, setExpenseModalOrder] = useState(null);
  const [pricingModalOrder, setPricingModalOrder] = useState(null);
  const [voidTarget, setVoidTarget] = useState(null);
  const [approvalTarget, setApprovalTarget] = useState({ order: null, message: '' });

  // Overdue payments totals computed from full owner dataset (via backend deadlines/orders)
  const overdueStats = useMemo(() => {
    const overdueList = deadlineAnalytics?.overduePaymentOrders || [];
    let count = overdueList.length;
    let totalAmount = overdueList.reduce(
      (sum, item) => sum + Number(item.pendingPayment || 0),
      0
    );

    if (overdueList.length === 0 && orders.length > 0) {
      let fallbackCount = 0;
      let fallbackAmount = 0;
      for (const order of orders) {
        if (order.status === 'CANCELLED') continue;
        if (order.financeSummary?.paymentDeadlineSummary?.isPaymentOverdue) {
          fallbackCount += 1;
          fallbackAmount += Number(
            order.financeSummary?.paymentSummary?.pendingBalance || 0
          );
        }
      }
      count = fallbackCount;
      totalAmount = fallbackAmount;
    }

    return {
      count,
      totalAmount: Number(totalAmount.toFixed(2)),
    };
  }, [deadlineAnalytics, orders]);

  // Order Payments filtered & sorted list
  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    const list = orders.filter((order) => {
      const paySummary = order.financeSummary?.paymentSummary || {};
      const payDeadline = order.financeSummary?.paymentDeadlineSummary || {};

      if (paymentStatusFilter && paySummary.paymentStatus !== paymentStatusFilter) {
        return false;
      }
      if (orderStatusFilter && order.status !== orderStatusFilter) {
        return false;
      }
      if (overdueOnly) {
        if (order.status === 'CANCELLED' || !payDeadline.isPaymentOverdue) {
          return false;
        }
      }
      if (q) {
        const haystack = [
          order.orderNumber,
          order.customerSnapshot?.name,
          order.customerSnapshot?.phone,
          order.templateSnapshot?.templateName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const aPay = a.financeSummary?.paymentSummary || {};
      const bPay = b.financeSummary?.paymentSummary || {};

      if (orderSort === 'due_asc') {
        const da = a.pricing?.paymentDueDate
          ? new Date(a.pricing.paymentDueDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        const db = b.pricing?.paymentDueDate
          ? new Date(b.pricing.paymentDueDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return (bPay.pendingBalance || 0) - (aPay.pendingBalance || 0);
      }
      if (orderSort === 'total_desc') {
        const ta = aPay.finalOrderAmount ?? -1;
        const tb = bPay.finalOrderAmount ?? -1;
        if (tb !== ta) return tb - ta;
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      if (orderSort === 'newest') {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }

      // Default: balance_desc (overdue + highest outstanding balance first)
      const aOver = a.financeSummary?.paymentDeadlineSummary?.isPaymentOverdue ? 1 : 0;
      const bOver = b.financeSummary?.paymentDeadlineSummary?.isPaymentOverdue ? 1 : 0;
      if (bOver !== aOver) return bOver - aOver;
      const ba = aPay.pendingBalance ?? -1;
      const bb = bPay.pendingBalance ?? -1;
      if (bb !== ba) return bb - ba;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    return list;
  }, [
    orders,
    orderSearch,
    paymentStatusFilter,
    orderStatusFilter,
    overdueOnly,
    orderSort,
  ]);

  const orderTotalPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PAGE_SIZE));
  const safeOrderPage = Math.min(orderPage, orderTotalPages);
  const pagedOrders = useMemo(() => {
    const start = (safeOrderPage - 1) * ORDERS_PAGE_SIZE;
    return filteredOrders.slice(start, start + ORDERS_PAGE_SIZE);
  }, [filteredOrders, safeOrderPage]);

  // Unified Transaction History (all recorded payments & expenses across owner orders)
  const allTransactions = useMemo(() => {
    const rows = [];
    for (const order of orders) {
      for (const p of order.payments || []) {
        rows.push({
          uid: `PAY-${order.id}-${p.id}`,
          kind: 'PAYMENT',
          recordId: p.id,
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName: order.customerSnapshot?.name || 'Customer',
          amount: Number(p.amount || 0),
          date: p.paymentDate,
          calDate: toIstCalendarDateString(p.paymentDate),
          recordedAt: p.recordedAt,
          paymentMethod: p.paymentMethod,
          paymentType: p.paymentType,
          category: null,
          description: `${PAYMENT_TYPE_LABELS[p.paymentType] || p.paymentType} Payment`,
          subLabel: PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod,
          filterCode: `METHOD:${p.paymentMethod}`,
          reference: p.transactionReference || '',
          notes: p.notes || '',
          status: p.status || 'ACTIVE',
          voidReason: p.voidReason || '',
          voidedAt: p.voidedAt || null,
        });
      }
      for (const e of order.expenses || []) {
        rows.push({
          uid: `EXP-${order.id}-${e.id}`,
          kind: 'EXPENSE',
          recordId: e.id,
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName: order.customerSnapshot?.name || 'Customer',
          amount: Number(e.amount || 0),
          date: e.expenseDate,
          calDate: toIstCalendarDateString(e.expenseDate),
          recordedAt: e.recordedAt,
          paymentMethod: null,
          paymentType: null,
          category: e.category,
          description: e.description || 'Order Expense',
          subLabel: EXPENSE_CATEGORY_LABELS[e.category] || e.category,
          filterCode: `CATEGORY:${e.category}`,
          reference: '',
          notes: e.notes || '',
          status: e.status || 'ACTIVE',
          voidReason: e.voidReason || '',
          voidedAt: e.voidedAt || null,
        });
      }
    }
    return rows;
  }, [orders]);

  const filteredTransactions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = allTransactions.filter((tx) => {
      if (!isDateStringInResolvedPeriod(tx.calDate, resolvedPeriod)) return false;
      if (historyType !== 'ALL' && tx.kind !== historyType) return false;
      if (historyStatus !== 'ALL' && tx.status !== historyStatus) return false;
      if (historyCategoryOrMethod && tx.filterCode !== historyCategoryOrMethod) {
        return false;
      }
      if (q) {
        const haystack = [
          tx.orderNumber,
          tx.customerName,
          tx.description,
          tx.subLabel,
          tx.reference,
          tx.notes,
          tx.voidReason,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (historySort === 'date_asc') {
        return new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime();
      }
      if (historySort === 'amount_desc') {
        if (b.amount !== a.amount) return b.amount - a.amount;
        return new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime();
      }
      const diff = new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime();
      if (diff !== 0) return diff;
      return new Date(b.recordedAt || 0).getTime() - new Date(a.recordedAt || 0).getTime();
    });

    return list;
  }, [
    allTransactions,
    resolvedPeriod,
    historyType,
    historyStatus,
    historyCategoryOrMethod,
    historySearch,
    historySort,
  ]);

  const historyTotalPages = Math.max(
    1,
    Math.ceil(filteredTransactions.length / HISTORY_PAGE_SIZE)
  );
  const safeHistoryPage = Math.min(historyPage, historyTotalPages);
  const pagedTransactions = useMemo(() => {
    const start = (safeHistoryPage - 1) * HISTORY_PAGE_SIZE;
    return filteredTransactions.slice(start, start + HISTORY_PAGE_SIZE);
  }, [filteredTransactions, safeHistoryPage]);

  const historyCategoryMethodOptions = useMemo(() => {
    if (historyType === 'PAYMENT') {
      return [
        { value: '', label: 'All Payment Methods' },
        ...PAYMENT_METHOD_OPTIONS.map((m) => ({
          value: `METHOD:${m.value}`,
          label: m.label,
        })),
      ];
    }
    if (historyType === 'EXPENSE') {
      return [
        { value: '', label: 'All Expense Categories' },
        ...EXPENSE_CATEGORY_OPTIONS.map((c) => ({
          value: `CATEGORY:${c.value}`,
          label: c.label,
        })),
      ];
    }
    return [
      { value: '', label: 'All Methods & Categories' },
      ...PAYMENT_METHOD_OPTIONS.map((m) => ({
        value: `METHOD:${m.value}`,
        label: `Method: ${m.label}`,
      })),
      ...EXPENSE_CATEGORY_OPTIONS.map((c) => ({
        value: `CATEGORY:${c.value}`,
        label: `Category: ${c.label}`,
      })),
    ];
  }, [historyType]);

  const hasOrderFilters = Boolean(
    orderSearch.trim() ||
      paymentStatusFilter ||
      orderStatusFilter ||
      overdueOnly ||
      orderSort !== 'balance_desc'
  );

  const hasHistoryFilters = Boolean(
    historySearch.trim() ||
      historyType !== 'ALL' ||
      historyStatus !== 'ALL' ||
      historyCategoryOrMethod ||
      historySort !== 'date_desc'
  );

  const handleClearOrderFilters = () => {
    setOrderSearch('');
    setPaymentStatusFilter('');
    setOrderStatusFilter('');
    setOverdueOnly(false);
    setOrderSort('balance_desc');
    setOrderPage(1);
  };

  const handleClearHistoryFilters = () => {
    setHistorySearch('');
    setHistoryType('ALL');
    setHistoryStatus('ALL');
    setHistoryCategoryOrMethod('');
    setHistorySort('date_desc');
    setHistoryPage(1);
  };

  const isLoadingInitial =
    (isLoadingAnalytics && !financialAnalytics) || (isLoadingOrders && orders.length === 0);

  if (isLoadingInitial) {
    return <FinancesSkeleton />;
  }

  if ((isAnalyticsError && !financialAnalytics) || (isOrdersError && orders.length === 0)) {
    return (
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
        <ErrorState
          title="Unable to load Payments & Finances"
          message={
            analyticsError?.message ||
            ordersError?.message ||
            'Could not retrieve studio financial records.'
          }
          onRetry={() => {
            void refetchAnalytics();
            void refetchOrders();
          }}
        />
      </div>
    );
  }

  const fa = financialAnalytics || {};
  const isPeriodFiltered = resolvedPeriod.isFiltered;
  const displayedReceived = isPeriodFiltered
    ? fa.periodCashFlow?.paymentsReceived ?? 0
    : fa.totalPaymentsReceived ?? 0;
  const displayedExpenses = isPeriodFiltered
    ? fa.periodCashFlow?.expensesRecorded ?? 0
    : fa.totalRecordedExpenses ?? 0;
  const displayedNetCashFlow = isPeriodFiltered
    ? fa.periodCashFlow?.netCashFlow ?? 0
    : fa.netRecordedCashFlow ?? 0;

  const tabs = [
    {
      key: 'orders',
      label: `Order Payments & Pricing (${orders.length})`,
    },
    {
      key: 'analytics',
      label: 'Financial Analytics',
    },
    {
      key: 'history',
      label: `Transaction History (${filteredTransactions.length})`,
    },
  ];

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">
      {/* Period Selector & Scope Distinction Bar */}
      <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card space-y-3 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold text-brand-ink">
                Financial Overview
              </h2>
              {isFetchingAnalytics && (
                <span className="text-xs text-brand-secondary">Updating…</span>
              )}
            </div>
            <p className="text-xs text-brand-secondary mt-0.5">
              Period filter applies to recorded cash inflows, expenses, charts, and transaction ledger.
              Outstanding &amp; overdue balances always reflect current live receivables.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="w-full sm:w-44 min-w-0">
              <Select
                id="finances-period"
                name="financesPeriod"
                aria-label="Select financial period"
                placeholder=""
                value={periodKey}
                onChange={(e) => {
                  setPeriodKey(e.target.value);
                  setHistoryPage(1);
                }}
                options={FINANCE_PERIOD_OPTIONS}
              />
            </div>
            {periodKey === 'CUSTOM' && (
              <>
                <div className="w-full sm:w-36 min-w-0">
                  <Input
                    id="finances-start-date"
                    aria-label="Custom range start date"
                    type="date"
                    value={customStart}
                    onChange={(e) => {
                      setCustomStart(e.target.value);
                      setHistoryPage(1);
                    }}
                  />
                </div>
                <div className="w-full sm:w-36 min-w-0">
                  <Input
                    id="finances-end-date"
                    aria-label="Custom range end date"
                    type="date"
                    value={customEnd}
                    onChange={(e) => {
                      setCustomEnd(e.target.value);
                      setHistoryPage(1);
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {isCustomRangeInvalid && (
          <div
            role="alert"
            className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2 text-xs text-[#B02A1E]"
          >
            Start date cannot be later than end date.
          </div>
        )}
      </div>

      {/* Row 1: 6 Owner-Wide Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {/* 1. Total Priced Order Value */}
        <div className="rounded-2xl border border-brand-border bg-brand-card p-4 shadow-card min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Agreed Order Value (All Active Priced)
              </p>
              <p className="font-display text-2xl font-bold text-brand-ink mt-1 truncate">
                {formatINR(fa.totalPricedOrderValue ?? 0)}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#EBF6F3] text-brand-teal flex items-center justify-center shrink-0">
              <IndianRupee className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {fa.pricedOrderCount ?? 0} priced orders · Not received cash until paid
            {(fa.unpricedOrderCount ?? 0) + (fa.partiallyPricedOrderCount ?? 0) > 0
              ? ` · ${(fa.unpricedOrderCount ?? 0) + (fa.partiallyPricedOrderCount ?? 0)} unpriced`
              : ''}
          </p>
        </div>

        {/* 2. Payments Received */}
        <div className="rounded-2xl border border-brand-border bg-brand-card p-4 shadow-card min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Payments Received ({resolvedPeriod.label})
              </p>
              <p className="font-display text-2xl font-bold text-brand-teal mt-1 truncate">
                {formatINR(displayedReceived)}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#E6F5EE] text-[#1F7A5A] flex items-center justify-center shrink-0">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {isPeriodFiltered
              ? `All-time received: ${formatINR(fa.totalPaymentsReceived ?? 0)}`
              : 'Actual recorded customer payments (excl. voided)'}
          </p>
        </div>

        {/* 3. Outstanding Balances */}
        <button
          type="button"
          onClick={() => {
            setActiveTab('orders');
            setOverdueOnly(false);
            setPaymentStatusFilter((prev) => (prev === 'UNPAID' ? '' : 'UNPAID'));
            setOrderPage(1);
          }}
          className="text-left rounded-2xl border border-brand-border bg-brand-card p-4 shadow-card hover:border-brand-teal/50 transition-all cursor-pointer min-w-0"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Current Outstanding Balances
              </p>
              <p className="font-display text-2xl font-bold text-[#B8442F] mt-1 truncate">
                {formatINR(fa.totalPendingPayments ?? 0)}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FCEBE5] text-[#B8442F] flex items-center justify-center shrink-0">
              <CreditCard className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            Live receivable balance across non-cancelled orders
          </p>
        </button>

        {/* 4. Overdue Payments */}
        <button
          type="button"
          onClick={() => {
            setActiveTab('orders');
            setPaymentStatusFilter('');
            setOverdueOnly((prev) => !prev);
            setOrderPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 shadow-card transition-all cursor-pointer min-w-0 bg-brand-card',
            overdueOnly
              ? 'border-[#B02A1E] ring-2 ring-[#B02A1E]/20 bg-[#FFF9F8]'
              : 'border-brand-border hover:border-[#E2958D]'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Overdue Payments (Current)
              </p>
              <p
                className={cn(
                  'font-display text-2xl font-bold mt-1 truncate',
                  overdueStats.count > 0 ? 'text-[#B02A1E]' : 'text-brand-ink'
                )}
              >
                {formatINR(overdueStats.totalAmount)}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FDEDEC] text-[#B02A1E] flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {overdueOnly
              ? 'Overdue filter active · click to reset'
              : `${overdueStats.count} ${overdueStats.count === 1 ? 'order' : 'orders'} past payment due date`}
          </p>
        </button>

        {/* 5. Total Expenses */}
        <div className="rounded-2xl border border-brand-border bg-brand-card p-4 shadow-card min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Order Expenses ({resolvedPeriod.label})
              </p>
              <p className="font-display text-2xl font-bold text-brand-ink mt-1 truncate">
                {formatINR(displayedExpenses)}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FCEBE5] text-[#B8442F] flex items-center justify-center shrink-0">
              <Receipt className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {isPeriodFiltered
              ? `All-time expenses: ${formatINR(fa.totalRecordedExpenses ?? 0)}`
              : 'Recorded order-linked expenses (excl. voided)'}
          </p>
        </div>

        {/* 6. Estimated Order Profit vs Net Recorded Cash Flow */}
        <div className="rounded-2xl border border-brand-border bg-brand-card p-4 shadow-card min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Estimated Order Profit (Priced Orders)
              </p>
              <p
                className={cn(
                  'font-display text-2xl font-bold mt-1 truncate',
                  (fa.estimatedOrderProfit ?? 0) < 0 ? 'text-[#B02A1E]' : 'text-brand-teal'
                )}
              >
                {fa.estimatedOrderProfit !== null && fa.estimatedOrderProfit !== undefined
                  ? formatINR(fa.estimatedOrderProfit)
                  : '—'}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#EBF6F3] text-brand-teal flex items-center justify-center shrink-0">
              <TrendingUp className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            Net Cash Flow ({resolvedPeriod.label}):{' '}
            <strong className="text-brand-ink">{formatINR(displayedNetCashFlow)}</strong>
            {fa.estimatedProfitMargin !== null && fa.estimatedProfitMargin !== undefined
              ? ` · Margin ${fa.estimatedProfitMargin}%`
              : ''}
          </p>
        </div>
      </div>

      {/* Main Workspace Tabs */}
      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {/* TAB 1: Order Payments & Pricing */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card space-y-3 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 min-w-0">
              <div className="lg:col-span-4 min-w-0">
                <SearchInput
                  id="finances-order-search"
                  name="financesOrderSearch"
                  placeholder="Search order #, customer, product..."
                  value={orderSearch}
                  onChange={(e) => {
                    setOrderSearch(e.target.value);
                    setOrderPage(1);
                  }}
                  onClear={() => {
                    setOrderSearch('');
                    setOrderPage(1);
                  }}
                />
              </div>
              <div className="lg:col-span-3 min-w-0">
                <Select
                  id="finances-payment-status"
                  name="financesPaymentStatus"
                  aria-label="Filter by payment status"
                  placeholder=""
                  value={paymentStatusFilter}
                  onChange={(e) => {
                    setPaymentStatusFilter(e.target.value);
                    setOrderPage(1);
                  }}
                  options={PAYMENT_STATUS_FILTER_OPTIONS}
                />
              </div>
              <div className="lg:col-span-2 min-w-0">
                <Select
                  id="finances-order-status"
                  name="financesOrderStatus"
                  aria-label="Filter by order status"
                  placeholder=""
                  value={orderStatusFilter}
                  onChange={(e) => {
                    setOrderStatusFilter(e.target.value);
                    setOrderPage(1);
                  }}
                  options={ORDER_STATUS_FILTER_OPTIONS}
                />
              </div>
              <div className="lg:col-span-3 min-w-0">
                <Select
                  id="finances-order-sort"
                  name="financesOrderSort"
                  aria-label="Sort financial orders"
                  placeholder=""
                  value={orderSort}
                  onChange={(e) => setOrderSort(e.target.value)}
                  options={ORDER_SORT_OPTIONS}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-secondary pt-1">
              <span>
                Showing {filteredOrders.length}{' '}
                {filteredOrders.length === 1 ? 'order' : 'orders'}
                {overdueOnly ? ' with overdue payments' : ''}
              </span>
              {hasOrderFilters && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  leftIcon={<X className="h-3.5 w-3.5" />}
                  onClick={handleClearOrderFilters}
                  className="h-7 px-2.5 text-xs"
                >
                  Clear Filters
                </Button>
              )}
            </div>
          </div>

          {pagedOrders.length === 0 ? (
            <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
              <EmptyState
                icon={<Wallet className="h-6 w-6" />}
                title={
                  hasOrderFilters
                    ? 'No orders match these financial filters'
                    : 'No custom orders recorded yet'
                }
                description={
                  hasOrderFilters
                    ? 'Clear filters to view all studio order balances.'
                    : 'Create an order to begin tracking pricing, payments, and expenses.'
                }
                action={
                  hasOrderFilters ? (
                    <Button variant="secondary" onClick={handleClearOrderFilters}>
                      Clear Filters
                    </Button>
                  ) : (
                    <Link to={ROUTES.ORDER_NEW}>
                      <Button variant="primary">Create Order</Button>
                    </Link>
                  )
                }
              />
            </div>
          ) : (
            <div className="space-y-3.5">
              {pagedOrders.map((order) => {
                const pay = order.financeSummary?.paymentSummary || {};
                const exp = order.financeSummary?.expenseSummary || {};
                const prof = order.financeSummary?.profitability || {};
                const payDeadline = order.financeSummary?.paymentDeadlineSummary || {};
                const isCancelled = order.status === 'CANCELLED';
                const canRecordPay =
                  !isCancelled &&
                  pay.pricingStatus === 'PRICED' &&
                  (pay.pendingBalance ?? 0) > 0;

                return (
                  <div
                    key={order.id}
                    className={cn(
                      'bg-brand-card rounded-2xl border p-4 sm:p-5 shadow-card space-y-3.5 min-w-0',
                      payDeadline.isPaymentOverdue && !isCancelled
                        ? 'border-[#F4C2BD] bg-[#FFFCFC]'
                        : 'border-brand-border'
                    )}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 pb-3 border-b border-brand-border/80">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            to={ROUTES.ORDER_DETAIL.replace(':id', order.id)}
                            className="font-display text-base sm:text-lg font-bold text-brand-ink hover:text-brand-teal"
                          >
                            {order.orderNumber}
                          </Link>
                          <StatusBadge status={order.status} size="sm" />
                          <StatusBadge status={pay.paymentStatus || 'UNPRICED'} size="sm" />
                          {payDeadline.isPaymentOverdue && !isCancelled && (
                            <StatusBadge status="OVERDUE" label="Payment Overdue" size="sm" />
                          )}
                        </div>
                        <p className="text-xs text-brand-secondary">
                          <strong className="text-brand-ink">
                            {order.customerSnapshot?.name || 'Customer'}
                          </strong>{' '}
                          · {order.templateSnapshot?.templateName || 'Custom Order'} (
                          {order.items?.length || 0}{' '}
                          {(order.items?.length || 0) === 1 ? 'item' : 'items'})
                          {order.pricing?.paymentDueDate && (
                            <span className="inline-flex items-center gap-1 ml-2">
                              <Calendar className="h-3 w-3 text-brand-teal" aria-hidden="true" />
                              Pay Due: {formatDate(order.pricing.paymentDueDate)}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canRecordPay && (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            leftIcon={<Plus className="h-3.5 w-3.5" />}
                            onClick={() => setPaymentModalOrder(order)}
                          >
                            Record Payment
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          leftIcon={<Receipt className="h-3.5 w-3.5" />}
                          onClick={() => setExpenseModalOrder(order)}
                        >
                          Add Expense
                        </Button>
                        {!isCancelled && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                            onClick={() => setPricingModalOrder(order)}
                          >
                            Edit Pricing
                          </Button>
                        )}
                        <Link to={ROUTES.ORDER_DETAIL.replace(':id', order.id)}>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            rightIcon={<ExternalLink className="h-3.5 w-3.5" />}
                          >
                            View Order
                          </Button>
                        </Link>
                      </div>
                    </div>

                    {/* Financial Numbers Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                      <div className="rounded-xl bg-brand-bg/60 border border-brand-border/70 p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                          Order Total
                        </p>
                        <p className="font-semibold text-brand-ink mt-0.5">
                          {pay.finalOrderAmount !== null && pay.finalOrderAmount !== undefined
                            ? formatINR(pay.finalOrderAmount)
                            : 'Unpriced'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-brand-bg/60 border border-brand-border/70 p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                          Received
                        </p>
                        <p className="font-semibold text-brand-teal mt-0.5">
                          {formatINR(pay.totalReceived ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-brand-bg/60 border border-brand-border/70 p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                          Outstanding
                        </p>
                        <p
                          className={cn(
                            'font-bold mt-0.5',
                            (pay.pendingBalance ?? 0) > 0 ? 'text-[#B8442F]' : 'text-brand-ink'
                          )}
                        >
                          {pay.pendingBalance !== null && pay.pendingBalance !== undefined
                            ? formatINR(pay.pendingBalance)
                            : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-brand-bg/60 border border-brand-border/70 p-2.5">
                        <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                          Expenses
                        </p>
                        <p className="font-semibold text-brand-ink mt-0.5">
                          {formatINR(exp.totalExpenses ?? 0)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-brand-bg/60 border border-brand-border/70 p-2.5 col-span-2 sm:col-span-1">
                        <p className="text-[10px] uppercase tracking-wider text-brand-secondary">
                          Est. Profit
                        </p>
                        <p
                          className={cn(
                            'font-semibold mt-0.5',
                            (prof.estimatedOrderProfit ?? 0) < 0
                              ? 'text-[#B02A1E]'
                              : 'text-brand-teal'
                          )}
                        >
                          {prof.estimatedOrderProfit !== null &&
                          prof.estimatedOrderProfit !== undefined
                            ? formatINR(prof.estimatedOrderProfit)
                            : '—'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="bg-brand-card rounded-2xl border border-brand-border px-4 py-3 shadow-card">
                <Pagination
                  page={safeOrderPage}
                  totalPages={orderTotalPages}
                  totalItems={filteredOrders.length}
                  onPageChange={(next) => setOrderPage(next)}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Financial Analytics */}
      {activeTab === 'analytics' && (
        <div className="space-y-4">
          <FinanceChartsSection
            orders={orders}
            resolvedPeriod={resolvedPeriod}
            financialAnalytics={fa}
          />
          <div className="rounded-2xl border border-brand-border bg-brand-card p-4 text-xs text-brand-secondary flex flex-wrap items-center justify-between gap-2 shadow-card">
            <span>
              Audit Integrity: {fa.excludedRecords?.voidedPaymentCount ?? 0} voided payments and{' '}
              {fa.excludedRecords?.voidedExpenseCount ?? 0} voided expenses are preserved in history and excluded from totals.
            </span>
            {(fa.retainedCustomerFunds ?? 0) > 0 && (
              <span className="font-medium text-brand-ink">
                Retained funds on cancelled orders: {formatINR(fa.retainedCustomerFunds)}
              </span>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Transaction History Ledger */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card space-y-3 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 min-w-0">
              <div className="lg:col-span-3 min-w-0">
                <SearchInput
                  id="finances-history-search"
                  name="financesHistorySearch"
                  placeholder="Search order #, ref, description..."
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  onClear={() => {
                    setHistorySearch('');
                    setHistoryPage(1);
                  }}
                />
              </div>
              <div className="lg:col-span-2 min-w-0">
                <Select
                  id="finances-history-type"
                  name="financesHistoryType"
                  aria-label="Filter by transaction type"
                  placeholder=""
                  value={historyType}
                  onChange={(e) => {
                    setHistoryType(e.target.value);
                    setHistoryCategoryOrMethod('');
                    setHistoryPage(1);
                  }}
                  options={HISTORY_TYPE_OPTIONS}
                />
              </div>
              <div className="lg:col-span-3 min-w-0">
                <Select
                  id="finances-history-category"
                  name="financesHistoryCategory"
                  aria-label="Filter by method or expense category"
                  placeholder=""
                  value={historyCategoryOrMethod}
                  onChange={(e) => {
                    setHistoryCategoryOrMethod(e.target.value);
                    setHistoryPage(1);
                  }}
                  options={historyCategoryMethodOptions}
                />
              </div>
              <div className="lg:col-span-2 min-w-0">
                <Select
                  id="finances-history-status"
                  name="financesHistoryStatus"
                  aria-label="Filter by active or voided status"
                  placeholder=""
                  value={historyStatus}
                  onChange={(e) => {
                    setHistoryStatus(e.target.value);
                    setHistoryPage(1);
                  }}
                  options={HISTORY_STATUS_OPTIONS}
                />
              </div>
              <div className="lg:col-span-2 min-w-0">
                <Select
                  id="finances-history-sort"
                  name="financesHistorySort"
                  aria-label="Sort transactions"
                  placeholder=""
                  value={historySort}
                  onChange={(e) => setHistorySort(e.target.value)}
                  options={HISTORY_SORT_OPTIONS}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-secondary pt-1">
              <span>
                Showing {filteredTransactions.length}{' '}
                {filteredTransactions.length === 1 ? 'transaction' : 'transactions'} (
                {resolvedPeriod.label})
              </span>
              {hasHistoryFilters && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  leftIcon={<X className="h-3.5 w-3.5" />}
                  onClick={handleClearHistoryFilters}
                  className="h-7 px-2.5 text-xs"
                >
                  Clear Filters
                </Button>
              )}
            </div>
          </div>

          {pagedTransactions.length === 0 ? (
            <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
              <EmptyState
                icon={<Receipt className="h-6 w-6" />}
                title="No financial transactions match"
                description="Record payments or expenses from Order Payments, or adjust your period and filters."
                action={
                  hasHistoryFilters ? (
                    <Button variant="secondary" onClick={handleClearHistoryFilters}>
                      Clear Filters
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="space-y-3">
              {pagedTransactions.map((tx) => {
                const isPayment = tx.kind === 'PAYMENT';
                const isVoided = tx.status === 'VOIDED';
                return (
                  <div
                    key={tx.uid}
                    className={cn(
                      'bg-brand-card rounded-2xl border p-4 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0',
                      isVoided
                        ? 'border-brand-border/80 bg-brand-bg/50 opacity-85'
                        : 'border-brand-border'
                    )}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={cn(
                          'h-9 w-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                          isVoided
                            ? 'bg-[#EEF2F1] text-brand-secondary'
                            : isPayment
                              ? 'bg-[#E6F5EE] text-[#1F7A5A]'
                              : 'bg-[#FCEBE5] text-[#B8442F]'
                        )}
                      >
                        {isPayment ? (
                          <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-brand-ink text-sm">
                            {tx.description}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-brand-subtle border border-brand-border text-brand-ink">
                            {tx.subLabel}
                          </span>
                          <StatusBadge
                            status={isVoided ? 'CANCELLED' : 'COMPLETED'}
                            label={isVoided ? 'Voided' : 'Active'}
                            size="sm"
                          />
                        </div>
                        <p className="text-brand-secondary">
                          Order{' '}
                          <Link
                            to={ROUTES.ORDER_DETAIL.replace(':id', tx.orderId)}
                            className="font-semibold text-brand-teal hover:underline"
                          >
                            {tx.orderNumber}
                          </Link>{' '}
                          · {tx.customerName} · {tx.date ? formatDate(tx.date) : '—'}
                          {tx.reference ? ` · Ref: ${tx.reference}` : ''}
                        </p>
                        {tx.notes && (
                          <p className="text-brand-secondary break-words">Notes: {tx.notes}</p>
                        )}
                        {isVoided && tx.voidReason && (
                          <p className="text-[#B02A1E] break-words">
                            Voided Reason: {tx.voidReason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span
                        className={cn(
                          'font-display text-base font-bold',
                          isVoided
                            ? 'line-through text-brand-secondary'
                            : isPayment
                              ? 'text-[#1F7A5A]'
                              : 'text-[#B8442F]'
                        )}
                      >
                        {isPayment ? '+' : '−'} {formatINR(tx.amount)}
                      </span>
                      {!isVoided && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          leftIcon={<Ban className="h-3.5 w-3.5" />}
                          onClick={() => setVoidTarget(tx)}
                        >
                          Void
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}

              <div className="bg-brand-card rounded-2xl border border-brand-border px-4 py-3 shadow-card">
                <Pagination
                  page={safeHistoryPage}
                  totalPages={historyTotalPages}
                  totalItems={filteredTransactions.length}
                  onPageChange={(next) => setHistoryPage(next)}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Shared Financial Modals */}
      <RecordPaymentModal
        isOpen={Boolean(paymentModalOrder)}
        onClose={() => setPaymentModalOrder(null)}
        order={paymentModalOrder}
      />

      <RecordExpenseModal
        isOpen={Boolean(expenseModalOrder)}
        onClose={() => setExpenseModalOrder(null)}
        order={expenseModalOrder}
      />

      <EditPricingModal
        isOpen={Boolean(pricingModalOrder)}
        onClose={() => setPricingModalOrder(null)}
        order={pricingModalOrder}
        onRequiresApproval={(updatedOrder, msg) =>
          setApprovalTarget({ order: updatedOrder, message: msg })
        }
      />

      <VoidTransactionModal
        isOpen={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        target={voidTarget}
      />

      <OrderApprovalModal
        isOpen={Boolean(approvalTarget.order)}
        onClose={() => setApprovalTarget({ order: null, message: '' })}
        order={approvalTarget.order}
        contextMessage={approvalTarget.message}
      />
    </div>
  );
}
