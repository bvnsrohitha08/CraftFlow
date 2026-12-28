import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import {
  isValidCustomerEmail,
  isValidCustomerPhone,
  isValidOptionalPhone,
} from '../../services/customerService';
import { useCustomerMutations } from '../../hooks/useCustomers';
import { Button, Input, Modal, Textarea } from '../ui';
import {
  AddressFieldsGroup,
  EMPTY_ADDRESS_FORM,
  validateAddressFields,
} from './AddressFieldsGroup';

const EMPTY_CUSTOMER_FORM = {
  name: '',
  phone: '',
  email: '',
  instagramUsername: '',
  whatsappNumber: '',
  notes: '',
};

export function CustomerFormModal({
  isOpen,
  onClose,
  initialCustomer = null,
  onSaved = null,
}) {
  const isEditMode = Boolean(initialCustomer?.id);
  const { createCustomer, updateCustomer } = useCustomerMutations();
  const isSubmitting = createCustomer.isPending || updateCustomer.isPending;

  const [values, setValues] = useState(EMPTY_CUSTOMER_FORM);
  const [includeAddress, setIncludeAddress] = useState(false);
  const [addressValues, setAddressValues] = useState(EMPTY_ADDRESS_FORM);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    submitLockRef.current = false;
    setErrors({});
    setServerError('');

    if (initialCustomer) {
      setValues({
        name: initialCustomer.name || '',
        phone: initialCustomer.phone || '',
        email: initialCustomer.email || '',
        instagramUsername: initialCustomer.instagramUsername || '',
        whatsappNumber: initialCustomer.whatsappNumber || '',
        notes: initialCustomer.notes || '',
      });
      setIncludeAddress(false);
      setAddressValues(EMPTY_ADDRESS_FORM);
    } else {
      setValues(EMPTY_CUSTOMER_FORM);
      setIncludeAddress(false);
      setAddressValues({ ...EMPTY_ADDRESS_FORM, isDefault: true });
    }
  }, [isOpen, initialCustomer]);

  const updateField = (field, value) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (serverError) setServerError('');
  };

  const updateAddressField = (field, value) => {
    setAddressValues((prev) => ({ ...prev, [field]: value }));
    const errKey = `address.${field}`;
    if (errors[errKey]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[errKey];
        return next;
      });
    }
    if (serverError) setServerError('');
  };

  const validateForm = () => {
    const nextErrors = {};
    if (!values.name.trim()) {
      nextErrors.name = 'Customer name is required.';
    }
    if (!values.phone.trim()) {
      nextErrors.phone = 'Customer phone number is required.';
    } else if (!isValidCustomerPhone(values.phone)) {
      nextErrors.phone = 'Please enter a valid phone number (at least 7 digits).';
    }
    if (values.email.trim() && !isValidCustomerEmail(values.email)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (values.whatsappNumber.trim() && !isValidOptionalPhone(values.whatsappNumber)) {
      nextErrors.whatsappNumber =
        'Please enter a valid WhatsApp number (at least 7 digits).';
    }

    if (!isEditMode && includeAddress) {
      Object.assign(nextErrors, validateAddressFields(addressValues, 'address'));
    }

    return nextErrors;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;

    const validationErrors = validateForm();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    submitLockRef.current = true;
    setServerError('');

    try {
      let saved;
      if (isEditMode) {
        saved = await updateCustomer.mutateAsync({
          customerId: initialCustomer.id,
          data: values,
        });
        toast.success(`Updated customer "${saved.name}".`);
      } else {
        const payload = {
          ...values,
          addresses: includeAddress
            ? [{ ...addressValues, isDefault: true }]
            : [],
        };
        saved = await createCustomer.mutateAsync(payload);
        toast.success(`Added customer "${saved.name}".`);
      }
      onSaved?.(saved);
      onClose();
    } catch (err) {
      submitLockRef.current = false;
      const message =
        err?.message || 'Unable to save customer details. Please try again.';
      setServerError(message);
      toast.error(message);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={isSubmitting ? undefined : onClose}
      closeOnOverlay={!isSubmitting}
      size="lg"
      title={isEditMode ? 'Edit Customer' : 'Add Customer'}
      description={
        isEditMode
          ? 'Update customer contact details. Existing historical order snapshots remain unchanged.'
          : 'Create an internal customer record for orders, delivery addresses, and order history.'
      }
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="cf-customer-form"
            variant="primary"
            loading={isSubmitting}
            disabled={isSubmitting}
          >
            {isEditMode ? 'Save Changes' : 'Save Customer'}
          </Button>
        </>
      }
    >
      <form
        id="cf-customer-form"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-semantic-error/30 bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-semantic-error"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            id="customer-form-name"
            name="name"
            label="Customer Name"
            required
            value={values.name}
            onChange={(e) => updateField('name', e.target.value)}
            error={errors.name}
            placeholder="e.g. Asha Menon"
            disabled={isSubmitting}
            autoFocus
          />

          <Input
            id="customer-form-phone"
            name="phone"
            type="tel"
            label="Phone Number"
            required
            value={values.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            error={errors.phone}
            placeholder="e.g. +91 98765 43210"
            disabled={isSubmitting}
          />

          <Input
            id="customer-form-email"
            name="email"
            type="email"
            label="Email Address"
            value={values.email}
            onChange={(e) => updateField('email', e.target.value)}
            error={errors.email}
            placeholder="customer@example.com (optional)"
            disabled={isSubmitting}
          />

          <Input
            id="customer-form-whatsapp"
            name="whatsappNumber"
            type="tel"
            label="WhatsApp Number"
            value={values.whatsappNumber}
            onChange={(e) => updateField('whatsappNumber', e.target.value)}
            error={errors.whatsappNumber}
            placeholder="+91 98765 43210 (optional)"
            disabled={isSubmitting}
          />

          <Input
            id="customer-form-instagram"
            name="instagramUsername"
            label="Instagram Username"
            wrapperClassName="sm:col-span-2"
            value={values.instagramUsername}
            onChange={(e) => updateField('instagramUsername', e.target.value)}
            placeholder="e.g. @asha.crafts (optional)"
            disabled={isSubmitting}
          />

          <Textarea
            id="customer-form-notes"
            name="notes"
            label="Notes"
            rows={2}
            wrapperClassName="sm:col-span-2"
            value={values.notes}
            onChange={(e) => updateField('notes', e.target.value)}
            placeholder="Preferences, sizing notes, or delivery instructions (optional)..."
            disabled={isSubmitting}
          />
        </div>

        {/* Optional Delivery Address during Add Customer */}
        {!isEditMode && (
          <div className="rounded-xl border border-brand-border bg-[#F7FBFA] overflow-hidden">
            <button
              type="button"
              onClick={() => setIncludeAddress((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between text-left text-sm font-medium text-brand-ink hover:bg-brand-mint-subtle/50 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4 text-brand-teal" aria-hidden="true" />
                <span>Add initial delivery address (optional)</span>
              </span>
              {includeAddress ? (
                <ChevronUp className="h-4 w-4 text-brand-muted" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-brand-muted" aria-hidden="true" />
              )}
            </button>

            {includeAddress && (
              <div className="px-4 pb-4 pt-2 border-t border-brand-border space-y-3 bg-brand-card">
                <p className="text-xs text-brand-muted">
                  The first saved address is automatically set as the customer&apos;s default delivery address.
                </p>
                <AddressFieldsGroup
                  values={addressValues}
                  errors={errors}
                  errorPrefix="address"
                  onChange={updateAddressField}
                  disabled={isSubmitting}
                  idPrefix="customer-init-addr"
                />
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
