import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Package,
  Play,
  RotateCcw,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  isOrderCurrentRevisionApproved,
} from '../../services/orderService';
import {
  useDashboardProductionSummary,
  useOrdersList,
  useUpdateOrderStatusMutation,
} from '../../hooks/useOrders';
import { formatDate } from '../../utils/formatters';
import { ProductionWorkspaceModal } from '../../components/production/ProductionWorkspaceModal';
import {
  Button,
  EmptyState,
  ErrorState,
  Pagination,
  ProgressBar,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';
import { cn } from '../../utils/cn';

const PAGE_SIZE = 8;

const ACTIVE_PRODUCTION_STATUSES = new Set([
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
  'READY_FOR_DELIVERY',
]);

const TERMINAL_OR_POST_HANDOVER_STATUSES = new Set([
  'DISPATCHED',
  'AWAITING_PICKUP',
  'DELIVERED',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
]);

const DEADLINE_URGENCY_RANK = {
  OVERDUE: 0,
  DUE_TODAY: 1,
  DUE_SOON: 2,
  UPCOMING: 3,
  NO_DEADLINE: 4,
  CLOSED: 5,
};

const QUEUE_SCOPE_OPTIONS = [
  { value: 'ACTIVE_QUEUE', label: 'Active Production Queue' },
  { value: 'NEW', label: 'New Orders' },
  { value: 'CONFIRMED', label: 'Confirmed / Not Started' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'READY_FOR_DELIVERY', label: 'Ready for Delivery' },
  { value: 'HISTORICAL', label: 'Historical (Dispatched / Completed / Cancelled)' },
  { value: 'ALL', label: 'All Orders' },
];

const APPROVAL_FILTER_OPTIONS = [
  { value: 'APPROVED', label: 'Approved' },
  { value: 'NEEDS_APPROVAL', label: 'Awaiting Approval' },
  { value: 'REJECTED', label: 'Rejected' },
];

const DEADLINE_FILTER_OPTIONS = [
  { value: 'URGENT', label: 'Urgent (Overdue + Due Today)' },
  { value: 'OVERDUE', label: 'Overdue' },
  { value: 'DUE_TODAY', label: 'Due Today' },
  { value: 'DUE_SOON', label: 'Due Soon' },
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'NO_DEADLINE', label: 'No Deadline' },
  { value: 'CLOSED', label: 'Closed' },
];

const SORT_OPTIONS = [
  { value: 'urgency', label: 'Priority: Deadline Urgency' },
  { value: 'due_asc', label: 'Due Date (Soonest)' },
  { value: 'progress_asc', label: 'Lowest Progress %' },
  { value: 'remaining_desc', label: 'Most Remaining Units' },
  { value: 'newest', label: 'Newest First' },
];

const getTotalImagesCount = (order) =>
  (order?.referenceImages?.length || 0) +
  (order?.items || []).reduce((sum, it) => sum + (it.referenceImages?.length || 0), 0);

function ProductionSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading production workspace">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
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

export function ProductionPage() {
  const { orders, isLoading, isFetching, isError, error, refetch } = useOrdersList();
  const { productionAnalytics } = useDashboardProductionSummary();
  const updateStatusMutation = useUpdateOrderStatusMutation();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusScope, setStatusScope] = useState('ACTIVE_QUEUE');
  const [approvalFilter, setApprovalFilter] = useState('');
  const [deadlineFilter, setDeadlineFilter] = useState('');
  const [sortBy, setSortBy] = useState('urgency');
  const [page, setPage] = useState(1);

  const [mutatingOrderId, setMutatingOrderId] = useState(null);
  const [workspaceTarget, setWorkspaceTarget] = useState(null); // { orderId, focusSection }

  // Compute overview counts & unit totals across ALL relevant owner orders
  const overviewStats = useMemo(() => {
    let awaitingApprovalCount = 0;
    let awaitingApprovalUnits = 0;
    let confirmedCount = 0;
    let confirmedUnits = 0;
    let inProgressCount = 0;
    let inProgressOrderedUnits = 0;
    let inProgressCompletedUnits = 0;
    let readyCount = 0;
    let readyUnits = 0;
    let urgentCount = 0;

    let activeOrderedUnits = 0;
    let activeCompletedUnits = 0;
    let activeRemainingUnits = 0;

    for (const order of orders) {
      const isTerminal =
        order.status === 'COMPLETED' || order.status === 'CANCELLED';
      const summary = order.productionSummary || {};
      const orderedQty = summary.totalOrderedQuantity ?? 0;
      const completedQty = summary.totalCompletedQuantity ?? 0;
      const remainingQty = summary.remainingQuantity ?? Math.max(0, orderedQty - completedQty);
      const isApproved = isOrderCurrentRevisionApproved(order);
      const dlStatus = order.deadlineSummary?.deadlineStatus;

      if (!isTerminal) {
        activeOrderedUnits += orderedQty;
        activeCompletedUnits += completedQty;
        activeRemainingUnits += remainingQty;

        if (!isApproved) {
          awaitingApprovalCount += 1;
          awaitingApprovalUnits += orderedQty;
        }
        if (dlStatus === 'OVERDUE' || dlStatus === 'DUE_TODAY' || dlStatus === 'DUE_SOON') {
          urgentCount += 1;
        }
      }

      if (order.status === 'CONFIRMED') {
        confirmedCount += 1;
        confirmedUnits += orderedQty;
      } else if (order.status === 'IN_PROGRESS') {
        inProgressCount += 1;
        inProgressOrderedUnits += orderedQty;
        inProgressCompletedUnits += completedQty;
      } else if (
        order.status === 'READY_FOR_DELIVERY' ||
        order.status === 'AWAITING_PICKUP'
      ) {
        readyCount += 1;
        readyUnits += orderedQty;
      }
    }

    const totalOrdered =
      productionAnalytics?.totalOrderedQuantity ?? activeOrderedUnits;
    const totalCompleted =
      productionAnalytics?.totalCompletedQuantity ?? activeCompletedUnits;
    const totalRemaining =
      productionAnalytics?.remainingQuantity ?? activeRemainingUnits;
    const overallPct =
      productionAnalytics?.overallProgressPercentage ??
      (totalOrdered > 0 ? Math.round((totalCompleted * 100) / totalOrdered) : 0);

    return {
      awaitingApprovalCount,
      awaitingApprovalUnits,
      confirmedCount,
      confirmedUnits,
      inProgressCount,
      inProgressOrderedUnits,
      inProgressCompletedUnits,
      readyCount,
      readyUnits,
      urgentCount,
      totalOrdered,
      totalCompleted,
      totalRemaining,
      overallPct,
    };
  }, [orders, productionAnalytics]);

  const filteredAndSortedOrders = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    const filtered = orders.filter((order) => {
      // Queue scope / status filter (default excludes COMPLETED and CANCELLED)
      if (statusScope === 'ACTIVE_QUEUE') {
        if (!ACTIVE_PRODUCTION_STATUSES.has(order.status)) return false;
      } else if (statusScope === 'HISTORICAL') {
        if (!TERMINAL_OR_POST_HANDOVER_STATUSES.has(order.status)) return false;
      } else if (statusScope !== 'ALL') {
        if (order.status !== statusScope) return false;
      }

      // Approval filter
      if (approvalFilter) {
        const isApproved = isOrderCurrentRevisionApproved(order);
        if (approvalFilter === 'APPROVED' && !isApproved) return false;
        if (approvalFilter === 'REJECTED' && order.approvalStatus !== 'REJECTED') {
          return false;
        }
        if (approvalFilter === 'NEEDS_APPROVAL' && isApproved) return false;
      }

      // Deadline urgency filter
      if (deadlineFilter) {
        const dl = order.deadlineSummary?.deadlineStatus || 'NO_DEADLINE';
        if (deadlineFilter === 'URGENT') {
          if (dl !== 'OVERDUE' && dl !== 'DUE_TODAY') return false;
        } else if (dl !== deadlineFilter) {
          return false;
        }
      }

      // Search by customer name, order reference, product/template name, or item notes
      if (query) {
        const orderNo = (order.orderNumber || '').toLowerCase();
        const custName = (order.customerSnapshot?.name || '').toLowerCase();
        const prodName = (order.templateSnapshot?.templateName || '').toLowerCase();
        const notesMatch = (order.notes || '').toLowerCase().includes(query);
        if (
          !orderNo.includes(query) &&
          !custName.includes(query) &&
          !prodName.includes(query) &&
          !notesMatch
        ) {
          return false;
        }
      }

      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === 'urgency') {
        const rankA =
          DEADLINE_URGENCY_RANK[a.deadlineSummary?.deadlineStatus || 'NO_DEADLINE'] ?? 4;
        const rankB =
          DEADLINE_URGENCY_RANK[b.deadlineSummary?.deadlineStatus || 'NO_DEADLINE'] ?? 4;
        if (rankA !== rankB) return rankA - rankB;

        const dueA = a.expectedDeliveryDate
          ? new Date(a.expectedDeliveryDate).getTime()
          : Number.POSITIVE_INFINITY;
        const dueB = b.expectedDeliveryDate
          ? new Date(b.expectedDeliveryDate).getTime()
          : Number.POSITIVE_INFINITY;
        if (dueA !== dueB) return dueA - dueB;
        return new Date(b.createdAt) - new Date(a.createdAt);
      }

      if (sortBy === 'due_asc') {
        const dueA = a.expectedDeliveryDate
          ? new Date(a.expectedDeliveryDate).getTime()
          : Number.POSITIVE_INFINITY;
        const dueB = b.expectedDeliveryDate
          ? new Date(b.expectedDeliveryDate).getTime()
          : Number.POSITIVE_INFINITY;
        return dueA - dueB;
      }

      if (sortBy === 'progress_asc') {
        const pctA = a.productionSummary?.productionProgressPercentage ?? 0;
        const pctB = b.productionSummary?.productionProgressPercentage ?? 0;
        return pctA - pctB;
      }

      if (sortBy === 'remaining_desc') {
        const remA = a.productionSummary?.remainingQuantity ?? 0;
        const remB = b.productionSummary?.remainingQuantity ?? 0;
        return remB - remA;
      }

      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return sorted;
  }, [orders, searchTerm, statusScope, approvalFilter, deadlineFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredAndSortedOrders.slice(start, start + PAGE_SIZE);
  }, [filteredAndSortedOrders, safePage]);

  const hasCustomFilters = Boolean(
    searchTerm.trim() ||
      statusScope !== 'ACTIVE_QUEUE' ||
      approvalFilter ||
      deadlineFilter ||
      sortBy !== 'urgency'
  );

  const handleClearFilters = () => {
    setSearchTerm('');
    setStatusScope('ACTIVE_QUEUE');
    setApprovalFilter('');
    setDeadlineFilter('');
    setSortBy('urgency');
    setPage(1);
  };

  const handleQuickStatusAction = async (order, nextStatus, successMsg) => {
    if (mutatingOrderId) return;
    setMutatingOrderId(order.id);
    try {
      await updateStatusMutation.mutateAsync({
        orderId: order.id,
        status: nextStatus,
      });
      toast.success(successMsg);
    } catch (err) {
      toast.error(err?.message || 'Unable to update order stage.');
    } finally {
      setMutatingOrderId(null);
    }
  };

  if (isLoading) {
    return <ProductionSkeleton />;
  }

  if (isError && orders.length === 0) {
    return (
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
        <ErrorState
          title="Unable to load production workspace"
          message={
            error?.message ||
            'Could not reach CraftFlow production tracking services right now.'
          }
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-6 min-w-0">
      {/* Overview Cards Row (All Relevant Orders) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => {
            setStatusScope('ACTIVE_QUEUE');
            setApprovalFilter('NEEDS_APPROVAL');
            setDeadlineFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border bg-brand-card p-4 shadow-card transition-all hover:border-brand-coral/60',
            approvalFilter === 'NEEDS_APPROVAL'
              ? 'border-brand-coral ring-2 ring-brand-coral/25'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-brand-secondary">
              Awaiting Customer Approval
            </span>
            <span className="h-8 w-8 rounded-xl bg-brand-coral-bg text-brand-coral-text flex items-center justify-center shrink-0">
              <ShieldAlert className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-bold text-brand-primary mt-2 tabular-nums">
            {overviewStats.awaitingApprovalCount}
          </p>
          <p className="text-xs text-brand-secondary mt-0.5 tabular-nums">
            {overviewStats.awaitingApprovalUnits} units pending sign-off
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusScope('CONFIRMED');
            setApprovalFilter('');
            setDeadlineFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border bg-brand-card p-4 shadow-card transition-all hover:border-brand-teal/60',
            statusScope === 'CONFIRMED'
              ? 'border-brand-teal ring-2 ring-brand-teal/25'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-brand-secondary">
              Confirmed / Not Started
            </span>
            <span className="h-8 w-8 rounded-xl bg-semantic-info-bg text-[#1F5D73] flex items-center justify-center shrink-0">
              <Layers className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-bold text-brand-primary mt-2 tabular-nums">
            {overviewStats.confirmedCount}
          </p>
          <p className="text-xs text-brand-secondary mt-0.5 tabular-nums">
            {overviewStats.confirmedUnits} units ready to start crafting
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusScope('IN_PROGRESS');
            setApprovalFilter('');
            setDeadlineFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border bg-brand-card p-4 shadow-card transition-all hover:border-brand-teal/60',
            statusScope === 'IN_PROGRESS'
              ? 'border-brand-teal ring-2 ring-brand-teal/25'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-brand-secondary">
              In Progress
            </span>
            <span className="h-8 w-8 rounded-xl bg-semantic-warning-bg text-[#9A5409] flex items-center justify-center shrink-0">
              <Wrench className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-bold text-brand-primary mt-2 tabular-nums">
            {overviewStats.inProgressCount}
          </p>
          <p className="text-xs text-brand-secondary mt-0.5 tabular-nums">
            {overviewStats.inProgressCompletedUnits} / {overviewStats.inProgressOrderedUnits}{' '}
            units crafted
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusScope('READY_FOR_DELIVERY');
            setApprovalFilter('');
            setDeadlineFilter('');
            setPage(1);
          }}
          className={cn(
            'text-left rounded-2xl border bg-brand-card p-4 shadow-card transition-all hover:border-brand-teal/60',
            statusScope === 'READY_FOR_DELIVERY'
              ? 'border-brand-teal ring-2 ring-brand-teal/25'
              : 'border-brand-border'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-brand-secondary">
              Ready for Delivery / Pickup
            </span>
            <span className="h-8 w-8 rounded-xl bg-brand-mint/70 text-brand-teal-hover flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="text-2xl font-bold text-brand-primary mt-2 tabular-nums">
            {overviewStats.readyCount}
          </p>
          <p className="text-xs text-brand-secondary mt-0.5 tabular-nums">
            {overviewStats.readyUnits} units crafted & waiting handover
          </p>
        </button>
      </div>

      {/* Studio Workload & Deadline Urgency Summary Bar */}
      <div className="rounded-2xl border border-brand-border bg-brand-card px-5 py-3.5 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div>
            <span className="text-brand-secondary">Active Ordered Units: </span>
            <strong className="text-brand-primary tabular-nums">
              {overviewStats.totalOrdered}
            </strong>
          </div>
          <div>
            <span className="text-brand-secondary">Completed Units: </span>
            <strong className="text-brand-teal tabular-nums">
              {overviewStats.totalCompleted}
            </strong>
          </div>
          <div>
            <span className="text-brand-secondary">Remaining Units: </span>
            <strong className="text-brand-primary tabular-nums">
              {overviewStats.totalRemaining}
            </strong>
          </div>
          <div>
            <span className="text-brand-secondary">Active Completion: </span>
            <strong className="text-brand-teal tabular-nums">
              {overviewStats.overallPct ?? 0}%
            </strong>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setStatusScope('ACTIVE_QUEUE');
            setDeadlineFilter('URGENT');
            setApprovalFilter('');
            setPage(1);
          }}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold border transition-colors',
            overviewStats.urgentCount > 0
              ? 'bg-brand-coral-bg text-brand-coral-text border-[#F5C4B6] hover:bg-[#fadcd1]'
              : 'bg-brand-bg text-brand-secondary border-brand-border hover:bg-brand-mint/40'
          )}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span className="tabular-nums">
            {overviewStats.urgentCount} urgent / approaching deadline
          </span>
        </button>
      </div>

      {/* Search, Filters & Sorting Toolbar */}
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex-1 min-w-0 max-w-md">
            <SearchInput
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              onClear={() => {
                setSearchTerm('');
                setPage(1);
              }}
              placeholder="Search order #, customer name, or product..."
              aria-label="Search production queue"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs text-brand-secondary">
            <span>
              Showing <strong className="text-brand-primary">{filteredAndSortedOrders.length}</strong>{' '}
              {filteredAndSortedOrders.length === 1 ? 'order' : 'orders'}
              {isFetching ? ' (refreshing...)' : ''}
            </span>
            {hasCustomFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                leftIcon={<X className="h-3.5 w-3.5" />}
                onClick={handleClearFilters}
              >
                Clear Filters
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-brand-border/60">
          <Select
            aria-label="Filter by production stage"
            placeholder=""
            value={statusScope}
            onChange={(e) => {
              setStatusScope(e.target.value);
              setPage(1);
            }}
            options={QUEUE_SCOPE_OPTIONS}
          />
          <Select
            aria-label="Filter by customer approval status"
            placeholder="All Approvals"
            value={approvalFilter}
            onChange={(e) => {
              setApprovalFilter(e.target.value);
              setPage(1);
            }}
            options={APPROVAL_FILTER_OPTIONS}
          />
          <Select
            aria-label="Filter by deadline urgency"
            placeholder="All Deadlines"
            value={deadlineFilter}
            onChange={(e) => {
              setDeadlineFilter(e.target.value);
              setPage(1);
            }}
            options={DEADLINE_FILTER_OPTIONS}
          />
          <Select
            aria-label="Sort production queue"
            placeholder=""
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            options={SORT_OPTIONS}
          />
        </div>
      </div>

      {/* Production Work Queue Cards */}
      {filteredAndSortedOrders.length === 0 ? (
        <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
          <EmptyState
            icon={<Wrench className="h-7 w-7" />}
            title="No orders match this production view"
            description={
              hasCustomFilters
                ? 'Try clearing your search or filter selections to see other active production orders.'
                : 'Active orders (New, Confirmed, In Progress, Ready for Delivery) will appear here as soon as orders are placed.'
            }
            actionLabel={hasCustomFilters ? 'Clear Filters' : 'View All Orders'}
            onAction={
              hasCustomFilters
                ? handleClearFilters
                : () => setStatusScope('ALL')
            }
          />
        </div>
      ) : (
        <div className="space-y-4">
          {paginatedOrders.map((order) => {
            const summary = order.productionSummary || {};
            const orderedQty = summary.totalOrderedQuantity ?? 0;
            const completedQty = summary.totalCompletedQuantity ?? 0;
            const remainingQty =
              summary.remainingQuantity ?? Math.max(0, orderedQty - completedQty);
            const progressPct = summary.productionProgressPercentage ?? 0;
            const allItemsProduced = summary.productionStatus === 'COMPLETED';
            const isApproved = isOrderCurrentRevisionApproved(order);
            const isTerminal =
              order.status === 'COMPLETED' || order.status === 'CANCELLED';
            const currentCustRev =
              order.customerRevisionNumber ?? order.revisionNumber ?? 1;
            const deadlineStatus =
              order.deadlineSummary?.deadlineStatus || 'NO_DEADLINE';
            const isOverdue = deadlineStatus === 'OVERDUE';
            const isDueToday = deadlineStatus === 'DUE_TODAY';
            const imageCount = getTotalImagesCount(order);
            const isBusy = mutatingOrderId === order.id;

            return (
              <div
                key={order.id}
                className={cn(
                  'bg-brand-card rounded-2xl border shadow-card p-4 sm:p-5 space-y-4 min-w-0 overflow-hidden transition-colors',
                  isOverdue
                    ? 'border-[#E89C94]'
                    : isDueToday
                      ? 'border-brand-coral'
                      : 'border-brand-border'
                )}
              >
                {/* Row Header: Order #, Customer, Product, Stage & Deadline Badges */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setWorkspaceTarget({ orderId: order.id, focusSection: null })
                        }
                        className="text-base font-bold text-brand-teal hover:text-brand-teal-hover hover:underline"
                      >
                        {order.orderNumber}
                      </button>
                      <StatusBadge status={order.status} size="sm" />
                      <StatusBadge status={order.approvalStatus} size="sm" />
                      <span className="inline-flex items-center rounded-full border border-brand-border bg-brand-bg px-2 py-0.5 text-[11px] font-medium text-brand-secondary">
                        Rev v{currentCustRev}
                      </span>
                      {imageCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-mint/55 px-2 py-0.5 text-[11px] font-medium text-brand-teal-hover">
                          <ImageIcon className="h-3 w-3" />
                          {imageCount}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-secondary">
                      <span>
                        Customer:{' '}
                        <strong className="text-brand-primary">
                          {order.customerSnapshot?.name || 'Customer'}
                        </strong>
                      </span>
                      <span>
                        Product:{' '}
                        <strong className="text-brand-primary">
                          {order.templateSnapshot?.templateName || 'Custom Product'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Expected Date + Deadline Urgency */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="inline-flex items-center gap-1 text-xs text-brand-secondary">
                      <Calendar className="h-3.5 w-3.5 text-brand-teal" />
                      {order.expectedDeliveryDate
                        ? formatDate(order.expectedDeliveryDate)
                        : 'No deadline'}
                    </span>
                    <StatusBadge
                      status={deadlineStatus}
                      size="sm"
                      dot={deadlineStatus === 'OVERDUE' || deadlineStatus === 'DUE_TODAY'}
                    />
                  </div>
                </div>

                {/* Items Quick Summary + Backend Overall Progress Bar */}
                <div className="rounded-xl border border-brand-border/80 bg-brand-bg/45 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-brand-primary">
                        <Package className="h-3.5 w-3.5 text-brand-teal" />
                        {(order.items || []).length}{' '}
                        {(order.items || []).length === 1 ? 'item' : 'items'}
                      </span>
                      {(order.items || []).slice(0, 3).map((item) => (
                        <span
                          key={item.id}
                          className="rounded-lg bg-white border border-brand-border/80 px-2 py-0.5 text-[11px] text-brand-secondary tabular-nums"
                        >
                          Item #{item.itemNumber}: {item.completedQuantity ?? 0}/
                          {item.quantity}
                        </span>
                      ))}
                      {(order.items || []).length > 3 && (
                        <span className="text-[11px] text-brand-secondary">
                          +{(order.items || []).length - 3} more
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      <span className="text-brand-secondary">
                        Ordered: <strong className="text-brand-primary">{orderedQty}</strong> •
                        Completed: <strong className="text-brand-teal">{completedQty}</strong> •
                        Remaining: <strong className="text-brand-primary">{remainingQty}</strong>
                      </span>
                      <span className="font-bold text-brand-teal">{progressPct}%</span>
                    </div>
                  </div>

                  <ProgressBar
                    value={progressPct}
                    showPercentage={false}
                    size="sm"
                    tone={allItemsProduced ? 'success' : 'teal'}
                  />
                </div>

                {/* Contextual Lifecycle & Workspace Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-xs text-brand-secondary">
                    {!isTerminal && !isApproved ? (
                      <span className="text-[#9A5409] font-medium">
                        Approval required for Revision v{currentCustRev} before advancing production.
                      </span>
                    ) : order.status === 'IN_PROGRESS' && !allItemsProduced ? (
                      <span>
                        {remainingQty} unit{remainingQty === 1 ? '' : 's'} remaining before Ready for Delivery.
                      </span>
                    ) : order.status === 'READY_FOR_DELIVERY' ? (
                      <span className="text-brand-teal font-medium">
                        All items crafted and ready for delivery / pickup handover.
                      </span>
                    ) : (
                      <span>
                        Stage: {order.status.replace(/_/g, ' ').toLowerCase()}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isTerminal && !isApproved && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
                        onClick={() =>
                          setWorkspaceTarget({
                            orderId: order.id,
                            focusSection: 'approval',
                          })
                        }
                      >
                        Record Customer Approval
                      </Button>
                    )}

                    {order.status === 'NEW' && isApproved && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        loading={isBusy}
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                        onClick={() =>
                          void handleQuickStatusAction(
                            order,
                            'CONFIRMED',
                            `Order ${order.orderNumber} confirmed.`
                          )
                        }
                      >
                        Confirm Order
                      </Button>
                    )}

                    {order.status === 'CONFIRMED' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={!isApproved || isBusy}
                        loading={isBusy}
                        leftIcon={<Play className="h-3.5 w-3.5" />}
                        onClick={() =>
                          void handleQuickStatusAction(
                            order,
                            'IN_PROGRESS',
                            `Production started for ${order.orderNumber}.`
                          )
                        }
                      >
                        Start Production
                      </Button>
                    )}

                    {order.status === 'IN_PROGRESS' && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant={allItemsProduced ? 'outline' : 'primary'}
                          leftIcon={<Wrench className="h-3.5 w-3.5" />}
                          onClick={() =>
                            setWorkspaceTarget({ orderId: order.id, focusSection: null })
                          }
                        >
                          Update Production Progress
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          disabled={!allItemsProduced || !isApproved || isBusy}
                          loading={isBusy}
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          onClick={() =>
                            void handleQuickStatusAction(
                              order,
                              'READY_FOR_DELIVERY',
                              `${order.orderNumber} marked Ready for Delivery.`
                            )
                          }
                        >
                          Mark Ready for Delivery
                        </Button>
                      </>
                    )}

                    {order.status === 'READY_FOR_DELIVERY' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() =>
                          setWorkspaceTarget({
                            orderId: order.id,
                            focusSection: 'reopen',
                          })
                        }
                      >
                        Reopen Production
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        setWorkspaceTarget({ orderId: order.id, focusSection: null })
                      }
                    >
                      Open Workspace
                    </Button>

                    <Link
                      to={`/orders/${order.id}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-brand-border bg-white px-3 py-1.5 text-xs font-medium text-brand-primary hover:bg-brand-bg transition-colors"
                    >
                      <span>Details</span>
                      <ExternalLink className="h-3 w-3 text-brand-secondary" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}

          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalItems={filteredAndSortedOrders.length}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Detailed Production Workspace Modal */}
      <ProductionWorkspaceModal
        orderId={workspaceTarget?.orderId || null}
        initialFocusSection={workspaceTarget?.focusSection || null}
        onClose={() => setWorkspaceTarget(null)}
      />
    </div>
  );
}
