import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Instagram,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  ShoppingBag,
  Star,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  useCustomerDetail,
  useCustomerMutations,
  useCustomerOrders,
} from '../../hooks/useCustomers';
import { formatDate, formatPaiseINR } from '../../utils/formatters';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  Skeleton,
  StatusBadge,
  Table,
} from '../../components/ui';
import { CustomerAvatar } from '../../components/customers/CustomerAvatar';
import { CustomerFormModal } from '../../components/customers/CustomerFormModal';
import { AddressFormModal } from '../../components/customers/AddressFormModal';

export function CustomerDetailPage() {
  const { id: customerId } = useParams();
  const navigate = useNavigate();
  const [isDeletedRedirecting, setIsDeletedRedirecting] = useState(false);

  const {
    customer,
    isLoading,
    isError,
    error,
    refetch,
  } = useCustomerDetail(customerId, { enabled: !isDeletedRedirecting });

  const {
    orders,
    isLoading: isOrdersLoading,
    isError: isOrdersError,
    error: ordersError,
    refetch: refetchOrders,
  } = useCustomerOrders(customerId, { enabled: !isDeletedRedirecting });

  const {
    deleteCustomer,
    deleteAddress,
    setDefaultAddress,
  } = useCustomerMutations();

  const [isEditCustomerOpen, setIsEditCustomerOpen] = useState(false);
  const [isAddressModalOpen, setIsAddressModalOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const [deletingAddress, setDeletingAddress] = useState(null);
  const [isDeleteCustomerOpen, setIsDeleteCustomerOpen] = useState(false);
  const [actionAlert, setActionAlert] = useState('');

  const handleSetDefaultAddress = async (addressId) => {
    try {
      await setDefaultAddress.mutateAsync({ customerId, addressId });
      toast.success('Default delivery address updated.');
    } catch (err) {
      toast.error(err?.message || 'Unable to set default address.');
    }
  };

  const handleConfirmDeleteAddress = async () => {
    if (!deletingAddress) return;
    try {
      await deleteAddress.mutateAsync({
        customerId,
        addressId: deletingAddress.id,
      });
      toast.success(`Removed address "${deletingAddress.label || 'Address'}".`);
      setDeletingAddress(null);
    } catch (err) {
      toast.error(err?.message || 'Unable to remove delivery address.');
    }
  };

  const handleConfirmDeleteCustomer = async () => {
    if (!customer) return;
    setActionAlert('');
    setIsDeletedRedirecting(true);
    try {
      await deleteCustomer.mutateAsync(customer.id);
      toast.success(`Deleted customer "${customer.name}".`);
      navigate(ROUTES.CUSTOMERS, { replace: true });
    } catch (err) {
      setIsDeletedRedirecting(false);
      const msg =
        err?.message || 'Unable to delete customer. Please try again.';
      setIsDeleteCustomerOpen(false);
      setActionAlert(
        err?.status === 409
          ? `Could not delete "${customer.name}": ${msg}. Historical customer records and existing orders remain preserved.`
          : msg
      );
      toast.error(msg);
    }
  };

  const orderColumns = [
    {
      key: 'orderNumber',
      header: 'Order Number',
      render: (row) => (
        <span className="font-semibold text-brand-ink tabular-nums">
          #{row.orderNumber}
        </span>
      ),
    },
    {
      key: 'template',
      header: 'Product Template',
      render: (row) => (
        <span className="text-brand-ink">
          {row.templateSnapshot?.templateName || '—'}
        </span>
      ),
    },
    {
      key: 'orderDate',
      header: 'Order Date',
      render: (row) => (
        <span className="text-xs text-brand-muted whitespace-nowrap">
          {formatDate(row.createdAt)}
        </span>
      ),
    },
    {
      key: 'totalValue',
      header: 'Order Value',
      render: (row) => {
        const pricingStatus = row.pricing?.pricingStatus;
        if (!pricingStatus || pricingStatus === 'UNPRICED') {
          return <span className="text-xs text-brand-muted">Unpriced</span>;
        }
        return (
          <span className="font-semibold text-brand-ink tabular-nums">
            {formatPaiseINR(row.pricing?.finalOrderAmountPaise)}
          </span>
        );
      },
    },
    {
      key: 'status',
      header: 'Order Status',
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'paymentStatus',
      header: 'Payment',
      render: (row) => {
        const payStatus =
          row.financeSummary?.paymentSummary?.paymentStatus ||
          row.pricing?.pricingStatus;
        return payStatus ? <StatusBadge status={payStatus} /> : '—';
      },
    },
    {
      key: 'deliveryDate',
      header: 'Expected Delivery',
      render: (row) => (
        <span className="text-xs text-brand-muted whitespace-nowrap">
          {formatDate(row.expectedDeliveryDate)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (row) => (
        <Link
          to={`/orders/${row.id}`}
          onClick={(e) => e.stopPropagation()}
          className="text-xs font-semibold text-brand-teal hover:underline whitespace-nowrap"
        >
          View Order →
        </Link>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading customer details">
        <Skeleton className="h-8 w-44 rounded-lg" />
        <Skeleton className="h-48 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (isError || !customer) {
    return (
      <div className="space-y-4">
        <Link
          to={ROUTES.CUSTOMERS}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Customers
        </Link>
        <Card>
          <ErrorState
            title="Unable to load customer details"
            message={
              error?.message ||
              'This customer record could not be found or is unavailable.'
            }
            onRetry={() => void refetch()}
          />
        </Card>
      </div>
    );
  }

  const addresses = customer.addresses || [];

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={ROUTES.CUSTOMERS}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-teal hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Customers
        </Link>
      </div>

      {/* Action restriction banner (e.g., 409 delete attempt when orders exist) */}
      {actionAlert && (
        <div
          role="alert"
          className="rounded-xl border border-[#F5C4B6] bg-[#FCEBE5] px-4 py-3 flex items-start justify-between gap-3 text-xs sm:text-sm text-[#9E3524]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{actionAlert}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setActionAlert('')}
            className="p-0.5 rounded hover:bg-[#FAD7CC]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Customer Overview Profile Card */}
      <Card>
        <CardContent className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <CustomerAvatar name={customer.name} size="lg" />
              <div className="min-w-0">
                <h2 className="font-display text-2xl font-bold text-brand-ink truncate">
                  {customer.name}
                </h2>
                <p className="text-xs text-brand-muted mt-0.5">
                  Customer since {formatDate(customer.createdAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsEditCustomerOpen(true)}
                leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Edit Customer
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() =>
                  navigate(`${ROUTES.ORDER_NEW}?customerId=${customer.id}`)
                }
                leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                Create Order
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setIsDeleteCustomerOpen(true)}
                leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                Delete
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2 border-t border-brand-border/70">
            <div className="rounded-xl bg-[#F7FBFA] border border-brand-border/80 px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
                <Phone className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                Phone
              </span>
              <p className="text-sm font-medium text-brand-ink mt-1 tabular-nums">
                {customer.phone}
              </p>
            </div>

            <div className="rounded-xl bg-[#F7FBFA] border border-brand-border/80 px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
                <Mail className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                Email
              </span>
              <p className="text-sm font-medium text-brand-ink mt-1 break-all">
                {customer.email || 'Not provided'}
              </p>
            </div>

            <div className="rounded-xl bg-[#F7FBFA] border border-brand-border/80 px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
                <MessageCircle className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
                WhatsApp
              </span>
              <p className="text-sm font-medium text-brand-ink mt-1 tabular-nums">
                {customer.whatsappNumber || 'Not provided'}
              </p>
            </div>

            <div className="rounded-xl bg-[#F7FBFA] border border-brand-border/80 px-3.5 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
                <Instagram className="h-3.5 w-3.5 text-[#D15B44]" aria-hidden="true" />
                Instagram
              </span>
              <p className="text-sm font-medium text-brand-ink mt-1 truncate">
                {customer.instagramUsername
                  ? customer.instagramUsername.startsWith('@')
                    ? customer.instagramUsername
                    : `@${customer.instagramUsername}`
                  : 'Not provided'}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#F7FBFA] border border-brand-border/80 px-3.5 py-2.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-muted">
              <StickyNote className="h-3.5 w-3.5 text-brand-teal" aria-hidden="true" />
              Notes
            </span>
            <p className="text-sm text-brand-ink mt-1 whitespace-pre-line">
              {customer.notes || 'No studio notes added for this customer.'}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Saved Delivery Addresses */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-brand-teal" aria-hidden="true" />
              <span>Saved Delivery Addresses ({addresses.length})</span>
            </CardTitle>
            <p className="text-xs text-brand-muted mt-0.5">
              Changes here apply to future orders without altering past order snapshots.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setEditingAddress(null);
              setIsAddressModalOpen(true);
            }}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            Add Address
          </Button>
        </CardHeader>

        <CardContent>
          {addresses.length === 0 ? (
            <EmptyState
              icon={<MapPin className="h-6 w-6" aria-hidden="true" />}
              title="No saved delivery addresses"
              description="Add one or more addresses for quick selection during order creation."
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEditingAddress(null);
                    setIsAddressModalOpen(true);
                  }}
                  leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                >
                  Add Address
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {addresses.map((addr) => (
                <div
                  key={addr.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                    addr.isDefault
                      ? 'bg-[#F1FAF7] border-brand-teal/45'
                      : 'bg-brand-card border-brand-border'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-ink">
                        <MapPin className="h-4 w-4 text-brand-teal shrink-0" aria-hidden="true" />
                        <span>{addr.label || 'Home'}</span>
                      </span>

                      {addr.isDefault && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-brand-teal text-white text-[11px] font-semibold">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Default
                        </span>
                      )}
                    </div>

                    {(addr.recipientName || addr.phone) && (
                      <p className="text-xs font-medium text-brand-ink">
                        {[addr.recipientName, addr.phone].filter(Boolean).join(' · ')}
                      </p>
                    )}

                    <p className="text-sm text-brand-ink leading-snug">
                      {addr.addressLine1}
                      {addr.addressLine2 ? `, ${addr.addressLine2}` : ''}
                    </p>
                    <p className="text-xs text-brand-muted">
                      {addr.city}, {addr.state} {addr.postalCode}
                    </p>
                    <p className="text-xs text-brand-muted">{addr.country}</p>
                  </div>

                  <div className="pt-2.5 border-t border-brand-border/70 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      {!addr.isDefault && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={setDefaultAddress.isPending}
                          onClick={() => handleSetDefaultAddress(addr.id)}
                          leftIcon={<Star className="h-3.5 w-3.5" aria-hidden="true" />}
                        >
                          Set as Default
                        </Button>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEditingAddress(addr);
                          setIsAddressModalOpen(true);
                        }}
                        leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => setDeletingAddress(addr)}
                        leftIcon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Individual Customer Order History */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-brand-teal" aria-hidden="true" />
              <span>Order History ({orders.length})</span>
            </CardTitle>
            <p className="text-xs text-brand-muted mt-0.5">
              Each purchase is tracked as an independent order with its own historical snapshots.
            </p>
          </div>
        </CardHeader>

        <CardContent>
          {isOrdersLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 rounded-xl" />
              <Skeleton className="h-10 rounded-xl" />
            </div>
          ) : isOrdersError ? (
            <ErrorState
              title="Unable to load customer orders"
              message={ordersError?.message || 'Could not retrieve orders for this customer.'}
              onRetry={() => void refetchOrders()}
            />
          ) : orders.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag className="h-6 w-6" aria-hidden="true" />}
              title="No orders for this customer yet"
              description="Create a custom order to begin tracking production, delivery, and payments."
              action={
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    navigate(`${ROUTES.ORDER_NEW}?customerId=${customer.id}`)
                  }
                  leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
                >
                  Create Order
                </Button>
              }
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table
                  columns={orderColumns}
                  data={orders}
                  onRowClick={(row) => navigate(`/orders/${row.id}`)}
                />
              </div>

              <div className="md:hidden space-y-3">
                {orders.map((order) => {
                  const pricingStatus = order.pricing?.pricingStatus;
                  const payStatus =
                    order.financeSummary?.paymentSummary?.paymentStatus || pricingStatus;
                  return (
                    <Link
                      key={order.id}
                      to={`/orders/${order.id}`}
                      className="block rounded-xl border border-brand-border bg-brand-card p-3.5 space-y-2 hover:border-brand-teal/40 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-brand-ink tabular-nums">
                          #{order.orderNumber}
                        </span>
                        <StatusBadge status={order.status} />
                      </div>
                      <p className="text-xs text-brand-ink">
                        {order.templateSnapshot?.templateName || 'Custom Order'}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-muted pt-1 border-t border-brand-border/60">
                        <span>Ordered: {formatDate(order.createdAt)}</span>
                        <span className="font-semibold text-brand-ink tabular-nums">
                          {!pricingStatus || pricingStatus === 'UNPRICED'
                            ? 'Unpriced'
                            : formatPaiseINR(order.pricing?.finalOrderAmountPaise)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-brand-muted">
                          Due: {formatDate(order.expectedDeliveryDate)}
                        </span>
                        {payStatus && <StatusBadge status={payStatus} />}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Edit Customer Modal */}
      <CustomerFormModal
        isOpen={isEditCustomerOpen}
        onClose={() => setIsEditCustomerOpen(false)}
        initialCustomer={customer}
      />

      {/* Add / Edit Address Modal */}
      <AddressFormModal
        isOpen={isAddressModalOpen}
        onClose={() => {
          setIsAddressModalOpen(false);
          setEditingAddress(null);
        }}
        customerId={customer.id}
        initialAddress={editingAddress}
        hasExistingAddresses={addresses.length > 0}
      />

      {/* Delete Address Confirmation */}
      <ConfirmationDialog
        isOpen={Boolean(deletingAddress)}
        onClose={() => {
          if (!deleteAddress.isPending) setDeletingAddress(null);
        }}
        onConfirm={handleConfirmDeleteAddress}
        loading={deleteAddress.isPending}
        title="Delete Saved Address"
        confirmLabel="Delete Address"
        message={
          deletingAddress
            ? `Remove "${deletingAddress.label || 'Address'}" (${deletingAddress.addressLine1}, ${deletingAddress.city})?${
                deletingAddress.isDefault && addresses.length > 1
                  ? ' Since this is the default address, another saved address will automatically become the new default.'
                  : ''
              }`
            : ''
        }
      />

      {/* Delete Customer Confirmation */}
      <ConfirmationDialog
        isOpen={isDeleteCustomerOpen}
        onClose={() => {
          if (!deleteCustomer.isPending) setIsDeleteCustomerOpen(false);
        }}
        onConfirm={handleConfirmDeleteCustomer}
        loading={deleteCustomer.isPending}
        title="Delete Customer"
        confirmLabel="Delete Customer"
        message={`Permanently delete "${customer.name}" (${customer.phone})? This action cannot be undone.`}
      />
    </div>
  );
}
