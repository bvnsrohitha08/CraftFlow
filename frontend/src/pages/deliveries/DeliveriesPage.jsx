import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  History,
  Mail,
  MapPin,
  Package,
  Phone,
  RotateCcw,
  ShieldAlert,
  Truck,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  FULFILMENT_METHOD_LABELS,
  getSafeTrackingUrl,
  isOrderCurrentRevisionApproved,
  toOrderDateInputValue,
} from '../../services/orderService';
import {
  useOrdersList,
  useUpdateOrderStatusMutation,
} from '../../hooks/useOrders';
import { formatDate } from '../../utils/formatters';
import { DeliveryWorkspaceModal } from '../../components/deliveries/DeliveryWorkspaceModal';
import { OrderApprovalModal } from '../../components/orders/OrderApprovalModal';
import { OrderFulfilmentActionModal } from '../../components/orders/OrderFulfilmentActionModal';
import {
  Button,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { cn } from '../../utils/cn';

const PAGE_SIZE = 8;

const ACTIVE_FULFILMENT_STATUSES = new Set([
  'READY_FOR_DELIVERY',
  'DISPATCHED',
  'AWAITING_PICKUP',
  'DELIVERED',
  'PICKED_UP',
]);

const PRE_READY_STATUSES = new Set([
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
]);

const HISTORICAL_FULFILMENT_STATUSES = new Set([
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
]);

const CLOSED_STATUSES = new Set(['COMPLETED', 'CANCELLED']);

const QUEUE_SCOPE_OPTIONS = [
  { value: 'ACTIVE_QUEUE', label: 'Active Fulfilment Queue' },
  { value: 'READY_FOR_DELIVERY', label: 'Ready for Delivery / Pickup' },
  { value: 'DISPATCHED', label: 'Dispatched' },
  { value: 'AWAITING_PICKUP', label: 'Awaiting Customer Pickup' },
  { value: 'HANDED_OVER', label: 'Delivered / Picked Up (Complete Pending)' },
  { value: 'PRE_READY', label: 'Pre-Ready (In Production / Approval)' },
  { value: 'HISTORY_ALL', label: 'Delivery History (Fulfilled / Closed)' },
  { value: 'COMPLETED', label: 'Completed Orders' },
  { value: 'CANCELLED', label: 'Cancelled Orders' },
  { value: 'ALL', label: 'All Orders (Include History)' },
];

const METHOD_FILTER_OPTIONS = [
  { value: '', label: 'All Methods' },
  { value: 'COURIER', label: 'Courier Shipping' },
  { value: 'LOCAL_DELIVERY', label: 'Local Delivery' },
  { value: 'CUSTOMER_PICKUP', label: 'Customer Pickup' },
  { value: 'UNSET', label: 'Method Not Set (Legacy)' },
];

const DEADLINE_FILTER_OPTIONS = [
  { value: '', label: 'All Deadlines' },
  { value: 'URGENT', label: 'Urgent (Overdue + Due Today)' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'DUE_TODAY', label: 'Due Today' },
  { value: 'DUE_SOON', label: 'Due Soon' },
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'NO_DEADLINE', label: 'No Deadline' },
  { value: 'CLOSED', label: 'Closed' },
];

const SORT_OPTIONS = [
  { value: 'urgency', label: 'Priority: Urgency & Stage' },
  { value: 'due_asc', label: 'Due Date (Soonest)' },
  { value: 'status', label: 'Order Stage' },
  { value: 'newest', label: 'Newest First' },
];

const URGENCY_RANK = {
  OVERDUE: 0,
  DUE_TODAY: 1,
  DUE_SOON: 2,
  UPCOMING: 3,
  NO_DEADLINE: 4,
  CLOSED: 5,
};

const STAGE_RANK = {
  READY_FOR_DELIVERY: 0,
  AWAITING_PICKUP: 1,
  DISPATCHED: 2,
  DELIVERED: 3,
  PICKED_UP: 4,
  IN_PROGRESS: 5,
  CONFIRMED: 6,
  NEW: 7,
  COMPLETED: 8,
  CANCELLED: 9,
};

const formatAddressSummary = (addr) => {
  if (!addr || !addr.addressLine1) return null;
  return [
    addr.addressLine1,
    addr.city,
    addr.state,
    addr.postalCode,
  ]
    .filter(Boolean)
    .join(', ');
};

const getTodayIstCalString = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
};

const isOrderPickupOverdue = (order, todayIstCal) => {
  if (
    order?.fulfilment?.method !== 'CUSTOMER_PICKUP' ||
    !order?.fulfilment?.scheduledPickupDate ||
    order?.fulfilment?.pickedUpAt ||
    CLOSED_STATUSES.has(order?.status) ||
    order?.status === 'DELIVERED' ||
    order?.status === 'PICKED_UP'
  ) {
    return false;
  }
  const pickCal = toOrderDateInputValue(order.fulfilment.scheduledPickupDate);
  return Boolean(pickCal && pickCal < todayIstCal);
};

const isOrderFulfilmentOverdue = (order, todayIstCal) => {
  if (
    CLOSED_STATUSES.has(order?.status) ||
    order?.status === 'DELIVERED' ||
    order?.status === 'PICKED_UP'
  ) {
    return false;
  }
  return (
    order?.deadlineSummary?.deadlineStatus === 'OVERDUE' ||
    isOrderPickupOverdue(order, todayIstCal)
  );
};

function DeliveriesSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading deliveries workspace">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-28 rounded-2xl" />
      </div>
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-44 rounded-2xl" />
      <Skeleton className="h-44 rounded-2xl" />
    </div>
  );
}

export function DeliveriesPage() {
  const { orders, isLoading, isFetching, isError, error, refetch } = useOrdersList();
  const updateStatusMutation = useUpdateOrderStatusMutation();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusScope, setStatusScope] = useState('ACTIVE_QUEUE');
  const [methodFilter, setMethodFilter] = useState('');
  const [deadlineFilter, setDeadlineFilter] = useState('');
  const [sortBy, setSortBy] = useState('urgency');
  const [page, setPage] = useState(1);

  const [workspaceOrderId, setWorkspaceOrderId] = useState(null);
  const [actionTarget, setActionTarget] = useState({ mode: null, order: null });
  const [approvalTarget, setApprovalTarget] = useState({
    order: null,
    message: '',
  });
  const [completeConfirmOrder, setCompleteConfirmOrder] = useState(null);

  const todayIstCal = useMemo(() => getTodayIstCalString(), []);

  // Accurate owner-wide statistics computed across ALL authenticated owner orders
  const overviewStats = useMemo(() => {
    let readyCount = 0;
    let dispatchedCount = 0;
    let awaitingPickupCount = 0;
    let handedOverPendingCompleteCount = 0;
    let fulfilledHistoryCount = 0;
    let overdueCommitmentsCount = 0;
    let overdueHandoverStageCount = 0;

    for (const order of orders) {
      const status = order.status || 'NEW';
      if (status === 'READY_FOR_DELIVERY') readyCount += 1;
      else if (status === 'DISPATCHED') dispatchedCount += 1;
      else if (status === 'AWAITING_PICKUP') awaitingPickupCount += 1;
      else if (status === 'DELIVERED' || status === 'PICKED_UP') {
        handedOverPendingCompleteCount += 1;
        fulfilledHistoryCount += 1;
      } else if (status === 'COMPLETED') {
        fulfilledHistoryCount += 1;
      }

      if (isOrderFulfilmentOverdue(order, todayIstCal)) {
        overdueCommitmentsCount += 1;
        if (
          status === 'READY_FOR_DELIVERY' ||
          status === 'DISPATCHED' ||
          status === 'AWAITING_PICKUP'
        ) {
          overdueHandoverStageCount += 1;
        }
      }
    }

    return {
      readyCount,
      dispatchedCount,
      awaitingPickupCount,
      handedOverPendingCompleteCount,
      fulfilledHistoryCount,
      overdueCommitmentsCount,
      overdueHandoverStageCount,
    };
  }, [orders, todayIstCal]);

  const normalizedSearch = searchTerm.trim().toLowerCase();

  // Filtered & Sorted Orders Queue
  const filteredOrders = useMemo(() => {
    const list = orders.filter((order) => {
      const status = order.status || 'NEW';

      // 1. Queue Scope
      if (statusScope === 'ACTIVE_QUEUE') {
        if (!ACTIVE_FULFILMENT_STATUSES.has(status)) return false;
      } else if (statusScope === 'HANDED_OVER') {
        if (status !== 'DELIVERED' && status !== 'PICKED_UP') return false;
      } else if (statusScope === 'PRE_READY') {
        if (!PRE_READY_STATUSES.has(status)) return false;
      } else if (statusScope === 'HISTORY_ALL') {
        if (!HISTORICAL_FULFILMENT_STATUSES.has(status)) return false;
      } else if (statusScope !== 'ALL') {
        if (status !== statusScope) return false;
      }

      // 2. Fulfilment Method Filter
      const method = order.fulfilment?.method || null;
      if (methodFilter === 'UNSET') {
        if (method) return false;
      } else if (methodFilter) {
        if (method !== methodFilter) return false;
      }

      // 3. Deadline Urgency Filter
      const dStatus = order.deadlineSummary?.deadlineStatus || 'NO_DEADLINE';
      const pickupOverdue = isOrderPickupOverdue(order, todayIstCal);
      if (deadlineFilter === 'URGENT') {
        if (dStatus !== 'OVERDUE' && dStatus !== 'DUE_TODAY' && !pickupOverdue) {
          return false;
        }
      } else if (deadlineFilter === 'OVERDUE') {
        if (!isOrderFulfilmentOverdue(order, todayIstCal)) return false;
      } else if (deadlineFilter) {
        if (dStatus !== deadlineFilter) return false;
      }

      // 4. Search (order reference, customer name/phone/email, product, courier, tracking #, pickup location)
      if (normalizedSearch) {
        const haystack = [
          order.orderNumber,
          order.customerSnapshot?.name,
          order.customerSnapshot?.phone,
          order.customerSnapshot?.email,
          order.templateSnapshot?.templateName,
          order.fulfilment?.courierName,
          order.fulfilment?.trackingNumber,
          order.fulfilment?.deliveryPersonName,
          order.fulfilment?.pickupLocation,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedSearch)) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'due_asc') {
        const da = a.expectedDeliveryDate
          ? new Date(a.expectedDeliveryDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        const db = b.expectedDeliveryDate
          ? new Date(b.expectedDeliveryDate).getTime()
          : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return String(a.orderNumber || '').localeCompare(String(b.orderNumber || ''));
      }

      if (sortBy === 'status') {
        const sa = STAGE_RANK[a.status] ?? 99;
        const sb = STAGE_RANK[b.status] ?? 99;
        if (sa !== sb) return sa - sb;
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }

      if (sortBy === 'newest') {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }

      // Default: 'urgency' — overdue pickups & overdue deliveries first, then due urgency, then ready handover priority
      const overA = isOrderFulfilmentOverdue(a, todayIstCal) ? 0 : 1;
      const overB = isOrderFulfilmentOverdue(b, todayIstCal) ? 0 : 1;
      if (overA !== overB) return overA - overB;

      const ua = URGENCY_RANK[a.deadlineSummary?.deadlineStatus] ?? 9;
      const ub = URGENCY_RANK[b.deadlineSummary?.deadlineStatus] ?? 9;
      if (ua !== ub) return ua - ub;

      const sa = STAGE_RANK[a.status] ?? 99;
      const sb = STAGE_RANK[b.status] ?? 99;
      if (sa !== sb) return sa - sb;

      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });

    return list;
  }, [
    orders,
    statusScope,
    methodFilter,
    deadlineFilter,
    normalizedSearch,
    sortBy,
    todayIstCal,
  ]);

  const totalItems = filteredOrders.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const pagedOrders = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredOrders.slice(start, start + PAGE_SIZE);
  }, [filteredOrders, safePage]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      statusScope !== 'ACTIVE_QUEUE' ||
      methodFilter ||
      deadlineFilter ||
      sortBy !== 'urgency'
  );

  const handleClearFilters = () => {
    setSearchTerm('');
    setStatusScope('ACTIVE_QUEUE');
    setMethodFilter('');
    setDeadlineFilter('');
    setSortBy('urgency');
    setPage(1);
  };

  const handleConfirmCompleteOrder = async () => {
    if (!completeConfirmOrder || updateStatusMutation.isPending) return;
    try {
      await updateStatusMutation.mutateAsync({
        orderId: completeConfirmOrder.id,
        status: 'COMPLETED',
      });
      toast.success(`Order ${completeConfirmOrder.orderNumber} completed!`);
      setCompleteConfirmOrder(null);
    } catch (err) {
      toast.error(err?.message || 'Unable to complete order.');
    }
  };

  if (isLoading && orders.length === 0) {
    return <DeliveriesSkeleton />;
  }

  if (isError && orders.length === 0) {
    return (
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
        <ErrorState
          title="Unable to load Deliveries & Fulfilment"
          message={error?.message || 'Could not retrieve fulfilment orders.'}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">
      {/* Row 1: 5 Owner-Wide Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        <button
          type="button"
          onClick={() => {
            setStatusScope((prev) =>
              prev === 'READY_FOR_DELIVERY' ? 'ACTIVE_QUEUE' : 'READY_FOR_DELIVERY'
            );
            setDeadlineFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50 min-w-0',
            statusScope === 'READY_FOR_DELIVERY'
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Ready for Delivery / Pickup
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {overviewStats.readyCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#EBF6F3] text-brand-teal flex items-center justify-center shrink-0">
              <Package className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {statusScope === 'READY_FOR_DELIVERY'
              ? 'Filter active · click to reset'
              : 'Crafted & ready for handover'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusScope((prev) =>
              prev === 'DISPATCHED' ? 'ACTIVE_QUEUE' : 'DISPATCHED'
            );
            setDeadlineFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50 min-w-0',
            statusScope === 'DISPATCHED'
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">Dispatched</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {overviewStats.dispatchedCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#E8F4F8] text-[#1F5D73] flex items-center justify-center shrink-0">
              <Truck className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {statusScope === 'DISPATCHED'
              ? 'Filter active · click to reset'
              : 'In transit via courier or local'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusScope((prev) =>
              prev === 'AWAITING_PICKUP' ? 'ACTIVE_QUEUE' : 'AWAITING_PICKUP'
            );
            setDeadlineFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50 min-w-0',
            statusScope === 'AWAITING_PICKUP'
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Awaiting Customer Pickup
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {overviewStats.awaitingPickupCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FCEBE5] text-[#B8442F] flex items-center justify-center shrink-0">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {statusScope === 'AWAITING_PICKUP'
              ? 'Filter active · click to reset'
              : 'Staged at pickup location'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusScope((prev) =>
              prev === 'HANDED_OVER' ? 'ACTIVE_QUEUE' : 'HANDED_OVER'
            );
            setDeadlineFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-brand-teal/50 min-w-0',
            statusScope === 'HANDED_OVER'
              ? 'border-brand-teal ring-2 ring-brand-teal/20 bg-[#FAFDFC]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Delivered / Picked Up
              </p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-brand-ink mt-1">
                {overviewStats.fulfilledHistoryCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#E6F5EE] text-[#1F7A5A] flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {statusScope === 'HANDED_OVER'
              ? 'Showing pending completion'
              : `${overviewStats.handedOverPendingCompleteCount} awaiting completion`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            if (deadlineFilter === 'OVERDUE') {
              setDeadlineFilter('');
              setStatusScope('ACTIVE_QUEUE');
            } else {
              setDeadlineFilter('OVERDUE');
              setStatusScope('ALL');
            }
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border p-4 transition-all cursor-pointer bg-brand-card shadow-card hover:border-[#E2958D] min-w-0 sm:col-span-2 lg:col-span-1',
            deadlineFilter === 'OVERDUE'
              ? 'border-[#B02A1E] ring-2 ring-[#B02A1E]/20 bg-[#FFF9F8]'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-brand-secondary">
                Overdue Fulfilment
              </p>
              <p
                className={cn(
                  'font-display text-2xl sm:text-3xl font-bold mt-1',
                  overviewStats.overdueCommitmentsCount > 0
                    ? 'text-[#B02A1E]'
                    : 'text-brand-ink'
                )}
              >
                {overviewStats.overdueCommitmentsCount}
              </p>
            </div>
            <span className="h-10 w-10 rounded-xl bg-[#FDEDEC] text-[#B02A1E] flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>
          <p className="text-xs text-brand-secondary mt-2">
            {deadlineFilter === 'OVERDUE'
              ? 'Filter active · click to reset'
              : `${overviewStats.overdueHandoverStageCount} in active handover stage`}
          </p>
        </button>
      </div>

      {/* Row 2: Search, Filter & Queue Action Bar */}
      <div className="bg-brand-card rounded-2xl border border-brand-border p-4 sm:p-5 shadow-card space-y-3.5 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-bold text-brand-ink">
              Fulfilment & Delivery Queue
            </h2>
            {isFetching && (
              <span className="text-xs text-brand-secondary">Refreshing…</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={statusScope === 'HISTORY_ALL' ? 'primary' : 'secondary'}
              leftIcon={<History className="h-3.5 w-3.5" />}
              onClick={() => {
                setStatusScope((prev) =>
                  prev === 'HISTORY_ALL' ? 'ACTIVE_QUEUE' : 'HISTORY_ALL'
                );
                setDeadlineFilter('');
                setPage(1);
              }}
            >
              Delivery History
            </Button>
            <Link to={ROUTES.ORDERS}>
              <Button type="button" size="sm" variant="outline">
                All Orders
              </Button>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-brand-border min-w-0">
          <div className="lg:col-span-3 min-w-0">
            <SearchInput
              id="deliveries-search"
              name="deliveriesSearch"
              placeholder="Search order #, customer, tracking #..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearchTerm('');
                setPage(1);
              }}
            />
          </div>

          <div className="lg:col-span-3 min-w-0">
            <Select
              id="deliveries-scope"
              name="deliveriesScope"
              aria-label="Filter by delivery queue stage"
              placeholder=""
              value={statusScope}
              onChange={(e) => {
                setStatusScope(e.target.value);
                setPage(1);
              }}
              options={QUEUE_SCOPE_OPTIONS}
            />
          </div>

          <div className="lg:col-span-2 min-w-0">
            <Select
              id="deliveries-method"
              name="deliveriesMethod"
              aria-label="Filter by fulfilment method"
              placeholder=""
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value);
                setPage(1);
              }}
              options={METHOD_FILTER_OPTIONS}
            />
          </div>

          <div className="lg:col-span-2 min-w-0">
            <Select
              id="deliveries-deadline"
              name="deliveriesDeadline"
              aria-label="Filter by deadline urgency"
              placeholder=""
              value={deadlineFilter}
              onChange={(e) => {
                setDeadlineFilter(e.target.value);
                setPage(1);
              }}
              options={DEADLINE_FILTER_OPTIONS}
            />
          </div>

          <div className="lg:col-span-2 min-w-0">
            <Select
              id="deliveries-sort"
              name="deliveriesSort"
              aria-label="Sort deliveries queue"
              placeholder=""
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              options={SORT_OPTIONS}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-secondary pt-1">
          <span>
            Showing {totalItems} {totalItems === 1 ? 'order' : 'orders'}
            {statusScope === 'ACTIVE_QUEUE' ? ' in active fulfilment queue' : ''}
          </span>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleClearFilters}
              leftIcon={<X className="h-3.5 w-3.5" />}
              className="h-7 px-2.5 text-xs"
            >
              Clear Filters
            </Button>
          )}
        </div>
      </div>

      {/* Row 3: Queue Cards */}
      {pagedOrders.length === 0 ? (
        <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
          <EmptyState
            icon={<Truck className="h-6 w-6" />}
            title={
              hasActiveFilters
                ? 'No orders match these fulfilment filters'
                : 'No orders ready or in active handover'
            }
            description={
              hasActiveFilters
                ? 'Try clearing filters, or switch queue scope to Pre-Ready or Delivery History.'
                : 'Completed production orders marked Ready for Delivery will appear here automatically for dispatch or pickup.'
            }
            action={
              <div className="flex flex-wrap items-center justify-center gap-2">
                {hasActiveFilters && (
                  <Button variant="secondary" onClick={handleClearFilters}>
                    Clear Filters
                  </Button>
                )}
                <Link to={ROUTES.PRODUCTION}>
                  <Button variant="outline">Open Production</Button>
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {pagedOrders.map((order) => {
            const f = order.fulfilment || {};
            const method = f.method || null;
            const methodLabel = method
              ? FULFILMENT_METHOD_LABELS[method] || method
              : 'Method Not Set';
            const isApproved = isOrderCurrentRevisionApproved(order);
            const currentCustRev =
              order.customerRevisionNumber ?? order.revisionNumber ?? 1;
            const isTerminal = CLOSED_STATUSES.has(order.status);
            const isPreReady = PRE_READY_STATUSES.has(order.status);
            const canComplete =
              order.status === 'DELIVERED' || order.status === 'PICKED_UP';
            const pickupOverdue = isOrderPickupOverdue(order, todayIstCal);
            const safeTrackingHref = getSafeTrackingUrl(f.trackingUrl);
            const addressText = formatAddressSummary(order.deliveryAddress);

            const orderedQty =
              order.productionSummary?.totalOrderedQuantity ??
              (order.items || []).reduce((s, it) => s + Number(it.quantity || 0), 0);
            const completedQty = order.productionSummary?.totalCompletedQuantity ?? 0;

            return (
              <div
                key={order.id}
                className={cn(
                  'bg-brand-card rounded-2xl border p-4 sm:p-5 shadow-card space-y-4 min-w-0',
                  isOrderFulfilmentOverdue(order, todayIstCal)
                    ? 'border-[#F4C2BD] bg-[#FFFCFC]'
                    : 'border-brand-border'
                )}
              >
                {/* Header Badges + Reference + Top Action Triggers */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 pb-3 border-b border-brand-border/80">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Link
                        to={ROUTES.ORDER_DETAIL.replace(':id', order.id)}
                        className="font-display text-base sm:text-lg font-bold text-brand-ink hover:text-brand-teal"
                      >
                        {order.orderNumber}
                      </Link>
                      <StatusBadge status={order.status} size="md" />
                      <StatusBadge status={order.approvalStatus} />
                      <span className="text-[11px] font-medium text-brand-secondary">
                        Rev v{currentCustRev}
                      </span>
                      <span
                        className={cn(
                          'inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border',
                          method === 'CUSTOMER_PICKUP'
                            ? 'bg-[#FCEBE5] text-[#B8442F] border-[#F5C4B6]'
                            : method
                              ? 'bg-[#E6F4F1] text-[#206963] border-[#B9DED6]'
                              : 'bg-[#EEF4F2] text-[#4B5E59] border-brand-border'
                        )}
                      >
                        {methodLabel}
                      </span>
                      {order.deadlineSummary?.deadlineStatus && (
                        <StatusBadge status={order.deadlineSummary.deadlineStatus} />
                      )}
                      {pickupOverdue && (
                        <StatusBadge status="OVERDUE" label="Pickup Overdue" />
                      )}
                      {order.fulfilmentSummary?.wasDeliveredOnTime === true && (
                        <StatusBadge status="COMPLETED" label="On Time" />
                      )}
                    </div>

                    <p className="text-xs text-brand-secondary">
                      <strong className="text-brand-ink">
                        {order.templateSnapshot?.templateName || 'Custom Order'}
                      </strong>{' '}
                      · {orderedQty} {orderedQty === 1 ? 'unit' : 'units'} ({order.items?.length || 0}{' '}
                      {(order.items?.length || 0) === 1 ? 'item' : 'items'}) · Crafted:{' '}
                      {completedQty}/{orderedQty}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setWorkspaceOrderId(order.id)}
                    >
                      Details & History
                    </Button>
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

                {/* Middle Info Grid: Customer Contact | Address / Pickup | Dates & Tracking */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  {/* Customer Contact */}
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-brand-secondary uppercase tracking-wider text-[10px]">
                      Customer
                    </p>
                    <p className="font-semibold text-brand-ink flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-brand-teal shrink-0" aria-hidden="true" />
                      <span className="truncate">{order.customerSnapshot?.name || 'Customer'}</span>
                    </p>
                    <p className="text-brand-secondary flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{order.customerSnapshot?.phone || '—'}</span>
                    </p>
                    {order.customerSnapshot?.email && (
                      <p className="text-brand-secondary flex items-center gap-1.5 min-w-0">
                        <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{order.customerSnapshot.email}</span>
                      </p>
                    )}
                  </div>

                  {/* Destination / Pickup Location */}
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-brand-secondary uppercase tracking-wider text-[10px]">
                      {method === 'CUSTOMER_PICKUP'
                        ? 'Pickup Destination'
                        : 'Delivery Destination'}
                    </p>
                    {method === 'CUSTOMER_PICKUP' ? (
                      <>
                        <p className="font-medium text-brand-ink flex items-start gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-brand-teal shrink-0 mt-0.5" aria-hidden="true" />
                          <span className="break-words">
                            {f.pickupLocation || 'Pickup location not set yet'}
                          </span>
                        </p>
                        {f.pickupInstructions && (
                          <p className="text-brand-secondary break-words">
                            {f.pickupInstructions}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-brand-ink flex items-start gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-brand-teal shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="break-words">
                          {addressText || 'No delivery address recorded'}
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Dates, Tracking & Timestamps */}
                  <div className="space-y-1 min-w-0">
                    <p className="font-semibold text-brand-secondary uppercase tracking-wider text-[10px]">
                      Schedule & Tracking
                    </p>
                    <p className="text-brand-ink flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-brand-teal shrink-0" aria-hidden="true" />
                      <span>
                        Due:{' '}
                        {order.expectedDeliveryDate
                          ? formatDate(order.expectedDeliveryDate)
                          : 'No deadline'}
                      </span>
                    </p>

                    {method === 'CUSTOMER_PICKUP' && f.scheduledPickupDate && (
                      <p className="text-brand-ink flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-[#B8442F] shrink-0" aria-hidden="true" />
                        <span>Pickup: {formatDate(f.scheduledPickupDate)}</span>
                      </p>
                    )}

                    {method === 'COURIER' && (f.courierName || f.trackingNumber) && (
                      <p className="text-brand-ink flex items-center gap-1.5 flex-wrap">
                        <Truck className="h-3.5 w-3.5 text-brand-teal shrink-0" aria-hidden="true" />
                        <span>
                          {[f.courierName, f.trackingNumber ? `#${f.trackingNumber}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                        {safeTrackingHref && (
                          <a
                            href={safeTrackingHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-brand-teal hover:underline"
                          >
                            <span>Track Shipment</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </p>
                    )}

                    {method === 'LOCAL_DELIVERY' &&
                      (f.deliveryPersonName || f.deliveryPersonPhone) && (
                        <p className="text-brand-ink">
                          Rider:{' '}
                          {[f.deliveryPersonName, f.deliveryPersonPhone]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}

                    {f.receivedBy && (
                      <p className="text-brand-secondary">
                        Received by: <strong className="text-brand-ink">{f.receivedBy}</strong>
                      </p>
                    )}

                    {(f.dispatchedAt || f.deliveredAt || f.pickedUpAt || f.completedAt) && (
                      <p className="text-[11px] text-brand-secondary">
                        {[
                          f.dispatchedAt ? `Dispatched ${formatDate(f.dispatchedAt)}` : '',
                          f.deliveredAt ? `Delivered ${formatDate(f.deliveredAt)}` : '',
                          f.pickedUpAt ? `Picked up ${formatDate(f.pickedUpAt)}` : '',
                          f.completedAt ? `Completed ${formatDate(f.completedAt)}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                {/* Approval / Safeguard Warning & Action Footer */}
                {(!isTerminal || f.fulfilmentNotes) && (
                  <div className="pt-3 border-t border-brand-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs min-w-0">
                      {!isApproved && !isTerminal ? (
                        <div className="inline-flex items-center gap-1.5 text-[#9A5409] font-medium whitespace-normal">
                          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            Revision v{currentCustRev} needs customer approval before dispatch or pickup.
                          </span>
                        </div>
                      ) : isPreReady ? (
                        <p className="text-brand-secondary">
                          Complete production items and mark <strong>Ready for Delivery</strong> before dispatch or completion.
                        </p>
                      ) : order.status === 'READY_FOR_DELIVERY' && !method ? (
                        <p className="text-brand-secondary">
                          Legacy order without fulfilment method set — choose Courier, Local Delivery, or Customer Pickup.
                        </p>
                      ) : f.fulfilmentNotes ? (
                        <p className="text-brand-secondary break-words">
                          Note: {f.fulfilmentNotes}
                        </p>
                      ) : (
                        <span className="text-brand-secondary">
                          All handover safeguards satisfied.
                        </span>
                      )}
                    </div>

                    {!isTerminal && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!isApproved && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
                            onClick={() =>
                              setApprovalTarget({
                                order,
                                message: `Record manual customer approval for Revision v${currentCustRev} before proceeding with handover.`,
                              })
                            }
                          >
                            Record Approval
                          </Button>
                        )}

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setActionTarget({ mode: 'FULFILMENT', order })
                          }
                        >
                          Edit Fulfilment
                        </Button>

                        {order.status === 'READY_FOR_DELIVERY' && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                              onClick={() =>
                                setActionTarget({ mode: 'REOPEN', order })
                              }
                            >
                              Reopen Production
                            </Button>

                            {(!method || method === 'CUSTOMER_PICKUP') && (
                              <Button
                                type="button"
                                size="sm"
                                variant={
                                  method === 'CUSTOMER_PICKUP' ? 'primary' : 'secondary'
                                }
                                leftIcon={<MapPin className="h-4 w-4" />}
                                onClick={() =>
                                  setActionTarget({ mode: 'AWAITING_PICKUP', order })
                                }
                              >
                                Mark Awaiting Pickup
                              </Button>
                            )}

                            {(!method ||
                              method === 'COURIER' ||
                              method === 'LOCAL_DELIVERY') && (
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                leftIcon={<Truck className="h-4 w-4" />}
                                onClick={() =>
                                  setActionTarget({ mode: 'DISPATCHED', order })
                                }
                              >
                                Dispatch Order
                              </Button>
                            )}
                          </>
                        )}

                        {order.status === 'DISPATCHED' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            leftIcon={<CheckCircle2 className="h-4 w-4" />}
                            onClick={() =>
                              setActionTarget({ mode: 'DELIVERED', order })
                            }
                          >
                            Mark Delivered
                          </Button>
                        )}

                        {order.status === 'AWAITING_PICKUP' && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                              onClick={() =>
                                setActionTarget({ mode: 'WITHDRAW_PICKUP', order })
                              }
                            >
                              Withdraw Pickup
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              leftIcon={<CheckCircle2 className="h-4 w-4" />}
                              onClick={() =>
                                setActionTarget({ mode: 'PICKED_UP', order })
                              }
                            >
                              Mark Picked Up
                            </Button>
                          </>
                        )}

                        {canComplete && (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            leftIcon={<CheckCircle2 className="h-4 w-4" />}
                            onClick={() => setCompleteConfirmOrder(order)}
                          >
                            Complete Order
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          <div className="bg-brand-card rounded-2xl border border-brand-border px-4 py-3 shadow-card">
            <Pagination
              page={safePage}
              totalPages={totalPages}
              totalItems={totalItems}
              onPageChange={(nextPage) => setPage(nextPage)}
            />
          </div>
        </div>
      )}

      {/* Detailed Delivery Workspace Modal */}
      <DeliveryWorkspaceModal
        orderId={workspaceOrderId}
        onClose={() => setWorkspaceOrderId(null)}
      />

      {/* Shared Handover / Fulfilment Action Modal */}
      <OrderFulfilmentActionModal
        mode={actionTarget.mode}
        order={actionTarget.order}
        onClose={() => setActionTarget({ mode: null, order: null })}
        onRequiresApproval={(updatedOrder, _, msg) =>
          setApprovalTarget({ order: updatedOrder, message: msg })
        }
      />

      {/* Shared Manual Customer Approval Modal */}
      <OrderApprovalModal
        isOpen={Boolean(approvalTarget.order)}
        onClose={() => setApprovalTarget({ order: null, message: '' })}
        order={approvalTarget.order}
        contextMessage={approvalTarget.message}
      />

      {/* Consequential Confirmation for Order Completion */}
      <ConfirmationDialog
        isOpen={Boolean(completeConfirmOrder)}
        onClose={() => setCompleteConfirmOrder(null)}
        onConfirm={() => void handleConfirmCompleteOrder()}
        title="Complete Custom Order?"
        message={
          completeConfirmOrder
            ? `Mark ${completeConfirmOrder.orderNumber} as Completed? Handover has been recorded and this closes out active delivery tracking.`
            : ''
        }
        confirmLabel="Complete Order"
        variant="primary"
        loading={updateStatusMutation.isPending}
      />
    </div>
  );
}
