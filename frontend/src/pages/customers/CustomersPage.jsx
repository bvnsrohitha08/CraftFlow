import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Eye,
  Pencil,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  useCustomerMutations,
  useCustomerOrderCounts,
  useCustomersList,
} from '../../hooks/useCustomers';
import {
  Button,
  Card,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Pagination,
  SearchInput,
  Skeleton,
  Table,
} from '../../components/ui';
import { CustomerAvatar } from '../../components/customers/CustomerAvatar';
import { CustomerFormModal } from '../../components/customers/CustomerFormModal';

const PAGE_SIZE = 10;

export function CustomersPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteErrorBanner, setDeleteErrorBanner] = useState('');

  // Redirect legacy ?action=create links to order creation where customers are registered inline
  useEffect(() => {
    if (searchParams.get('action') === 'create') {
      navigate(ROUTES.ORDER_NEW, { replace: true });
    }
  }, [searchParams, navigate]);

  // Debounce search input before calling GET /api/customers?search=...
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) {
      setDebouncedSearch('');
      setPage(1);
      return undefined;
    }
    const timer = setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const {
    customers,
    totalCount,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useCustomersList(debouncedSearch);

  const { data: orderCountsMap = {} } = useCustomerOrderCounts();
  const { deleteCustomer } = useCustomerMutations();

  const totalPages = Math.max(1, Math.ceil(customers.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedCustomers = customers.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const handleOpenEdit = (customer) => {
    setDeleteErrorBanner('');
    setEditingCustomer(customer);
    setIsFormOpen(true);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteErrorBanner('');
    try {
      await deleteCustomer.mutateAsync(deleteTarget.id);
      toast.success(`Deleted customer "${deleteTarget.name}".`);
      setDeleteTarget(null);
    } catch (err) {
      const msg =
        err?.message || 'Unable to delete customer. Please try again.';
      setDeleteTarget(null);
      setDeleteErrorBanner(
        err?.status === 409
          ? `Could not delete "${deleteTarget.name}": ${msg}. Customer records and existing orders remain preserved.`
          : msg
      );
      toast.error(msg);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Customer',
      render: (row) => (
        <div className="flex items-center gap-3 min-w-[180px]">
          <CustomerAvatar name={row.name} />
          <div className="min-w-0">
            <p className="font-semibold text-brand-ink truncate">{row.name}</p>
            {row.instagramUsername && (
              <p className="text-xs text-brand-muted truncate">
                {row.instagramUsername.startsWith('@')
                  ? row.instagramUsername
                  : `@${row.instagramUsername}`}
              </p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'phone',
      header: 'Phone',
      render: (row) => (
        <div className="min-w-[130px]">
          <p className="text-sm text-brand-ink tabular-nums">{row.phone}</p>
          {row.whatsappNumber && row.whatsappNumber !== row.phone && (
            <p className="text-xs text-brand-muted tabular-nums">
              WA: {row.whatsappNumber}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'email',
      header: 'Email',
      render: (row) => (
        <span className="text-sm text-brand-ink break-all">
          {row.email || <span className="text-brand-muted">—</span>}
        </span>
      ),
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'center',
      render: (row) => {
        const count = orderCountsMap[String(row.id)] ?? 0;
        return (
          <span className="inline-flex items-center justify-center min-w-[28px] h-6 px-2 rounded-full bg-[#EAF5F1] text-brand-teal text-xs font-semibold tabular-nums">
            {count}
          </span>
        );
      },
    },
    {
      key: 'addresses',
      header: 'Saved Addresses',
      render: (row) => {
        const addresses = row.addresses || [];
        if (addresses.length === 0) {
          return <span className="text-xs text-brand-muted">None</span>;
        }
        const defaultAddr =
          addresses.find((a) => a.isDefault) || addresses[0];
        return (
          <div className="min-w-[120px]">
            <p className="text-xs font-medium text-brand-ink">
              {addresses.length} {addresses.length === 1 ? 'address' : 'addresses'}
            </p>
            <p className="text-[11px] text-brand-muted truncate max-w-[160px]">
              Default: {defaultAddr.city}, {defaultAddr.state}
            </p>
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div
          className="inline-flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <IconButton
            icon={<Eye className="h-4 w-4" aria-hidden="true" />}
            label={`View ${row.name}`}
            onClick={() => navigate(`/customers/${row.id}`)}
            size="sm"
          />
          <IconButton
            icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
            label={`Edit ${row.name}`}
            onClick={() => handleOpenEdit(row)}
            size="sm"
          />
          <IconButton
            icon={<Trash2 className="h-4 w-4 text-semantic-error" aria-hidden="true" />}
            label={`Delete ${row.name}`}
            onClick={() => setDeleteTarget(row)}
            size="sm"
          />
        </div>
      ),
    },
  ];

  if (isError && customers.length === 0) {
    return (
      <Card>
        <ErrorState
          title="Unable to load customers"
          message={
            error?.message ||
            'Could not reach CraftFlow server. Please check your connection and try again.'
          }
          onRetry={() => void refetch()}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Error banner for delete restrictions (e.g. 409 existing orders) */}
      {deleteErrorBanner && (
        <div
          role="alert"
          className="rounded-xl border border-[#F5C4B6] bg-[#FCEBE5] px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-[#9E3524]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{deleteErrorBanner}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setDeleteErrorBanner('')}
            className="p-0.5 rounded hover:bg-[#FAD7CC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Search & Add Customer Toolbar */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 max-w-md space-y-1">
            <SearchInput
              id="customers-directory-search"
              name="customerSearch"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onClear={handleClearSearch}
              placeholder="Search customers by name..."
              ariaLabel="Search customers by name"
            />
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <p className="text-xs text-brand-muted">
              {isFetching && !isLoading
                ? 'Searching...'
                : debouncedSearch
                  ? `${totalCount} ${totalCount === 1 ? 'result' : 'results'} for "${debouncedSearch}"`
                  : `${totalCount} ${totalCount === 1 ? 'customer' : 'customers'}`}
            </p>
            <p className="hidden sm:block text-xs text-brand-muted">
              New customers are added directly when{' '}
              <button
                type="button"
                onClick={() => navigate(ROUTES.ORDER_NEW)}
                className="font-semibold text-brand-teal hover:underline"
              >
                creating an order
              </button>
              .
            </p>
          </div>
        </div>
      </Card>

      {/* Main Customers Directory Table (Desktop/Tablet) & Mobile Cards */}
      {isLoading ? (
        <Card className="p-5 space-y-3" aria-busy="true" aria-label="Loading customers">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 rounded-xl" />
          ))}
        </Card>
      ) : customers.length === 0 ? (
        <Card>
          {debouncedSearch ? (
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden="true" />}
              title={`No customers match "${debouncedSearch}"`}
              description="Check the spelling or clear the search filter to view all saved customers."
              action={
                <Button variant="outline" onClick={handleClearSearch}>
                  Clear Search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden="true" />}
              title="No customers recorded yet"
              description="Customer profiles are automatically saved here when you register a customer during custom order creation."
              action={
                <Button
                  variant="primary"
                  onClick={() => navigate(ROUTES.ORDER_NEW)}
                >
                  Create First Order
                </Button>
              }
            />
          )}
        </Card>
      ) : (
        <>
          {/* Tablet & Desktop Table */}
          <div className="hidden md:block">
            <Table
              columns={columns}
              data={paginatedCustomers}
              onRowClick={(row) => navigate(`/customers/${row.id}`)}
            />
          </div>

          {/* Mobile Stacked Customer Cards */}
          <div className="md:hidden space-y-3">
            {paginatedCustomers.map((row) => {
              const orderCount = orderCountsMap[String(row.id)] ?? 0;
              const addrCount = row.addresses?.length ?? 0;
              return (
                <Card
                  key={row.id}
                  className="p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => navigate(`/customers/${row.id}`)}
                      className="flex items-center gap-3 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal rounded-lg"
                    >
                      <CustomerAvatar name={row.name} />
                      <div className="min-w-0">
                        <p className="font-semibold text-sm text-brand-ink truncate">
                          {row.name}
                        </p>
                        <p className="text-xs text-brand-muted tabular-nums">
                          {row.phone}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        icon={<Eye className="h-4 w-4" aria-hidden="true" />}
                        label={`View ${row.name}`}
                        onClick={() => navigate(`/customers/${row.id}`)}
                        size="sm"
                      />
                      <IconButton
                        icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                        label={`Edit ${row.name}`}
                        onClick={() => handleOpenEdit(row)}
                        size="sm"
                      />
                      <IconButton
                        icon={
                          <Trash2
                            className="h-4 w-4 text-semantic-error"
                            aria-hidden="true"
                          />
                        }
                        label={`Delete ${row.name}`}
                        onClick={() => setDeleteTarget(row)}
                        size="sm"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-brand-border/70 flex flex-wrap items-center justify-between gap-2 text-xs text-brand-muted">
                    <span className="truncate max-w-[200px]">
                      {row.email || 'No email'}
                    </span>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="font-medium text-brand-teal">
                        {orderCount} {orderCount === 1 ? 'order' : 'orders'}
                      </span>
                      <span>
                        {addrCount} {addrCount === 1 ? 'address' : 'addresses'}
                      </span>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          <Pagination
            page={currentPage}
            totalPages={totalPages}
            totalItems={customers.length}
            onPageChange={setPage}
          />
        </>
      )}

      {/* Add / Edit Customer Modal */}
      <CustomerFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingCustomer(null);
        }}
        initialCustomer={editingCustomer}
      />

      {/* Delete Customer Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteCustomer.isPending) setDeleteTarget(null);
        }}
        onConfirm={handleConfirmDelete}
        loading={deleteCustomer.isPending}
        title="Delete Customer"
        confirmLabel="Delete Customer"
        message={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}" (${deleteTarget.phone})? This removes all saved delivery addresses for this customer and cannot be undone.`
            : ''
        }
      />
    </div>
  );
}
