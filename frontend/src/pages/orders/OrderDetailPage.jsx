import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  ExternalLink,
  History,
  ImagePlus,
  Mail,
  MapPin,
  Package,
  Phone,
  Play,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  User,
  Wallet,
  Wrench,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import {
  useAddOrderReferenceImagesMutation,
  useDeleteOrderMutation,
  useOrderDetail,
  useOrderHistory,
  useOrderProductionHistory,
  useRemoveOrderReferenceImageMutation,
  useUpdateItemProductionMutation,
  useUpdateOrderMutation,
  useUpdateOrderStatusMutation,
} from '../../hooks/useOrders';
import {
  FULFILMENT_METHOD_OPTIONS,
  getSafeTrackingUrl,
  isOrderCurrentRevisionApproved,
  MAX_ITEM_REFERENCE_IMAGES,
  MAX_ORDER_REFERENCE_IMAGES,
  POST_DISPATCH_LOCKED_ORDER_STATUSES,
  toOrderDateInputValue,
} from '../../services/orderService';
import { formatDate, formatINR } from '../../utils/formatters';
import { ItemProductionControl } from '../../components/orders/ItemProductionControl';
import { OrderApprovalModal } from '../../components/orders/OrderApprovalModal';
import { OrderFulfilmentActionModal } from '../../components/orders/OrderFulfilmentActionModal';
import { OrderFinancePanel } from '../../components/finances/OrderFinancePanel';
import { EditPricingModal } from '../../components/finances/EditPricingModal';
import { ReferenceImageGallery } from '../../components/orders/ReferenceImageGallery';
import { ReferenceImageUploader } from '../../components/orders/ReferenceImageUploader';
import {
  DynamicTemplateRenderer,
  validateDynamicCustomizationValues,
} from '../../components/templates/DynamicTemplateRenderer';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  ErrorState,
  Input,
  Modal,
  ProgressBar,
  Select,
  Skeleton,
  StatusBadge,
  Tabs,
  Textarea,
} from '../../components/ui';

const CANCELLABLE_STATUSES = new Set([
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
  'READY_FOR_DELIVERY',
  'AWAITING_PICKUP',
]);

const STEP_SEQUENCE = [
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'READY', label: 'Ready / Pickup' },
  { key: 'HANDOVER', label: 'Dispatched / Picked Up' },
  { key: 'COMPLETED', label: 'Completed' },
];

const getProgressStepIndex = (status) => {
  switch (status) {
    case 'NEW':
      return -1;
    case 'CONFIRMED':
      return 0;
    case 'IN_PROGRESS':
      return 1;
    case 'READY_FOR_DELIVERY':
    case 'AWAITING_PICKUP':
      return 2;
    case 'DISPATCHED':
    case 'DELIVERED':
    case 'PICKED_UP':
      return 3;
    case 'COMPLETED':
      return 4;
    default:
      return -1;
  }
};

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

const getCustomerInitials = (name = '') => {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const formatCustomizationDisplayValue = (field, rawVal) => {
  if (rawVal === undefined || rawVal === null || rawVal === '') return '—';
  if (field?.type === 'checkbox') return rawVal ? 'Yes' : 'No';
  if (field?.type === 'date') return formatDate(rawVal);
  if (field?.type === 'number' && field?.unit) return `${rawVal} ${field.unit}`;
  return String(rawVal);
};

const templateFieldKey = (field) => field.label;

export function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const initialTabFromState = ['items', 'pricing', 'finances', 'history'].includes(
    location.state?.initialTab
  )
    ? location.state.initialTab
    : 'items';

  const { order, isLoading, isError, error, refetch } = useOrderDetail(id);
  const { history } = useOrderHistory(id, { enabled: Boolean(order) });
  const { productionHistoryData } = useOrderProductionHistory(id, {
    enabled: Boolean(order),
  });

  const updateOrderMutation = useUpdateOrderMutation(id);
  const updateStatusMutation = useUpdateOrderStatusMutation(id);
  const updateItemProductionMutation = useUpdateItemProductionMutation(id);
  const addImagesMutation = useAddOrderReferenceImagesMutation(id);
  const removeImageMutation = useRemoveOrderReferenceImageMutation(id);
  const deleteOrderMutation = useDeleteOrderMutation();

  const [activeTab, setActiveTab] = useState(initialTabFromState);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [updatingItemId, setUpdatingItemId] = useState(null);

  // Manual Customer Approval modal state (shared OrderApprovalModal)
  const [isApprovalOpen, setIsApprovalOpen] = useState(false);
  const [approvalDefaultDecision, setApprovalDefaultDecision] = useState('APPROVED');
  const [approvalContextMsg, setApprovalContextMsg] = useState('');

  // Shared Handover / Fulfilment / Pickup / Reopen modal mode
  const [handoverModal, setHandoverModal] = useState(null);
  const [isPricingModalOpen, setIsPricingModalOpen] = useState(false);

  // Add reference image modal state
  const [uploadModalTarget, setUploadModalTarget] = useState(null); // { scope: 'ORDER' } or { scope: 'ITEM', itemId, itemNumber, existingCount }
  const [pendingUploadImages, setPendingUploadImages] = useState([]);
  const [uploadReason, setUploadReason] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);

  // Remove reference image confirmation state
  const [imageToRemove, setImageToRemove] = useState(null);
  const [removeReason, setRemoveReason] = useState('');

  // Edit Order Modal state
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editNotes, setEditNotes] = useState('');
  const [editExpectedDate, setEditExpectedDate] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editItems, setEditItems] = useState([]);
  const [editItemErrors, setEditItemErrors] = useState({});

  const isTerminal =
    order?.status === 'COMPLETED' || order?.status === 'CANCELLED';
  const isPostDispatchLocked = POST_DISPATCH_LOCKED_ORDER_STATUSES.has(order?.status);

  const openEditModal = () => {
    if (!order) return;
    setEditNotes(order.notes || '');
    setEditExpectedDate(toOrderDateInputValue(order.expectedDeliveryDate));
    setEditReason('');
    setEditItemErrors({});
    setEditItems(
      (order.items || []).map((item) => ({
        id: item.id,
        itemNumber: item.itemNumber,
        quantity: String(item.quantity),
        unitPrice:
          item.unitPrice !== null && item.unitPrice !== undefined
            ? String(item.unitPrice)
            : '',
        itemNotes: item.itemNotes || '',
        customizationValues: { ...(item.customizationValues || {}) },
      }))
    );
    setIsEditOpen(true);
  };

  const handleSaveOrderEdits = async (e) => {
    e.preventDefault();
    if (!order || updateOrderMutation.isPending) return;

    const templateFields = order.templateSnapshot?.fields || [];
    const payload = {
      expectedRevisionNumber: order.revisionNumber,
      notes: editNotes,
      ...(editReason.trim() ? { reason: editReason.trim() } : {}),
    };

    if (!isPostDispatchLocked) {
      payload.expectedDeliveryDate = editExpectedDate || null;

      const errorsMap = {};
      const nextItemsPayload = [];
      for (let i = 0; i < editItems.length; i += 1) {
        const it = editItems[i];
        const qty = Number(it.quantity);
        if (!Number.isInteger(qty) || qty <= 0) {
          toast.error(`Item #${i + 1} quantity must be a positive integer.`);
          return;
        }
        const customErrs = validateDynamicCustomizationValues(
          templateFields,
          it.customizationValues,
          templateFieldKey
        );
        if (Object.keys(customErrs).length > 0) {
          errorsMap[it.id] = customErrs;
        }

        const cleaned = {};
        for (const f of templateFields) {
          const val = it.customizationValues[f.label];
          if (f.type === 'checkbox') {
            if (typeof val === 'boolean') cleaned[f.label] = val;
          } else if (val !== undefined && val !== null && String(val).trim() !== '') {
            cleaned[f.label] = f.type === 'number' ? Number(val) : String(val).trim();
          }
        }

        nextItemsPayload.push({
          id: it.id,
          quantity: qty,
          ...(it.unitPrice !== '' ? { unitPrice: Number(it.unitPrice) } : {}),
          itemNotes: it.itemNotes,
          customizationValues: cleaned,
        });
      }

      if (Object.keys(errorsMap).length > 0) {
        setEditItemErrors(errorsMap);
        toast.error('Please fill all required customization fields.');
        return;
      }
      payload.items = nextItemsPayload;
    }

    try {
      await updateOrderMutation.mutateAsync(payload);
      toast.success('Order updated successfully.');
      setIsEditOpen(false);
    } catch (err) {
      toast.error(err?.message || 'Unable to save order changes.');
    }
  };

  const handleOpenUploadModal = (target) => {
    setUploadModalTarget(target);
    setPendingUploadImages([]);
    setUploadReason('');
    setUploadProgress(0);
  };

  const handleCloseUploadModal = () => {
    pendingUploadImages.forEach((img) => {
      if (img.previewUrl) URL.revokeObjectURL(img.previewUrl);
    });
    setPendingUploadImages([]);
    setUploadModalTarget(null);
  };

  const handleSubmitUploadImages = async () => {
    if (!uploadModalTarget || pendingUploadImages.length === 0) return;
    try {
      await addImagesMutation.mutateAsync({
        scope: uploadModalTarget.scope,
        itemId: uploadModalTarget.itemId || null,
        images: pendingUploadImages,
        reason: uploadReason,
        onUploadProgress: setUploadProgress,
      });
      toast.success('Reference pictures attached.');
      handleCloseUploadModal();
    } catch (err) {
      setUploadProgress(0);
      toast.error(err?.message || 'Failed to upload reference pictures.');
    }
  };

  const handleConfirmRemoveImage = async () => {
    if (!imageToRemove) return;
    try {
      await removeImageMutation.mutateAsync({
        imageId: imageToRemove.id,
        reason: removeReason,
      });
      toast.success('Reference picture removed.');
      setImageToRemove(null);
      setRemoveReason('');
    } catch (err) {
      toast.error(err?.message || 'Unable to remove reference picture.');
    }
  };

  const handleConfirmCancelOrder = async () => {
    try {
      await updateStatusMutation.mutateAsync({
        status: 'CANCELLED',
        reason: 'Order cancelled by artisan owner',
      });
      toast.success(`Order ${order.orderNumber} cancelled.`);
      setShowCancelConfirm(false);
    } catch (err) {
      toast.error(err?.message || 'Unable to cancel order.');
    }
  };

  const handleConfirmDeleteOrder = async () => {
    try {
      await deleteOrderMutation.mutateAsync(order.id);
      toast.success(`Order ${order.orderNumber} deleted.`);
      navigate(ROUTES.ORDERS);
    } catch (err) {
      toast.error(err?.message || 'Unable to delete order.');
    }
  };

  const openApprovalModal = (defaultDecision = 'APPROVED', contextMsg = '') => {
    setApprovalDefaultDecision(defaultDecision);
    setApprovalContextMsg(contextMsg);
    setIsApprovalOpen(true);
  };

  const handleDirectStatusTransition = async (nextStatus, successMsg) => {
    if (!order || updateStatusMutation.isPending) return;
    try {
      await updateStatusMutation.mutateAsync({ status: nextStatus });
      toast.success(successMsg || `Order moved to ${nextStatus.replace(/_/g, ' ')}.`);
    } catch (err) {
      toast.error(err?.message || 'Unable to update order status.');
    }
  };

  const handleUpdateItemProduction = async (itemId, payload) => {
    if (!order || updatingItemId) return;
    setUpdatingItemId(itemId);
    try {
      await updateItemProductionMutation.mutateAsync({ itemId, payload });
      toast.success('Item production progress updated.');
    } catch (err) {
      toast.error(err?.message || 'Unable to update item production.');
    } finally {
      setUpdatingItemId(null);
    }
  };

  const openHandoverModal = (type) => {
    if (!order) return;
    setHandoverModal(type);
  };

  const totalOrderPicturesCount = useMemo(() => {
    if (!order) return 0;
    return (
      (order.referenceImages?.length || 0) +
      (order.items || []).reduce(
        (sum, item) => sum + (item.referenceImages?.length || 0),
        0
      )
    );
  }, [order]);

  if (isLoading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-12 w-full rounded-2xl" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Skeleton className="h-48 rounded-2xl" />
          <Skeleton className="h-48 rounded-2xl" />
        </div>
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  if (isError || !order) {
    return (
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card">
        <ErrorState
          title="Order not found"
          message={
            error?.message ||
            'This custom order could not be loaded or does not exist.'
          }
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  const activeStepIdx = getProgressStepIndex(order.status);
  const progressPct = order.productionSummary?.productionProgressPercentage ?? 0;
  const totalOrderedQty = order.productionSummary?.totalOrderedQuantity ?? 0;
  const totalCompletedQty = order.productionSummary?.totalCompletedQuantity ?? 0;
  const remainingQty = Math.max(0, totalOrderedQty - totalCompletedQty);
  const allItemsProduced =
    order.productionSummary?.productionStatus === 'COMPLETED';
  const currentCustomerRev =
    order.customerRevisionNumber ?? order.revisionNumber ?? 1;
  const approvedCustomerRev =
    order.approvedCustomerRevisionNumber ?? order.approvedRevisionNumber;
  const isCurrentRevisionApproved =
    order.approvalStatus === 'APPROVED' &&
    approvedCustomerRev === currentCustomerRev;
  const canUpdateItemProduction =
    order.status === 'IN_PROGRESS' && isCurrentRevisionApproved;
  const productionLockMessage =
    order.status !== 'IN_PROGRESS'
      ? order.status === 'NEW' || order.status === 'CONFIRMED'
        ? 'Start production before updating item progress'
        : order.status === 'CANCELLED'
          ? 'Order cancelled'
          : 'Production complete / locked for current stage'
      : !isCurrentRevisionApproved
        ? `Approve Revision v${currentCustomerRev} before updating production`
        : '';

  const fulfilmentLabel =
    FULFILMENT_METHOD_OPTIONS.find((m) => m.value === order.fulfilment?.method)
      ?.label ||
    (order.fulfilment?.method ? order.fulfilment.method : 'Not specified yet');
  const modificationEntries =
    history?.modificationHistory || order.modificationHistory || [];
  const productionHistoryEntries =
    productionHistoryData?.productionHistory || order.productionHistory || [];
  const approvalHistoryEntries = order.approvalHistory || [];

  const tabItems = [
    {
      key: 'items',
      label: `Items & References (${order.items?.length || 0})`,
      icon: <Package className="h-4 w-4" />,
    },
    {
      key: 'pricing',
      label: 'Pricing & Fulfilment',
      icon: <ShoppingBag className="h-4 w-4" />,
    },
    {
      key: 'finances',
      label: `Payments & Expenses (${(order.payments?.length || 0) + (order.expenses?.length || 0)})`,
      icon: <Wallet className="h-4 w-4" />,
    },
    {
      key: 'history',
      label: `History (${modificationEntries.length + productionHistoryEntries.length + approvalHistoryEntries.length})`,
      icon: <History className="h-4 w-4" />,
    },
  ];

  return (
    <div className="space-y-5 pb-6 min-w-0 max-w-full overflow-x-hidden">
      {/* Top Action Header */}
      <div className="bg-brand-card rounded-2xl border border-brand-border shadow-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0 overflow-hidden">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => navigate(ROUTES.ORDERS)}
            >
              Orders
            </Button>
            <h1 className="text-lg sm:text-xl font-bold text-brand-primary tracking-tight break-all">
              {order.orderNumber}
            </h1>
            <StatusBadge status={order.status} size="md" />
            <StatusBadge status={order.approvalStatus} size="sm" />
            <span className="inline-flex items-center rounded-full bg-brand-bg border border-brand-border px-2.5 py-0.5 text-xs font-medium text-brand-secondary">
              Rev v{order.revisionNumber || 1}
            </span>
          </div>
          <p className="text-xs text-brand-secondary pl-1">
            Created on {formatDate(order.createdAt)} •{' '}
            {totalOrderPicturesCount} reference{' '}
            {totalOrderPicturesCount === 1 ? 'picture' : 'pictures'} attached
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isTerminal && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Edit3 className="h-4 w-4" />}
              onClick={openEditModal}
            >
              Edit Order
            </Button>
          )}
          {CANCELLABLE_STATUSES.has(order.status) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<XCircle className="h-4 w-4 text-brand-coral-text" />}
              onClick={() => setShowCancelConfirm(true)}
            >
              Cancel Order
            </Button>
          )}
          {canPermanentlyDeleteOrder(order) && (
            <Button
              type="button"
              variant="danger"
              size="sm"
              leftIcon={<Trash2 className="h-4 w-4" />}
              onClick={() => setShowDeleteConfirm(true)}
            >
              Delete Order
            </Button>
          )}
        </div>
      </div>

      {/* Reference Screen 7 Top 2-Card Summary Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
        {/* Customer Details Card */}
        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <User className="h-4 w-4 text-brand-teal" />
                Customer Details
              </CardTitle>
              <Link
                to={`/customers/${order.customerId}`}
                className="text-xs font-semibold text-brand-teal hover:underline"
              >
                View Customer
              </Link>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="h-12 w-12 rounded-full bg-brand-mint text-brand-teal-hover font-bold text-base flex items-center justify-center shrink-0 border border-[#B9DED6]">
                {getCustomerInitials(order.customerSnapshot?.name)}
              </div>
              <div className="min-w-0">
                <p className="text-base font-semibold text-brand-primary truncate">
                  {order.customerSnapshot?.name || 'Customer'}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-secondary mt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5 text-brand-teal" />
                    {order.customerSnapshot?.phone || '—'}
                  </span>
                  {order.customerSnapshot?.email && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5 text-brand-teal" />
                      {order.customerSnapshot.email}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-brand-bg/65 border border-brand-border/80 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-brand-primary flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-brand-teal" />
                {order.fulfilment?.method === 'CUSTOMER_PICKUP'
                  ? 'Customer Pickup Order'
                  : `Delivery Address (${order.deliveryAddress?.label || 'Address'})`}
              </p>
              {order.deliveryAddress ? (
                <p className="text-brand-secondary leading-relaxed">
                  {order.deliveryAddress.recipientName
                    ? `${order.deliveryAddress.recipientName} — `
                    : ''}
                  {order.deliveryAddress.addressLine1}
                  {order.deliveryAddress.addressLine2
                    ? `, ${order.deliveryAddress.addressLine2}`
                    : ''}
                  , {order.deliveryAddress.city}, {order.deliveryAddress.state}{' '}
                  {order.deliveryAddress.postalCode},{' '}
                  {order.deliveryAddress.country}
                </p>
              ) : (
                <p className="text-brand-secondary">
                  No shipping address required for studio pickup.
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Order Summary Card */}
        <Card className="min-w-0 overflow-hidden">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-brand-teal" />
              Order Summary
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 pb-2.5 border-b border-brand-border/70">
              <span className="text-brand-secondary shrink-0">Product Template</span>
              <span className="font-semibold text-brand-primary sm:text-right break-words min-w-0">
                {order.templateSnapshot?.templateName} (
                {order.templateSnapshot?.category})
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="text-brand-secondary shrink-0">Fulfilment Method</span>
              <span className="font-medium text-brand-primary">{fulfilmentLabel}</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="text-brand-secondary flex items-center gap-1 shrink-0">
                <Calendar className="h-3.5 w-3.5" />
                Expected Deadline
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-brand-primary">
                  {order.expectedDeliveryDate
                    ? formatDate(order.expectedDeliveryDate)
                    : 'No deadline set'}
                </span>
                {order.deadlineSummary?.deadlineStatus &&
                  order.deadlineSummary.deadlineStatus !== 'NO_DEADLINE' && (
                    <StatusBadge
                      status={order.deadlineSummary.deadlineStatus}
                      size="sm"
                      dot={false}
                    />
                  )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-brand-secondary">Payment Status</span>
              <StatusBadge
                status={
                  order.financeSummary?.paymentSummary?.paymentStatus || 'UNPRICED'
                }
                size="sm"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-brand-border/70">
              <span className="text-sm font-semibold text-brand-primary">
                Order Total
              </span>
              <span className="text-lg font-bold text-brand-teal">
                {order.pricing?.finalOrderAmount !== null &&
                order.pricing?.finalOrderAmount !== undefined
                  ? formatINR(order.pricing.finalOrderAmount)
                  : 'Pricing Pending'}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Visual Production Progress & Lifecycle Controls Card */}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Production Progress & Lifecycle</CardTitle>
              <CardDescription>
                Current stage, manual customer approval gate, and unit completion status.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {order.expectedDeliveryDate && (
                <span className="text-xs text-brand-secondary">
                  Due: <strong className="text-brand-primary">{formatDate(order.expectedDeliveryDate)}</strong>
                </span>
              )}
              {order.deadlineSummary?.deadlineStatus &&
                order.deadlineSummary.deadlineStatus !== 'NO_DEADLINE' && (
                  <StatusBadge
                    status={order.deadlineSummary.deadlineStatus}
                    size="sm"
                    dot={false}
                  />
                )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Overall Order Progress Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-brand-border bg-brand-bg/45 px-3.5 py-2.5">
              <p className="text-[11px] text-brand-secondary">Total Ordered</p>
              <p className="text-base font-bold text-brand-primary tabular-nums">
                {totalOrderedQty}
              </p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-bg/45 px-3.5 py-2.5">
              <p className="text-[11px] text-brand-secondary">Completed Units</p>
              <p className="text-base font-bold text-brand-teal tabular-nums">
                {totalCompletedQty}
              </p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-bg/45 px-3.5 py-2.5">
              <p className="text-[11px] text-brand-secondary">Remaining Units</p>
              <p className="text-base font-bold text-brand-primary tabular-nums">
                {remainingQty}
              </p>
            </div>
            <div className="rounded-xl border border-brand-border bg-brand-bg/45 px-3.5 py-2.5">
              <p className="text-[11px] text-brand-secondary">Overall Completion</p>
              <p className="text-base font-bold text-brand-teal tabular-nums">
                {progressPct}%
              </p>
            </div>
          </div>

          {order.status === 'CANCELLED' ? (
            <div className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-4 py-3 text-xs text-semantic-error flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                This order was cancelled
                {order.cancelledAt ? ` on ${formatDate(order.cancelledAt)}` : ''}.
              </span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {STEP_SEQUENCE.map((step, idx) => {
                  const completed = activeStepIdx >= idx;
                  const current = activeStepIdx === idx;
                  return (
                    <div
                      key={step.key}
                      className={`rounded-xl border px-3 py-2.5 flex items-center gap-2.5 transition-colors ${
                        completed
                          ? 'border-brand-teal/40 bg-brand-mint/35 text-brand-primary'
                          : 'border-brand-border bg-brand-bg/50 text-brand-secondary'
                      }`}
                    >
                      <span
                        className={`h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                          completed
                            ? 'bg-brand-teal text-white'
                            : 'bg-white border border-brand-border text-brand-secondary'
                        }`}
                      >
                        {completed && !current ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                      </span>
                      <span className="text-xs font-semibold leading-tight">
                        {step.label}
                      </span>
                    </div>
                  );
                })}
              </div>
              <ProgressBar value={progressPct} showPercentage={false} size="sm" tone="teal" />

              {/* Customer Approval Notice when current revision is pending/rejected */}
              {!isTerminal && !isCurrentRevisionApproved && (
                <div
                  role="status"
                  className="rounded-xl border border-[#F5D6A7] bg-semantic-warning-bg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#9A5409]"
                >
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">
                        Customer approval required for Revision v{currentCustomerRev}
                      </p>
                      <p className="mt-0.5">
                        Record manual customer confirmation via WhatsApp, Instagram, phone,
                        or in person before confirming the order or updating production.
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    leftIcon={<ClipboardCheck className="h-4 w-4" />}
                    onClick={() => openApprovalModal('APPROVED')}
                  >
                    Record Customer Approval
                  </Button>
                </div>
              )}

              {/* Contextual Lifecycle Controls */}
              {!isTerminal && (
                <div className="rounded-xl border border-brand-border bg-[#F7FBFA] p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-brand-secondary space-y-0.5">
                    <p className="font-semibold text-brand-primary flex items-center gap-1.5">
                      <Wrench className="h-3.5 w-3.5 text-brand-teal" />
                      Order Lifecycle Actions
                    </p>
                    {order.status === 'NEW' && (
                      <p>
                        {isCurrentRevisionApproved
                          ? 'Customer approved current revision. Confirm order to prepare for production.'
                          : `Record customer approval for Rev v${currentCustomerRev} before confirming.`}
                      </p>
                    )}
                    {order.status === 'CONFIRMED' && (
                      <p>Order is confirmed. Start production when crafting begins.</p>
                    )}
                    {order.status === 'IN_PROGRESS' && (
                      <p>
                        {allItemsProduced
                          ? 'All ordered items are complete! Ready to move to delivery/pickup.'
                          : `Update item progress below (${remainingQty} unit${remainingQty === 1 ? '' : 's'} remaining before marking Ready).`}
                      </p>
                    )}
                    {order.status === 'READY_FOR_DELIVERY' && (
                      <p>
                        All production complete. Proceed with{' '}
                        {order.fulfilment?.method === 'CUSTOMER_PICKUP'
                          ? 'customer pickup notification'
                          : 'dispatch handover'}.
                      </p>
                    )}
                    {order.status === 'DISPATCHED' && (
                      <p>Order is in transit. Mark Delivered once handed over to customer.</p>
                    )}
                    {order.status === 'AWAITING_PICKUP' && (
                      <p>Waiting for customer pickup at {order.fulfilment?.pickupLocation || 'studio'}.</p>
                    )}
                    {(order.status === 'DELIVERED' || order.status === 'PICKED_UP') && (
                      <p>Handover recorded. Complete the order to close this lifecycle.</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isCurrentRevisionApproved && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        leftIcon={<ClipboardCheck className="h-4 w-4 text-brand-teal" />}
                        onClick={() => openApprovalModal('APPROVED')}
                      >
                        Approval History / Update
                      </Button>
                    )}

                    {order.status === 'NEW' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={!isCurrentRevisionApproved || updateStatusMutation.isPending}
                        loading={updateStatusMutation.isPending}
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                        onClick={() =>
                          void handleDirectStatusTransition(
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
                        disabled={!isCurrentRevisionApproved || updateStatusMutation.isPending}
                        loading={updateStatusMutation.isPending}
                        leftIcon={<Play className="h-4 w-4" />}
                        onClick={() =>
                          void handleDirectStatusTransition(
                            'IN_PROGRESS',
                            `Production started for ${order.orderNumber}.`
                          )
                        }
                      >
                        Start Production
                      </Button>
                    )}

                    {order.status === 'IN_PROGRESS' && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={
                          !allItemsProduced ||
                          !isCurrentRevisionApproved ||
                          updateStatusMutation.isPending
                        }
                        loading={updateStatusMutation.isPending}
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                        onClick={() =>
                          void handleDirectStatusTransition(
                            'READY_FOR_DELIVERY',
                            `${order.orderNumber} marked Ready for Delivery.`
                          )
                        }
                      >
                        Mark Ready for Delivery
                      </Button>
                    )}

                    {order.status === 'READY_FOR_DELIVERY' && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                          onClick={() => openHandoverModal('REOPEN')}
                        >
                          Reopen Production
                        </Button>
                        {(!order.fulfilment?.method ||
                          order.fulfilment?.method === 'CUSTOMER_PICKUP') && (
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              order.fulfilment?.method === 'CUSTOMER_PICKUP'
                                ? 'primary'
                                : 'secondary'
                            }
                            leftIcon={<MapPin className="h-4 w-4" />}
                            onClick={() => openHandoverModal('AWAITING_PICKUP')}
                          >
                            Mark Awaiting Pickup
                          </Button>
                        )}
                        {(!order.fulfilment?.method ||
                          order.fulfilment?.method === 'COURIER' ||
                          order.fulfilment?.method === 'LOCAL_DELIVERY') && (
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            leftIcon={<Truck className="h-4 w-4" />}
                            onClick={() => openHandoverModal('DISPATCHED')}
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
                        onClick={() => openHandoverModal('DELIVERED')}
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
                          onClick={() => openHandoverModal('WITHDRAW_PICKUP')}
                        >
                          Withdraw Pickup
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          leftIcon={<CheckCircle2 className="h-4 w-4" />}
                          onClick={() => openHandoverModal('PICKED_UP')}
                        >
                          Mark Picked Up
                        </Button>
                      </>
                    )}

                    {(order.status === 'DELIVERED' || order.status === 'PICKED_UP') && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        loading={updateStatusMutation.isPending}
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                        onClick={() =>
                          void handleDirectStatusTransition(
                            'COMPLETED',
                            `Order ${order.orderNumber} completed!`
                          )
                        }
                      >
                        Complete Order
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Tabs Section */}
      <Tabs tabs={tabItems} activeTab={activeTab} onChange={setActiveTab} />

      {/* Tab 1: Items + Reference Galleries */}
      {activeTab === 'items' && (
        <div className="space-y-5">
          {/* Order-Level Reference Pictures Section */}
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>Order-Level Reference Pictures</CardTitle>
                  <CardDescription>
                    General visual inspiration, palettes, or customer mockups for this order (
                    {order.referenceImages?.length || 0} / {MAX_ORDER_REFERENCE_IMAGES}).
                  </CardDescription>
                </div>
                {!isPostDispatchLocked &&
                  (order.referenceImages?.length || 0) < MAX_ORDER_REFERENCE_IMAGES && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      leftIcon={<ImagePlus className="h-4 w-4" />}
                      onClick={() =>
                        handleOpenUploadModal({
                          scope: 'ORDER',
                          existingCount: order.referenceImages?.length || 0,
                        })
                      }
                    >
                      Add Order Pictures
                    </Button>
                  )}
              </div>
            </CardHeader>
            <CardContent>
              <ReferenceImageGallery
                images={order.referenceImages || []}
                emptyText="No order-level reference pictures attached."
                canRemove={!isPostDispatchLocked}
                isRemovingId={
                  removeImageMutation.isPending ? imageToRemove?.id : null
                }
                onRequestRemove={(img) => {
                  setImageToRemove(img);
                  setRemoveReason('');
                }}
              />
            </CardContent>
          </Card>

          {/* Items Table / Cards with Customizations & Per-Item Reference Galleries */}
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle>Order Items ({order.items?.length || 0})</CardTitle>
              <CardDescription>
                Captured customization specifications and per-item reference photos preserved
                from {order.templateSnapshot?.templateName}.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(order.items || []).map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-brand-border bg-brand-bg/40 p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-brand-border/70">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="h-6 w-6 rounded-full bg-brand-teal text-white text-xs font-bold flex items-center justify-center">
                          {item.itemNumber || idx + 1}
                        </span>
                        <h3 className="text-sm font-semibold text-brand-primary">
                          Item #{item.itemNumber || idx + 1} — Qty: {item.quantity}
                        </h3>
                        <StatusBadge status={item.productionStatus || 'NOT_STARTED'} size="sm" />
                      </div>
                      {item.itemNotes && (
                        <p className="text-xs text-brand-secondary pl-8">
                          Note: {item.itemNotes}
                        </p>
                      )}
                    </div>

                    <div className="text-right text-xs">
                      <p className="text-brand-secondary">
                        Unit:{' '}
                        <strong className="text-brand-primary">
                          {item.unitPrice !== null && item.unitPrice !== undefined
                            ? formatINR(item.unitPrice)
                            : 'Pending'}
                        </strong>
                      </p>
                      <p className="text-sm font-bold text-brand-teal mt-0.5">
                        {item.itemTotal !== null && item.itemTotal !== undefined
                          ? formatINR(item.itemTotal)
                          : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Customization Key-Value Grid */}
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-secondary mb-2">
                      Customization Specifications
                    </p>
                    {(order.templateSnapshot?.fields || []).length === 0 ? (
                      <p className="text-xs text-brand-secondary">
                        No template customization fields recorded.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {order.templateSnapshot.fields.map((field) => (
                          <div
                            key={field.label}
                            className="rounded-xl bg-white border border-brand-border/80 px-3 py-2"
                          >
                            <p className="text-[11px] text-brand-secondary">{field.label}</p>
                            <p className="text-xs font-semibold text-brand-primary mt-0.5 break-words">
                              {formatCustomizationDisplayValue(
                                field,
                                item.customizationValues?.[field.label]
                              )}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Item-Level Production Tracking Section */}
                  <ItemProductionControl
                    item={item}
                    productName={order.templateSnapshot?.templateName || 'Custom Item'}
                    canUpdate={canUpdateItemProduction}
                    lockMessage={productionLockMessage}
                    isUpdating={updatingItemId === item.id}
                    onUpdateProgress={handleUpdateItemProduction}
                  />

                  {/* Per-Item Reference Pictures Section */}
                  <div className="space-y-2.5 pt-2 border-t border-brand-border/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-brand-primary">
                        Item #{item.itemNumber || idx + 1} Reference Pictures (
                        {item.referenceImages?.length || 0} / {MAX_ITEM_REFERENCE_IMAGES})
                      </p>
                      {!isPostDispatchLocked &&
                        (item.referenceImages?.length || 0) < MAX_ITEM_REFERENCE_IMAGES && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            leftIcon={<ImagePlus className="h-3.5 w-3.5 text-brand-teal" />}
                            onClick={() =>
                              handleOpenUploadModal({
                                scope: 'ITEM',
                                itemId: item.id,
                                itemNumber: item.itemNumber || idx + 1,
                                existingCount: item.referenceImages?.length || 0,
                              })
                            }
                          >
                            Add Item Pictures
                          </Button>
                        )}
                    </div>
                    <ReferenceImageGallery
                      compact
                      images={item.referenceImages || []}
                      emptyText="No item-specific reference pictures attached."
                      canRemove={!isPostDispatchLocked}
                      isRemovingId={
                        removeImageMutation.isPending ? imageToRemove?.id : null
                      }
                      onRequestRemove={(img) => {
                        setImageToRemove(img);
                        setRemoveReason('');
                      }}
                    />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 2: Pricing & Fulfilment */}
      {activeTab === 'pricing' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card>
            <CardHeader
              action={
                order.status !== 'CANCELLED' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsPricingModalOpen(true)}
                  >
                    Edit Pricing
                  </Button>
                )
              }
            >
              <CardTitle>Pricing Breakdown</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between text-xs">
                <span className="text-brand-secondary">Pricing Status</span>
                <StatusBadge
                  status={order.pricing?.pricingStatus || 'UNPRICED'}
                  size="sm"
                />
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-brand-secondary">Items Subtotal</span>
                <span className="font-medium text-brand-primary">
                  {order.pricing?.subtotal !== null &&
                  order.pricing?.subtotal !== undefined
                    ? formatINR(order.pricing.subtotal)
                    : 'Pending'}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-brand-secondary">Delivery Charges</span>
                <span className="font-medium text-brand-primary">
                  {formatINR(order.pricing?.deliveryCharges ?? 0)}
                </span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-brand-secondary">Discount</span>
                <span className="font-medium text-brand-coral-text">
                  -{formatINR(order.pricing?.discount ?? 0)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-brand-border font-bold text-brand-primary">
                <span>Final Order Amount</span>
                <span className="text-brand-teal">
                  {order.pricing?.finalOrderAmount !== null &&
                  order.pricing?.finalOrderAmount !== undefined
                    ? formatINR(order.pricing.finalOrderAmount)
                    : 'Pending'}
                </span>
              </div>
              {order.pricing?.financialNotes && (
                <p className="text-xs text-brand-secondary pt-2 border-t border-brand-border/60">
                  <strong>Financial Notes:</strong> {order.pricing.financialNotes}
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="min-w-0 overflow-hidden">
            <CardHeader
              action={
                !isTerminal && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => openHandoverModal('FULFILMENT')}
                  >
                    Edit Fulfilment
                  </Button>
                )
              }
            >
              <CardTitle>Fulfilment & Order Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-brand-secondary">Method</span>
                <span className="font-semibold text-brand-primary">
                  {fulfilmentLabel}
                </span>
              </div>
              {order.fulfilment?.courierName && (
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Courier</span>
                  <span className="text-brand-primary">{order.fulfilment.courierName}</span>
                </div>
              )}
              {order.fulfilment?.trackingNumber && (
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Tracking #</span>
                  <span className="text-brand-primary">
                    {order.fulfilment.trackingNumber}
                  </span>
                </div>
              )}
              {getSafeTrackingUrl(order.fulfilment?.trackingUrl) && (
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Tracking Link</span>
                  <a
                    href={getSafeTrackingUrl(order.fulfilment.trackingUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-brand-teal hover:underline"
                  >
                    <span>Track Shipment</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              )}
              {order.fulfilment?.pickupLocation && (
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Pickup Location</span>
                  <span className="text-brand-primary">
                    {order.fulfilment.pickupLocation}
                  </span>
                </div>
              )}
              {order.fulfilment?.scheduledPickupDate && (
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Scheduled Pickup</span>
                  <span className="text-brand-primary">
                    {formatDate(order.fulfilment.scheduledPickupDate)}
                  </span>
                </div>
              )}
              {order.fulfilment?.receivedBy && (
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Received By</span>
                  <span className="text-brand-primary">
                    {order.fulfilment.receivedBy}
                  </span>
                </div>
              )}
              {order.fulfilment?.fulfilmentNotes && (
                <div className="flex justify-between gap-2">
                  <span className="text-brand-secondary shrink-0">Fulfilment Notes</span>
                  <span className="text-brand-primary text-right">
                    {order.fulfilment.fulfilmentNotes}
                  </span>
                </div>
              )}
              <div className="pt-2 border-t border-brand-border/60">
                <p className="font-semibold text-brand-primary mb-1">Studio Notes</p>
                <p className="text-brand-secondary leading-relaxed">
                  {order.notes || 'No internal studio notes recorded.'}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 3: Payments & Expenses */}
      {activeTab === 'finances' && (
        <OrderFinancePanel
          order={order}
          onRequiresApproval={(_, msg) => openApprovalModal('APPROVED', msg)}
        />
      )}

      {/* Tab 4: Production, Approval & Modification History */}
      {activeTab === 'history' && (
        <div className="space-y-5">
          {/* Production Progress History */}
          <Card>
            <CardHeader>
              <CardTitle>Production History ({productionHistoryEntries.length})</CardTitle>
              <CardDescription>
                Item-level unit completion logs and design reset records.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {productionHistoryEntries.length === 0 ? (
                <p className="text-xs text-brand-secondary py-2">
                  No production updates recorded yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {[...productionHistoryEntries].reverse().map((evt, idx) => {
                    const matchedItem = (order.items || []).find(
                      (it) => String(it.id) === String(evt.itemId)
                    );
                    return (
                      <div
                        key={evt.id || idx}
                        className="rounded-xl border border-brand-border bg-brand-bg/50 p-3 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-brand-primary">
                            Item #{matchedItem?.itemNumber || '?'} — Completed units:{' '}
                            {evt.previousCompletedQuantity} → {evt.updatedCompletedQuantity}
                          </span>
                          <span className="text-brand-secondary">
                            {formatDate(evt.updatedAt)}
                          </span>
                        </div>
                        {evt.notes && (
                          <p className="text-brand-secondary">Notes: {evt.notes}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Customer Approval History */}
          <Card>
            <CardHeader>
              <CardTitle>Customer Approval History ({approvalHistoryEntries.length})</CardTitle>
              <CardDescription>
                Manual customer confirmations and rejections logged with revision tracking.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {approvalHistoryEntries.length === 0 ? (
                <p className="text-xs text-brand-secondary py-2">
                  No approval decisions recorded yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {[...approvalHistoryEntries].reverse().map((evt, idx) => (
                    <div
                      key={evt.id || idx}
                      className="rounded-xl border border-brand-border bg-brand-bg/50 p-3 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-brand-primary">
                          {evt.decision} via {evt.channel} (Rev v{evt.revisionNumber})
                        </span>
                        <span className="text-brand-secondary">
                          {formatDate(evt.decidedAt)}
                        </span>
                      </div>
                      {evt.notes && (
                        <p className="text-brand-secondary">Notes: {evt.notes}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Modification History */}
          <Card>
            <CardHeader>
              <CardTitle>Modification History ({modificationEntries.length})</CardTitle>
              <CardDescription>
                Customer-facing changes increment revision numbers and preserve history safely.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {modificationEntries.length === 0 ? (
                <p className="text-xs text-brand-secondary py-2">
                  No post-creation modifications have been recorded on this order yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {[...modificationEntries].reverse().map((entry) => (
                    <div
                      key={entry.id || entry.revisionNumber}
                      className="rounded-xl border border-brand-border bg-brand-bg/50 p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-brand-primary">
                          Revision v{entry.revisionNumber} — Changed:{' '}
                          {(entry.changedFields || []).join(', ')}
                        </span>
                        <span className="text-brand-secondary">
                          {formatDate(entry.modifiedAt)}
                        </span>
                      </div>
                      {entry.reason && (
                        <p className="text-brand-secondary">Reason: {entry.reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Add Reference Images Modal */}
      <Modal
        isOpen={Boolean(uploadModalTarget)}
        onClose={handleCloseUploadModal}
        title={
          uploadModalTarget?.scope === 'ITEM'
            ? `Add Reference Pictures — Item #${uploadModalTarget.itemNumber}`
            : 'Add Order-Level Reference Pictures'
        }
        size="lg"
      >
        <div className="space-y-4">
          <ReferenceImageUploader
            images={pendingUploadImages}
            existingCount={uploadModalTarget?.existingCount || 0}
            maxImages={
              uploadModalTarget?.scope === 'ITEM'
                ? MAX_ITEM_REFERENCE_IMAGES
                : MAX_ORDER_REFERENCE_IMAGES
            }
            isUploading={addImagesMutation.isPending}
            uploadProgress={uploadProgress}
            onChange={setPendingUploadImages}
          />
          <Input
            label="Reason for adding pictures (Optional)"
            value={uploadReason}
            onChange={(e) => setUploadReason(e.target.value)}
            placeholder="e.g. Customer sent updated inspiration via WhatsApp"
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={handleCloseUploadModal}
              disabled={addImagesMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={addImagesMutation.isPending}
              disabled={pendingUploadImages.length === 0 || addImagesMutation.isPending}
              onClick={() => void handleSubmitUploadImages()}
            >
              Upload Pictures ({pendingUploadImages.length})
            </Button>
          </div>
        </div>
      </Modal>

      {/* Edit Order Details Modal */}
      <Modal
        isOpen={isEditOpen}
        onClose={() => setIsEditOpen(false)}
        title={`Edit Order ${order.orderNumber}`}
        size="xl"
      >
        <form onSubmit={handleSaveOrderEdits} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!isPostDispatchLocked && (
              <Input
                label="Expected Delivery / Pickup Date"
                type="date"
                value={editExpectedDate}
                onChange={(e) => setEditExpectedDate(e.target.value)}
              />
            )}
            <Input
              label="Modification Reason (Optional)"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder="e.g. Customer updated glaze finish"
            />
          </div>

          <Textarea
            label="Studio Order Notes"
            rows={2}
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
          />

          {!isPostDispatchLocked && (
            <div className="space-y-3 max-h-[45vh] overflow-y-auto pr-1">
              {editItems.map((it, idx) => (
                <div
                  key={it.id}
                  className="rounded-xl border border-brand-border bg-brand-bg/45 p-3.5 space-y-3"
                >
                  <p className="text-xs font-semibold text-brand-primary">
                    Item #{it.itemNumber || idx + 1}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Input
                      label="Quantity"
                      type="number"
                      min="1"
                      step="1"
                      value={it.quantity}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((row) =>
                            row.id === it.id ? { ...row, quantity: e.target.value } : row
                          )
                        )
                      }
                    />
                    <Input
                      label="Unit Price (INR)"
                      type="number"
                      min="0"
                      step="0.01"
                      value={it.unitPrice}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((row) =>
                            row.id === it.id ? { ...row, unitPrice: e.target.value } : row
                          )
                        )
                      }
                    />
                    <Input
                      label="Item Notes"
                      value={it.itemNotes}
                      onChange={(e) =>
                        setEditItems((prev) =>
                          prev.map((row) =>
                            row.id === it.id ? { ...row, itemNotes: e.target.value } : row
                          )
                        )
                      }
                    />
                  </div>
                  <DynamicTemplateRenderer
                    fields={order.templateSnapshot?.fields || []}
                    values={it.customizationValues}
                    errors={editItemErrors[it.id] || {}}
                    getFieldKey={templateFieldKey}
                    idPrefix={`edit-item-${idx}`}
                    onChange={(fieldKey, nextVal) =>
                      setEditItems((prev) =>
                        prev.map((row) =>
                          row.id === it.id
                            ? {
                                ...row,
                                customizationValues: {
                                  ...row.customizationValues,
                                  [fieldKey]: nextVal,
                                },
                              }
                            : row
                        )
                      )
                    }
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-brand-border">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsEditOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={updateOrderMutation.isPending}
            >
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Remove Image Confirmation */}
      <Modal
        isOpen={Boolean(imageToRemove)}
        onClose={() => setImageToRemove(null)}
        title="Remove Reference Picture?"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-brand-secondary">
            Remove <strong>{imageToRemove?.originalFilename}</strong> from this order?
            This deletes the stored image file permanently.
          </p>
          <Input
            label="Reason (Optional)"
            value={removeReason}
            onChange={(e) => setRemoveReason(e.target.value)}
            placeholder="e.g. Superseded by newer design"
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setImageToRemove(null)}
            >
              Keep Image
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={removeImageMutation.isPending}
              onClick={() => void handleConfirmRemoveImage()}
            >
              Remove
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmationDialog
        isOpen={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        onConfirm={() => void handleConfirmCancelOrder()}
        title="Cancel Custom Order?"
        message={`Mark ${order.orderNumber} as cancelled? Cancelled orders preserve their historical snapshots and reference pictures.`}
        confirmLabel="Cancel Order"
        variant="danger"
        loading={updateStatusMutation.isPending}
      />

      <ConfirmationDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={() => void handleConfirmDeleteOrder()}
        title="Delete Order Permanently?"
        message={`Permanently delete unmodified order ${order.orderNumber} and its attached reference pictures?`}
        confirmLabel="Delete Order"
        variant="danger"
        loading={deleteOrderMutation.isPending}
      />

      {/* Shared Manual Customer Approval Modal */}
      <OrderApprovalModal
        isOpen={isApprovalOpen}
        onClose={() => {
          setIsApprovalOpen(false);
          setApprovalContextMsg('');
        }}
        order={order}
        defaultDecision={approvalDefaultDecision}
        contextMessage={approvalContextMsg}
      />

      {/* Shared Handover / Fulfilment / Pickup / Reopen Modal */}
      <OrderFulfilmentActionModal
        mode={handoverModal}
        order={order}
        onClose={() => setHandoverModal(null)}
        onRequiresApproval={(_, __, msg) => openApprovalModal('APPROVED', msg)}
      />

      {/* Shared Pricing Editor Modal */}
      <EditPricingModal
        isOpen={isPricingModalOpen}
        onClose={() => setIsPricingModalOpen(false)}
        order={order}
        onRequiresApproval={(_, msg) => openApprovalModal('APPROVED', msg)}
      />
    </div>
  );
}
