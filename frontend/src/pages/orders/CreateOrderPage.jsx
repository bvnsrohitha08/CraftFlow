import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { ROUTES } from '../../constants/routes';
import { useCustomersList } from '../../hooks/useCustomers';
import { useProductTemplatesList } from '../../hooks/useProductTemplates';
import { useCreateOrderMutation } from '../../hooks/useOrders';
import {
  isValidCustomerEmail,
  isValidCustomerPhone,
  isValidOptionalPhone,
} from '../../services/customerService';
import {
  FULFILMENT_METHOD_OPTIONS,
  MAX_ITEM_REFERENCE_IMAGES,
  MAX_ORDER_REFERENCE_IMAGES,
} from '../../services/orderService';
import { formatINR } from '../../utils/formatters';
import {
  DynamicTemplateRenderer,
  validateDynamicCustomizationValues,
} from '../../components/templates/DynamicTemplateRenderer';
import { CustomerSelector } from '../../components/orders/CustomerSelector';
import { ReferenceImageUploader } from '../../components/orders/ReferenceImageUploader';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Select,
  Skeleton,
  Textarea,
} from '../../components/ui';

const createEmptyItem = () => ({
  localId: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  quantity: '1',
  unitPrice: '',
  itemNotes: '',
  customizationValues: {},
  referenceImages: [],
});

const EMPTY_NEW_ADDRESS = {
  label: 'Home',
  recipientName: '',
  phone: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'India',
  saveAddress: true,
};

const EMPTY_NEW_CUSTOMER = {
  name: '',
  phone: '',
  email: '',
  whatsappNumber: '',
  instagramUsername: '',
  notes: '',
};

const createClientRequestKey = () =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `cf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const templateFieldKey = (field) => field.label;

export function CreateOrderPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialCustomerId = searchParams.get('customerId') || '';
  const initialTemplateId = searchParams.get('templateId') || '';

  const { customers, isLoading: isLoadingCustomers } = useCustomersList();
  const { templates, isLoading: isLoadingTemplates } = useProductTemplatesList();
  const createOrderMutation = useCreateOrderMutation();

  const activeTemplates = useMemo(
    () => templates.filter((t) => t.isActive),
    [templates]
  );

  const [customerMode, setCustomerMode] = useState('existing');
  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [newCustomer, setNewCustomer] = useState(EMPTY_NEW_CUSTOMER);
  const [customerFieldErrors, setCustomerFieldErrors] = useState({});
  const [productTemplateId, setProductTemplateId] = useState(initialTemplateId);
  const [fulfilmentMethod, setFulfilmentMethod] = useState('COURIER');
  const [pickupLocation, setPickupLocation] = useState('Studio Counter');
  const [scheduledPickupDate, setScheduledPickupDate] = useState('');
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [useNewAddress, setUseNewAddress] = useState(false);
  const [newAddress, setNewAddress] = useState(EMPTY_NEW_ADDRESS);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [notes, setNotes] = useState('');

  const [items, setItems] = useState([createEmptyItem()]);
  const [orderReferenceImages, setOrderReferenceImages] = useState([]);

  const [deliveryCharges, setDeliveryCharges] = useState('');
  const [discount, setDiscount] = useState('');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [financialNotes, setFinancialNotes] = useState('');

  const [formError, setFormError] = useState('');
  const [itemFieldErrors, setItemFieldErrors] = useState({});
  const [uploadProgress, setUploadProgress] = useState(0);
  const submitIdempotencyRef = useRef(null);

  const selectedCustomer = useMemo(
    () =>
      customerMode === 'existing'
        ? customers.find((c) => c.id === customerId) || null
        : null,
    [customers, customerId, customerMode]
  );

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === productTemplateId) || null,
    [templates, productTemplateId]
  );

  const inactivePreselectedWarning = Boolean(
    selectedTemplate && !selectedTemplate.isActive
  );

  // Clear stable retry idempotency key when core payload fields are edited
  useEffect(() => {
    submitIdempotencyRef.current = null;
  }, [
    customerMode,
    customerId,
    newCustomer,
    productTemplateId,
    fulfilmentMethod,
    selectedAddressId,
    useNewAddress,
    newAddress,
    expectedDeliveryDate,
    notes,
    items,
    orderReferenceImages,
    deliveryCharges,
    discount,
    paymentDueDate,
    financialNotes,
  ]);

  // Auto-select customer's default saved address when selecting an existing customer
  useEffect(() => {
    if (customerMode === 'new') {
      setSelectedAddressId('');
      setUseNewAddress(fulfilmentMethod !== 'CUSTOMER_PICKUP');
      return;
    }

    if (!selectedCustomer) {
      setSelectedAddressId('');
      setUseNewAddress(false);
      return;
    }

    const addresses = selectedCustomer.addresses || [];
    if (addresses.length > 0) {
      const def = addresses.find((a) => a.isDefault) || addresses[0];
      setSelectedAddressId(def.id);
      setUseNewAddress(false);
    } else {
      setSelectedAddressId('');
      setUseNewAddress(fulfilmentMethod !== 'CUSTOMER_PICKUP');
      setNewAddress((prev) => ({
        ...prev,
        recipientName: selectedCustomer.name || '',
        phone: selectedCustomer.phone || '',
      }));
    }
  }, [selectedCustomer, customerMode, fulfilmentMethod]);

  const handleSelectExistingCustomer = (customer) => {
    setCustomerMode('existing');
    setCustomerId(customer?.id || '');
    setCustomerFieldErrors({});
  };

  const handleSwitchToNewCustomer = (prefillName = '') => {
    setCustomerMode('new');
    setCustomerId('');
    setCustomerFieldErrors({});
    if (prefillName) {
      setNewCustomer((prev) => ({ ...prev, name: prefillName }));
      setNewAddress((prev) => ({
        ...prev,
        recipientName: prev.recipientName || prefillName,
      }));
    }
  };

  const handleSwitchToExistingMode = () => {
    setCustomerMode('existing');
    setCustomerFieldErrors({});
  };

  // Pre-fill customer name/phone when toggling manual address entry
  const handleToggleNewAddress = (enableNew) => {
    setUseNewAddress(enableNew);
    if (enableNew) {
      const fallbackName =
        customerMode === 'new' ? newCustomer.name : selectedCustomer?.name || '';
      const fallbackPhone =
        customerMode === 'new' ? newCustomer.phone : selectedCustomer?.phone || '';
      setNewAddress((prev) => ({
        ...prev,
        recipientName: prev.recipientName || fallbackName,
        phone: prev.phone || fallbackPhone,
      }));
    }
  };

  // Switching template clears item customization values cleanly while keeping item images
  const handleTemplateChange = (nextTemplateId) => {
    setProductTemplateId(nextTemplateId);
    setItemFieldErrors({});
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        customizationValues: {},
      }))
    );
  };

  const handleItemChange = (localId, patch) => {
    setItems((prev) =>
      prev.map((item) => (item.localId === localId ? { ...item, ...patch } : item))
    );
  };

  const handleAddItem = () => {
    setItems((prev) => [...prev, createEmptyItem()]);
  };

  const handleRemoveItem = (localId) => {
    setItems((prev) => {
      const target = prev.find((i) => i.localId === localId);
      if (target?.referenceImages) {
        target.referenceImages.forEach((img) => {
          if (img.previewUrl) URL.revokeObjectURL(img.previewUrl);
        });
      }
      return prev.filter((item) => item.localId !== localId);
    });
  };

  // Compute live INR pricing preview
  const livePricingPreview = useMemo(() => {
    const allHaveUnitPrices = items.every(
      (item) => item.unitPrice !== '' && !Number.isNaN(Number(item.unitPrice))
    );
    const subtotalPaise = allHaveUnitPrices
      ? items.reduce((sum, item) => {
          const qty = Number(item.quantity) || 0;
          const unitPaise = Math.round(Number(item.unitPrice) * 100);
          return sum + qty * unitPaise;
        }, 0)
      : null;

    const delPaise =
      deliveryCharges !== '' && !Number.isNaN(Number(deliveryCharges))
        ? Math.round(Number(deliveryCharges) * 100)
        : 0;
    const discPaise =
      discount !== '' && !Number.isNaN(Number(discount))
        ? Math.round(Number(discount) * 100)
        : 0;

    const totalPaise =
      subtotalPaise !== null ? Math.max(0, subtotalPaise + delPaise - discPaise) : null;

    return {
      subtotalRupees: subtotalPaise !== null ? subtotalPaise / 100 : null,
      deliveryRupees: delPaise / 100,
      discountRupees: discPaise / 100,
      totalRupees: totalPaise !== null ? totalPaise / 100 : null,
    };
  }, [items, deliveryCharges, discount]);

  const totalItemImageCount = useMemo(
    () => items.reduce((sum, item) => sum + (item.referenceImages?.length || 0), 0),
    [items]
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (createOrderMutation.isPending) return;

    setFormError('');
    setCustomerFieldErrors({});
    const nextItemErrors = {};

    if (customerMode === 'existing') {
      if (!customerId) {
        setCustomerFieldErrors({
          customerSelection: 'Please select an existing customer or switch to New Customer.',
        });
        setFormError('Please select a customer or add a new customer for this order.');
        return;
      }
    } else {
      const nextCustErrs = {};
      if (!newCustomer.name.trim()) {
        nextCustErrs.name = 'Customer name is required.';
      }
      if (!isValidCustomerPhone(newCustomer.phone)) {
        nextCustErrs.phone = 'Please provide a valid customer phone number (at least 7 digits).';
      }
      if (!isValidCustomerEmail(newCustomer.email)) {
        nextCustErrs.email = 'Please provide a valid email address.';
      }
      if (!isValidOptionalPhone(newCustomer.whatsappNumber)) {
        nextCustErrs.whatsappNumber = 'Please provide a valid WhatsApp number.';
      }
      if (Object.keys(nextCustErrs).length > 0) {
        setCustomerFieldErrors(nextCustErrs);
        setFormError('Please check the new customer details highlighted below.');
        return;
      }
    }

    if (!productTemplateId || !selectedTemplate) {
      setFormError('Please select an active product template.');
      return;
    }

    if (!selectedTemplate.isActive) {
      setFormError(
        'Selected product template is inactive. Please choose an active product template.'
      );
      return;
    }

    // Address validation for shipping/delivery orders (and partial new-address entries on pickup)
    const requiresAddress = fulfilmentMethod !== 'CUSTOMER_PICKUP';
    const hasStartedNewAddress = Boolean(
      newAddress.addressLine1.trim() ||
        newAddress.city.trim() ||
        newAddress.state.trim() ||
        newAddress.postalCode.trim()
    );

    if (requiresAddress && !useNewAddress && !selectedAddressId) {
      setFormError('Please select a delivery address or enter a new one.');
      return;
    }

    if (useNewAddress && (requiresAddress || hasStartedNewAddress)) {
      const resolvedAddrPhone =
        newAddress.phone.trim() ||
        (customerMode === 'new'
          ? newCustomer.phone.trim()
          : selectedCustomer?.phone || '');
      if (
        !resolvedAddrPhone ||
        !newAddress.addressLine1.trim() ||
        !newAddress.city.trim() ||
        !newAddress.state.trim() ||
        !newAddress.postalCode.trim()
      ) {
        setFormError(
          'Please complete Phone, Address Line 1, City, State, and Postal Code for the delivery address.'
        );
        return;
      }
    }

    // Validate items and customization fields
    const templateFields = selectedTemplate.fields || [];
    const normalizedItemsPayload = [];

    for (let idx = 0; idx < items.length; idx += 1) {
      const item = items[idx];
      const qtyNum = Number(item.quantity);
      if (!Number.isInteger(qtyNum) || qtyNum <= 0) {
        setFormError(`Item #${idx + 1} quantity must be a positive whole number.`);
        return;
      }

      if (item.unitPrice !== '') {
        const priceNum = Number(item.unitPrice);
        if (!Number.isFinite(priceNum) || priceNum < 0) {
          setFormError(`Item #${idx + 1} unit price must be zero or greater.`);
          return;
        }
      }

      const customErrs = validateDynamicCustomizationValues(
        templateFields,
        item.customizationValues,
        templateFieldKey
      );
      if (Object.keys(customErrs).length > 0) {
        nextItemErrors[item.localId] = customErrs;
      }

      const cleanedValues = {};
      for (const field of templateFields) {
        const raw = item.customizationValues[field.label];
        if (field.type === 'checkbox') {
          if (typeof raw === 'boolean') cleanedValues[field.label] = raw;
          continue;
        }
        if (raw === undefined || raw === null || String(raw).trim() === '') {
          continue;
        }
        if (field.type === 'number') {
          const parsedNum = Number(raw);
          if (!Number.isFinite(parsedNum)) {
            nextItemErrors[item.localId] = {
              ...(nextItemErrors[item.localId] || {}),
              [field.label]: `"${field.label}" must be a valid number.`,
            };
          } else {
            cleanedValues[field.label] = parsedNum;
          }
          continue;
        }
        cleanedValues[field.label] = String(raw).trim();
      }

      normalizedItemsPayload.push({
        quantity: qtyNum,
        ...(item.unitPrice !== '' ? { unitPrice: Number(item.unitPrice) } : {}),
        ...(item.itemNotes.trim() ? { itemNotes: item.itemNotes.trim() } : {}),
        customizationValues: cleanedValues,
      });
    }

    if (Object.keys(nextItemErrors).length > 0) {
      setItemFieldErrors(nextItemErrors);
      setFormError('Please fill in all required customization fields highlighted below.');
      return;
    }
    setItemFieldErrors({});

    if (!submitIdempotencyRef.current) {
      submitIdempotencyRef.current = createClientRequestKey();
    }

    const orderPayload = {
      ...(customerMode === 'existing'
        ? { customerId }
        : {
            newCustomer: {
              name: newCustomer.name.trim(),
              phone: newCustomer.phone.trim(),
              ...(newCustomer.email.trim() ? { email: newCustomer.email.trim() } : {}),
              ...(newCustomer.whatsappNumber.trim()
                ? { whatsappNumber: newCustomer.whatsappNumber.trim() }
                : {}),
              ...(newCustomer.instagramUsername.trim()
                ? { instagramUsername: newCustomer.instagramUsername.trim() }
                : {}),
              ...(newCustomer.notes.trim() ? { notes: newCustomer.notes.trim() } : {}),
            },
          }),
      productTemplateId,
      fulfilment: {
        method: fulfilmentMethod,
        ...(fulfilmentMethod === 'CUSTOMER_PICKUP' && pickupLocation.trim()
          ? { pickupLocation: pickupLocation.trim() }
          : {}),
        ...(fulfilmentMethod === 'CUSTOMER_PICKUP' && scheduledPickupDate
          ? { scheduledPickupDate }
          : {}),
      },
      items: normalizedItemsPayload,
      ...(expectedDeliveryDate ? { expectedDeliveryDate } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };

    if (requiresAddress || (useNewAddress && hasStartedNewAddress) || (!useNewAddress && selectedAddressId)) {
      if (useNewAddress) {
        const fallbackName =
          customerMode === 'new'
            ? newCustomer.name.trim()
            : selectedCustomer?.name || '';
        const fallbackPhone =
          customerMode === 'new'
            ? newCustomer.phone.trim()
            : selectedCustomer?.phone || '';
        orderPayload.deliveryAddress = {
          label: newAddress.label.trim() || 'Home',
          recipientName: newAddress.recipientName.trim() || fallbackName,
          phone: newAddress.phone.trim() || fallbackPhone,
          addressLine1: newAddress.addressLine1.trim(),
          addressLine2: newAddress.addressLine2.trim(),
          city: newAddress.city.trim(),
          state: newAddress.state.trim(),
          postalCode: newAddress.postalCode.trim(),
          country: newAddress.country.trim() || 'India',
        };
        orderPayload.saveAddressToCustomer = Boolean(newAddress.saveAddress);
      } else if (selectedAddressId) {
        orderPayload.deliveryAddressId = selectedAddressId;
      }
    }

    const pricingPayload = {};
    if (deliveryCharges !== '') pricingPayload.deliveryCharges = Number(deliveryCharges);
    if (discount !== '') pricingPayload.discount = Number(discount);
    if (paymentDueDate) pricingPayload.paymentDueDate = paymentDueDate;
    if (financialNotes.trim()) pricingPayload.financialNotes = financialNotes.trim();
    if (Object.keys(pricingPayload).length > 0) {
      orderPayload.pricing = pricingPayload;
    }

    const itemImagesByIndex = {};
    items.forEach((item, idx) => {
      if (item.referenceImages?.length > 0) {
        itemImagesByIndex[String(idx)] = item.referenceImages;
      }
    });

    setUploadProgress(0);

    try {
      const created = await createOrderMutation.mutateAsync({
        orderPayload,
        orderImages: orderReferenceImages,
        itemImagesByIndex,
        idempotencyKey: submitIdempotencyRef.current,
        onUploadProgress: setUploadProgress,
      });

      submitIdempotencyRef.current = null;

      orderReferenceImages.forEach((entry) => {
        if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
      });
      items.forEach((item) => {
        item.referenceImages.forEach((entry) => {
          if (entry.previewUrl) URL.revokeObjectURL(entry.previewUrl);
        });
      });

      toast.success(`Order ${created.orderNumber} created successfully!`);
      navigate(`/orders/${created.id}`);
    } catch (err) {
      setUploadProgress(0);
      const msg = err?.message || 'Unable to create order. Please review your details.';
      setFormError(msg);
      toast.error(msg);
    }
  };

  if (isLoadingCustomers || isLoadingTemplates) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-40 rounded-xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-6" noValidate>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="ghost"
          leftIcon={<ArrowLeft className="h-4 w-4" />}
          onClick={() => navigate(ROUTES.ORDERS)}
        >
          Back to Orders
        </Button>
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-2xl border border-[#F4C2BD] bg-semantic-error-bg px-4 py-3 text-sm text-semantic-error flex items-start gap-2.5"
        >
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Unable to create order</p>
            <p className="text-xs mt-0.5">{formError}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left 8 Columns */}
        <div className="xl:col-span-8 space-y-5">
          {/* Card 1: Customer & Fulfilment */}
          <Card>
            <CardHeader>
              <CardTitle>1. Customer & Delivery</CardTitle>
              <CardDescription>
                Choose the customer, fulfilment method, and expected deadline.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <CustomerSelector
                customers={customers}
                mode={customerMode}
                selectedCustomer={selectedCustomer}
                newCustomer={newCustomer}
                errors={customerFieldErrors}
                disabled={createOrderMutation.isPending}
                onSelectExistingCustomer={handleSelectExistingCustomer}
                onSwitchToNewCustomer={handleSwitchToNewCustomer}
                onSwitchToExistingMode={handleSwitchToExistingMode}
                onChangeNewCustomer={setNewCustomer}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <div>
                  <label className="block text-xs font-semibold text-brand-primary mb-1.5">
                    Fulfilment Method
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {FULFILMENT_METHOD_OPTIONS.map((opt) => {
                      const active = fulfilmentMethod === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setFulfilmentMethod(opt.value)}
                          className={`rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-all ${
                            active
                              ? 'border-brand-teal bg-brand-mint/45 text-brand-primary ring-1 ring-brand-teal'
                              : 'border-brand-border bg-white text-brand-secondary hover:border-brand-teal/50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Input
                  label="Expected Delivery / Pickup Date"
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                />
              </div>

              {(selectedCustomer || customerMode === 'new') && (
                <div className="rounded-xl border border-brand-border bg-brand-bg/55 p-4 space-y-3">
                  {fulfilmentMethod === 'CUSTOMER_PICKUP' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-brand-border/70">
                      <Input
                        label="Pickup Location"
                        value={pickupLocation}
                        onChange={(e) => setPickupLocation(e.target.value)}
                        placeholder="e.g. Studio Counter"
                      />
                      <Input
                        label="Scheduled Pickup Date (Optional)"
                        type="date"
                        value={scheduledPickupDate}
                        onChange={(e) => setScheduledPickupDate(e.target.value)}
                      />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-brand-primary">
                      <MapPin className="h-4 w-4 text-brand-teal" />
                      <span>
                        {fulfilmentMethod === 'CUSTOMER_PICKUP'
                          ? 'Optional Address on File (Customer Pickup)'
                          : 'Delivery Address'}
                      </span>
                    </div>

                    {((selectedCustomer?.addresses?.length || 0) > 0 ||
                      fulfilmentMethod === 'CUSTOMER_PICKUP') && (
                      <button
                        type="button"
                        onClick={() => handleToggleNewAddress(!useNewAddress)}
                        className="text-xs font-semibold text-brand-teal hover:underline"
                      >
                        {useNewAddress
                          ? (selectedCustomer?.addresses?.length || 0) > 0
                            ? 'Choose Saved Address'
                            : 'Hide Optional Address'
                          : '+ Enter New Address'}
                      </button>
                    )}
                  </div>

                  {!useNewAddress && (selectedCustomer?.addresses?.length || 0) > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {selectedCustomer.addresses.map((addr) => {
                        const isSelected = selectedAddressId === addr.id;
                        return (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => setSelectedAddressId(addr.id)}
                            className={`rounded-xl border p-3 text-left transition-all ${
                              isSelected
                                ? 'border-brand-teal bg-white ring-1 ring-brand-teal shadow-xs'
                                : 'border-brand-border bg-white/80 hover:border-brand-teal/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-brand-primary">
                                {addr.label || 'Address'}
                              </span>
                              {isSelected && (
                                <CheckCircle2 className="h-4 w-4 text-brand-teal shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-brand-secondary mt-1 line-clamp-2">
                              {addr.addressLine1}, {addr.city}, {addr.state}{' '}
                              {addr.postalCode}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  ) : !useNewAddress && fulfilmentMethod === 'CUSTOMER_PICKUP' ? (
                    <p className="text-xs text-brand-secondary">
                      No delivery address is required for Customer Pickup. You can optionally
                      enter an address to save to the customer profile.
                    </p>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <Input
                          label="Address Label"
                          value={newAddress.label}
                          onChange={(e) =>
                            setNewAddress((prev) => ({ ...prev, label: e.target.value }))
                          }
                          placeholder="Home / Studio"
                        />
                        <Input
                          label="Recipient Name"
                          value={newAddress.recipientName}
                          onChange={(e) =>
                            setNewAddress((prev) => ({
                              ...prev,
                              recipientName: e.target.value,
                            }))
                          }
                        />
                        <Input
                          label="Phone"
                          required={fulfilmentMethod !== 'CUSTOMER_PICKUP'}
                          value={newAddress.phone}
                          onChange={(e) =>
                            setNewAddress((prev) => ({ ...prev, phone: e.target.value }))
                          }
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          label="Address Line 1"
                          required={fulfilmentMethod !== 'CUSTOMER_PICKUP'}
                          value={newAddress.addressLine1}
                          onChange={(e) =>
                            setNewAddress((prev) => ({
                              ...prev,
                              addressLine1: e.target.value,
                            }))
                          }
                        />
                        <Input
                          label="Address Line 2 (Optional)"
                          value={newAddress.addressLine2}
                          onChange={(e) =>
                            setNewAddress((prev) => ({
                              ...prev,
                              addressLine2: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <Input
                          label="City"
                          required={fulfilmentMethod !== 'CUSTOMER_PICKUP'}
                          value={newAddress.city}
                          onChange={(e) =>
                            setNewAddress((prev) => ({ ...prev, city: e.target.value }))
                          }
                        />
                        <Input
                          label="State"
                          required={fulfilmentMethod !== 'CUSTOMER_PICKUP'}
                          value={newAddress.state}
                          onChange={(e) =>
                            setNewAddress((prev) => ({ ...prev, state: e.target.value }))
                          }
                        />
                        <Input
                          label="Postal Code"
                          required={fulfilmentMethod !== 'CUSTOMER_PICKUP'}
                          value={newAddress.postalCode}
                          onChange={(e) =>
                            setNewAddress((prev) => ({
                              ...prev,
                              postalCode: e.target.value,
                            }))
                          }
                        />
                        <Input
                          label="Country"
                          value={newAddress.country}
                          onChange={(e) =>
                            setNewAddress((prev) => ({
                              ...prev,
                              country: e.target.value,
                            }))
                          }
                        />
                      </div>
                      <Checkbox
                        id="save-new-address-checkbox"
                        label="Save this address to the customer's profile"
                        checked={newAddress.saveAddress}
                        onChange={(e) =>
                          setNewAddress((prev) => ({
                            ...prev,
                            saveAddress: e.target.checked,
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              )}

              <Textarea
                label="Order Notes (Internal / Studio Notes)"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Any general packaging, wrapping, or customer instructions..."
              />
            </CardContent>
          </Card>

          {/* Card 2: Product Template & Order Items */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>2. Product Template & Items</CardTitle>
                  <CardDescription>
                    Select one reusable template and configure one or more customized items.
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <Select
                label="Product Template"
                required
                value={productTemplateId}
                onChange={(e) => handleTemplateChange(e.target.value)}
                placeholder="Choose an active product template..."
                options={activeTemplates.map((t) => ({
                  value: t.id,
                  label: `${t.templateName} (${t.category})`,
                }))}
              />

              {inactivePreselectedWarning && (
                <div className="rounded-xl border border-[#F5D6A7] bg-semantic-warning-bg px-4 py-3 text-xs text-[#9A5409]">
                  <strong>{selectedTemplate.templateName}</strong> is currently inactive and
                  cannot be used for new orders. Choose an active template above.
                </div>
              )}

              {selectedTemplate && selectedTemplate.isActive ? (
                <div className="space-y-4">
                  {items.map((item, idx) => (
                    <div
                      key={item.localId}
                      className="rounded-2xl border border-brand-border bg-brand-bg/45 p-4 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-brand-border/70">
                        <div className="flex items-center gap-2">
                          <span className="h-6 w-6 rounded-full bg-brand-teal text-white text-xs font-bold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <h3 className="text-sm font-semibold text-brand-primary">
                            Order Item #{idx + 1}
                          </h3>
                        </div>
                        {items.length > 1 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            leftIcon={<Trash2 className="h-3.5 w-3.5 text-brand-coral-text" />}
                            onClick={() => handleRemoveItem(item.localId)}
                          >
                            Remove Item
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <Input
                          label="Quantity"
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={item.quantity}
                          onChange={(e) =>
                            handleItemChange(item.localId, { quantity: e.target.value })
                          }
                        />
                        <Input
                          label="Unit Price (INR, optional)"
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="e.g. 1250"
                          value={item.unitPrice}
                          onChange={(e) =>
                            handleItemChange(item.localId, { unitPrice: e.target.value })
                          }
                        />
                        <Input
                          label="Item Notes (Optional)"
                          placeholder="e.g. Gift wrap separately"
                          value={item.itemNotes}
                          onChange={(e) =>
                            handleItemChange(item.localId, { itemNotes: e.target.value })
                          }
                        />
                      </div>

                      {/* Dynamic Customization Fields */}
                      <div className="rounded-xl bg-white border border-brand-border/80 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-brand-secondary mb-3">
                          Customizations ({selectedTemplate.templateName})
                        </p>
                        <DynamicTemplateRenderer
                          fields={selectedTemplate.fields || []}
                          values={item.customizationValues}
                          errors={itemFieldErrors[item.localId] || {}}
                          getFieldKey={templateFieldKey}
                          idPrefix={`order-item-${idx}`}
                          onChange={(fieldKey, nextValue) =>
                            handleItemChange(item.localId, {
                              customizationValues: {
                                ...item.customizationValues,
                                [fieldKey]: nextValue,
                              },
                            })
                          }
                          emptyMessage="This template has no custom fields — quantity and notes are sufficient."
                        />
                      </div>

                      {/* Item-Level Optional Reference Pictures */}
                      <div className="rounded-xl bg-white border border-brand-border/80 p-4">
                        <ReferenceImageUploader
                          compact
                          title={`Item #${idx + 1} Reference Pictures (Optional)`}
                          description="Attach item-specific reference photos for this customized piece."
                          images={item.referenceImages}
                          maxImages={MAX_ITEM_REFERENCE_IMAGES}
                          disabled={createOrderMutation.isPending}
                          onChange={(nextImgs) =>
                            handleItemChange(item.localId, { referenceImages: nextImgs })
                          }
                        />
                      </div>
                    </div>
                  ))}

                  <Button
                    type="button"
                    variant="secondary"
                    leftIcon={<Plus className="h-4 w-4" />}
                    onClick={handleAddItem}
                  >
                    Add Another Item
                  </Button>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-brand-border bg-brand-bg/50 p-6 text-center text-xs text-brand-secondary">
                  Select a product template above to reveal its customization fields and add
                  items.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Card 3: Order-Level Reference Pictures */}
          <Card>
            <CardHeader>
              <CardTitle>3. Order-Level Reference Pictures (Optional)</CardTitle>
              <CardDescription>
                Upload general moodboards, color swatches, or customer photos shared on
                WhatsApp or Instagram.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ReferenceImageUploader
                title="General Order Reference Pictures"
                description="Applies to the entire order (up to 10 pictures). Item-specific photos can be uploaded above."
                images={orderReferenceImages}
                maxImages={MAX_ORDER_REFERENCE_IMAGES}
                disabled={createOrderMutation.isPending}
                isUploading={
                  createOrderMutation.isPending &&
                  (orderReferenceImages.length > 0 || totalItemImageCount > 0)
                }
                uploadProgress={uploadProgress}
                onChange={setOrderReferenceImages}
              />
            </CardContent>
          </Card>

          {/* Card 4: Optional Pricing Adjustments */}
          <Card>
            <CardHeader>
              <CardTitle>4. Pricing & Payment Schedule (Optional)</CardTitle>
              <CardDescription>
                Leave blank if the final quote will be agreed later.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input
                  label="Delivery Charges (INR)"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={deliveryCharges}
                  onChange={(e) => setDeliveryCharges(e.target.value)}
                />
                <Input
                  label="Discount (INR)"
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
                <Input
                  label="Payment Due Date"
                  type="date"
                  value={paymentDueDate}
                  onChange={(e) => setPaymentDueDate(e.target.value)}
                />
              </div>
              <Input
                label="Financial Notes (Optional)"
                value={financialNotes}
                onChange={(e) => setFinancialNotes(e.target.value)}
                placeholder="e.g. 50% advance requested upon confirmation"
              />
            </CardContent>
          </Card>
        </div>

        {/* Right 4 Columns: Sticky Summary & Submit */}
        <div className="xl:col-span-4 xl:sticky xl:top-5 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-brand-teal" />
                Order Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="space-y-2.5 pb-3 border-b border-brand-border/80">
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-brand-secondary">Customer</span>
                  <span className="font-semibold text-brand-primary text-right">
                    {customerMode === 'existing'
                      ? selectedCustomer?.name || 'Not selected'
                      : newCustomer.name.trim()
                        ? `${newCustomer.name.trim()} (New)`
                        : 'New Customer'}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-brand-secondary">Template</span>
                  <span className="font-semibold text-brand-primary text-right">
                    {selectedTemplate?.templateName || 'Not selected'}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-brand-secondary">Fulfilment</span>
                  <span className="font-medium text-brand-primary text-right">
                    {
                      FULFILMENT_METHOD_OPTIONS.find((m) => m.value === fulfilmentMethod)
                        ?.label
                    }
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-brand-secondary">Line Items</span>
                  <span className="font-medium text-brand-primary">
                    {items.length} {items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-brand-secondary">Reference Pictures</span>
                  <span className="font-medium text-brand-primary">
                    {orderReferenceImages.length + totalItemImageCount} attached
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Items Subtotal</span>
                  <span className="font-medium text-brand-primary">
                    {livePricingPreview.subtotalRupees !== null
                      ? formatINR(livePricingPreview.subtotalRupees)
                      : 'Pending unit prices'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Delivery Charges</span>
                  <span className="font-medium text-brand-primary">
                    {formatINR(livePricingPreview.deliveryRupees)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-brand-secondary">Discount</span>
                  <span className="font-medium text-brand-coral-text">
                    -{formatINR(livePricingPreview.discountRupees)}
                  </span>
                </div>
                <div className="flex justify-between items-baseline pt-2 border-t border-brand-border/80">
                  <span className="text-sm font-semibold text-brand-primary">
                    Estimated Total
                  </span>
                  <span className="text-base font-bold text-brand-teal">
                    {livePricingPreview.totalRupees !== null
                      ? formatINR(livePricingPreview.totalRupees)
                      : 'TBD'}
                  </span>
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                loading={createOrderMutation.isPending}
                disabled={createOrderMutation.isPending}
              >
                Create Custom Order
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </form>
  );
}
