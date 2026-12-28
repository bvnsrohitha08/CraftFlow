import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Eye,
  Image as ImageIcon,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import {
  useDeleteOrderMutation,
  useOrdersList,
} from '../../hooks/useOrders';
import {
  DEADLINE_STATUS_FILTER_OPTIONS,
  FULFILMENT_METHOD_OPTIONS,
  ORDER_STATUS_FILTER_OPTIONS,
} from '../../services/orderService';
import { formatDate, formatINR } from '../../utils/formatters';
import { toast } from 'sonner';
import {
  Button,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

const PAGE_SIZE = 10;

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest First' },
  { value: 'oldest', label: 'Oldest First' },
  { value: 'due_asc', label: 'Due Date (Soonest)' },
  { value: 'amount_desc', label: 'Amount (High to Low)' },
];

const FULFILMENT_FILTER_OPTIONS = [
  { value: '', label: 'All Fulfilment Methods' },
  ...FULFILMENT_METHOD_OPTIONS,
];

const canPermanentlyDeleteOrder = (order) =>
  order?.status === 'NEW' &&
  (order.revisionNumber || 1) === 1 &&
  !(order.modificationHistory?.length > 0) &&
  !(order.approvalHistory?.length > 0) &&
  !(order.productionHistory?.length > 0) &&
  !(order.fulfilmentHistory?.length > 0) &&
  !(order.payments?.length > 0) &&
  !(order.expenses?.length > 0) &&
  !(order.financialHistory?.length > 0);

const getOrderImageCount = (order) => {
  const orderCount = order?.referenceImages?.length || 0;
  const itemCount = (order?.items || []).reduce(
    (sum, item) => sum + (item.referenceImages?.length || 0),
    0
  );
  return orderCount + itemCount;
};

function OrdersTableSkeleton() {
  return (
    <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <Skeleton className="h-10 w-72 rounded-xl" />
        <Skeleton className="h-10 w-36 rounded-xl" />
      </div>
      {Array.from({ length: 5 }).map((_, idx) => (
        <Skeleton key={idx} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function OrdersPage() {
  const navigate = useNavigate();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fulfilmentFilter, setFulfilmentFilter] = useState('');
  const [deadlineFilter, setDeadlineFilter] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [page, setPage] = useState(1);
  const [orderToDelete, setOrderToDelete] = useState(null);

  const { orders, isLoading, isFetching, isError, error, refetch } = useOrdersList({
    status: statusFilter,
    fulfilmentMethod: fulfilmentFilter,
    deadlineStatus: deadlineFilter,
  });

  const deleteMutation = useDeleteOrderMutation();

  const filteredAndSortedOrders = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    let list = orders;

    if (query) {
      list = orders.filter((order) => {
        const orderNo = (order.orderNumber || '').toLowerCase();
        const custName = (order.customerSnapshot?.name || '').toLowerCase();
        const tmplName = (order.templateSnapshot?.templateName || '').toLowerCase();
        return (
          orderNo.includes(query) ||
          custName.includes(query) ||
          tmplName.includes(query)
        );
      });
    }

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.createdAt) - new Date(b.createdAt);
      }
      if (sortBy === 'due_asc') {
        const aTime = a.expectedDeliveryDate
          ? new Date(a.expectedDeliveryDate).getTime()
          : Number.POSITIVE_INFINITY;
        const bTime = b.expectedDeliveryDate
          ? new Date(b.expectedDeliveryDate).getTime()
          : Number.POSITIVE_INFINITY;
        return aTime - bTime;
      }
      if (sortBy === 'amount_desc') {
        const aAmt = a.pricing?.finalOrderAmount ?? -1;
        const bAmt = b.pricing?.finalOrderAmount ?? -1;
        return bAmt - aAmt;
      }
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return sorted;
  }, [orders, searchTerm, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedOrders.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredAndSortedOrders.slice(start, start + PAGE_SIZE);
  }, [filteredAndSortedOrders, safePage]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() || statusFilter || fulfilmentFilter || deadlineFilter
  );

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('');
    setFulfilmentFilter('');
    setDeadlineFilter('');
    setPage(1);
  };

  const handleConfirmDelete = async () => {
    if (!orderToDelete) return;
    try {
      await deleteMutation.mutateAsync(orderToDelete.id);
      toast.success(`Order ${orderToDelete.orderNumber} deleted.`);
      setOrderToDelete(null);
    } catch (err) {
      toast.error(err?.message || 'Unable to delete order.');
    }
  };

  if (isLoading) {
    return <OrdersTableSkeleton />;
  }

  if (isError && orders.length === 0) {
    return (
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
        <ErrorState
          title="Unable to load orders"
          message={
            error?.message ||
            'Could not retrieve your custom orders right now. Please try again.'
          }
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Toolbar Card matching Reference Screen 6 */}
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
              placeholder="Search order #, customer, or template..."
              aria-label="Search orders"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => navigate(ROUTES.ORDER_NEW)}
            >
              New Order
            </Button>
          </div>
        </div>

        {/* Filter & Sort Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1 border-t border-brand-border/60">
          <Select
            aria-label="Filter by order status"
            value={statusFilter}
            placeholder="All Statuses"
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            options={ORDER_STATUS_FILTER_OPTIONS.filter((opt) => opt.value !== '')}
          />
          <Select
            aria-label="Filter by fulfilment method"
            value={fulfilmentFilter}
            placeholder="All Fulfilment Methods"
            onChange={(e) => {
              setFulfilmentFilter(e.target.value);
              setPage(1);
            }}
            options={FULFILMENT_FILTER_OPTIONS.filter((opt) => opt.value !== '')}
          />
          <Select
            aria-label="Filter by deadline status"
            value={deadlineFilter}
            placeholder="All Deadlines"
            onChange={(e) => {
              setDeadlineFilter(e.target.value);
              setPage(1);
            }}
            options={DEADLINE_STATUS_FILTER_OPTIONS.filter((opt) => opt.value !== '')}
          />
          <Select
            aria-label="Sort orders"
            value={sortBy}
            placeholder=""
            onChange={(e) => setSortBy(e.target.value)}
            options={SORT_OPTIONS}
          />
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-secondary">
            <span>
              Showing <strong className="text-brand-primary">{filteredAndSortedOrders.length}</strong>{' '}
              matching {filteredAndSortedOrders.length === 1 ? 'order' : 'orders'}
              {isFetching ? ' (updating...)' : ''}
            </span>
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 font-semibold text-brand-teal hover:text-brand-teal-hover"
            >
              <X className="h-3.5 w-3.5" />
              Reset filters
            </button>
          </div>
        )}
      </div>

      {/* Empty States */}
      {filteredAndSortedOrders.length === 0 ? (
        <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
          <EmptyState
            icon={<ShoppingBag className="h-7 w-7" />}
            title={hasActiveFilters ? 'No matching orders found' : 'No custom orders yet'}
            description={
              hasActiveFilters
                ? 'Try clearing one or more filters or adjusting your search query.'
                : 'Create your first bespoke customer order using any active product template.'
            }
            actionLabel={hasActiveFilters ? 'Reset Filters' : 'Create First Order'}
            onAction={
              hasActiveFilters ? handleResetFilters : () => navigate(ROUTES.ORDER_NEW)
            }
          />
        </div>
      ) : (
        <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#EEF6F3] border-b border-brand-border text-[12px] font-semibold uppercase tracking-wider text-brand-secondary">
                  <th className="py-3.5 px-5">Order #</th>
                  <th className="py-3.5 px-4">Customer</th>
                  <th className="py-3.5 px-4">Items / Template</th>
                  <th className="py-3.5 px-4">Total (INR)</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Due Date</th>
                  <th className="py-3.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-border/80 text-sm">
                {paginatedOrders.map((order) => {
                  const totalQty = (order.items || []).reduce(
                    (sum, item) => sum + (Number(item.quantity) || 0),
                    0
                  );
                  const imageCount = getOrderImageCount(order);
                  const deletable = canPermanentlyDeleteOrder(order);
                  const dueStatus = order.deadlineSummary?.deadlineStatus;
                  const showDueTone =
                    dueStatus &&
                    dueStatus !== 'NO_DEADLINE' &&
                    dueStatus !== 'CLOSED' &&
                    dueStatus !== 'UPCOMING';

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-brand-bg/55 transition-colors"
                    >
                      <td className="py-3.5 px-5 align-middle">
                        <Link
                          to={`/orders/${order.id}`}
                          className="font-semibold text-brand-teal hover:text-brand-teal-hover hover:underline whitespace-nowrap"
                        >
                          {order.orderNumber}
                        </Link>
                        <p className="text-[11px] text-brand-secondary mt-0.5">
                          {formatDate(order.createdAt)}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 align-middle">
                        <p className="font-medium text-brand-primary truncate max-w-[180px]">
                          {order.customerSnapshot?.name || 'Customer'}
                        </p>
                        <p className="text-xs text-brand-secondary">
                          {order.customerSnapshot?.phone || '—'}
                        </p>
                      </td>

                      <td className="py-3.5 px-4 align-middle">
                        <p className="font-medium text-brand-primary truncate max-w-[200px]">
                          {order.templateSnapshot?.templateName || 'Custom Template'}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-brand-secondary mt-0.5">
                          <span>
                            {order.items?.length || 0}{' '}
                            {order.items?.length === 1 ? 'item' : 'items'} ({totalQty} units)
                          </span>
                          {imageCount > 0 && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full bg-brand-mint/55 px-2 py-0.5 text-[11px] font-medium text-brand-teal-hover"
                              title={`${imageCount} reference picture(s)`}
                            >
                              <ImageIcon className="h-3 w-3" />
                              {imageCount}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        {order.pricing?.finalOrderAmount !== null &&
                        order.pricing?.finalOrderAmount !== undefined ? (
                          <span className="font-semibold text-brand-primary">
                            {formatINR(order.pricing.finalOrderAmount)}
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-brand-secondary">
                            Pricing Pending
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 align-middle">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={order.status} size="sm" />
                          {showDueTone && (
                            <StatusBadge status={dueStatus} size="sm" dot={false} />
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs text-brand-primary">
                        {order.expectedDeliveryDate
                          ? formatDate(order.expectedDeliveryDate)
                          : 'No deadline'}
                      </td>

                      <td className="py-3.5 px-5 align-middle">
                        <div className="flex items-center justify-end gap-1.5">
                          <IconButton
                            label={`View order ${order.orderNumber}`}
                            icon={<Eye className="h-4 w-4 text-brand-teal" />}
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/orders/${order.id}`)}
                          />
                          {deletable && (
                            <IconButton
                              label={`Delete order ${order.orderNumber}`}
                              icon={<Trash2 className="h-4 w-4 text-brand-coral-text" />}
                              variant="ghost"
                              size="sm"
                              onClick={() => setOrderToDelete(order)}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Stacked Card Layout */}
          <div className="lg:hidden divide-y divide-brand-border">
            {paginatedOrders.map((order) => {
              const imageCount = getOrderImageCount(order);
              const deletable = canPermanentlyDeleteOrder(order);
              return (
                <div key={order.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <Link
                        to={`/orders/${order.id}`}
                        className="text-sm font-semibold text-brand-teal hover:underline"
                      >
                        {order.orderNumber}
                      </Link>
                      <p className="text-xs text-brand-secondary">
                        {order.customerSnapshot?.name} •{' '}
                        {order.templateSnapshot?.templateName}
                      </p>
                    </div>
                    <StatusBadge status={order.status} size="sm" />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-secondary">
                    <span className="font-semibold text-brand-primary">
                      {order.pricing?.finalOrderAmount !== null &&
                      order.pricing?.finalOrderAmount !== undefined
                        ? formatINR(order.pricing.finalOrderAmount)
                        : 'Pricing Pending'}
                    </span>
                    <div className="flex items-center gap-2">
                      {imageCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-mint/55 px-2 py-0.5 text-[11px] font-medium text-brand-teal-hover">
                          <ImageIcon className="h-3 w-3" />
                          {imageCount}
                        </span>
                      )}
                      <span>
                        Due:{' '}
                        {order.expectedDeliveryDate
                          ? formatDate(order.expectedDeliveryDate)
                          : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => navigate(`/orders/${order.id}`)}
                    >
                      View Details
                    </Button>
                    {deletable && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setOrderToDelete(order)}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="border-t border-brand-border px-4 py-3 bg-brand-bg/35">
              <Pagination
                currentPage={safePage}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      )}

      <ConfirmationDialog
        isOpen={Boolean(orderToDelete)}
        onClose={() => setOrderToDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="Delete Custom Order?"
        message={
          orderToDelete
            ? `Permanently delete ${orderToDelete.orderNumber} for ${orderToDelete.customerSnapshot?.name}? Any attached reference pictures will also be removed.`
            : ''
        }
        confirmLabel="Delete Order"
        variant="danger"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
