import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useCustomerMutations } from '../../hooks/useCustomers';
import { Button, Checkbox, Modal } from '../ui';
import {
  AddressFieldsGroup,
  EMPTY_ADDRESS_FORM,
  validateAddressFields,
} from './AddressFieldsGroup';

export function AddressFormModal({
  isOpen,
  onClose,
  customerId,
  initialAddress = null,
  hasExistingAddresses = false,
}) {
  const isEditMode = Boolean(initialAddress?.id);
  const { addAddress, updateAddress } = useCustomerMutations();
  const isSubmitting = addAddress.isPending || updateAddress.isPending;

  const [values, setValues] = useState(EMPTY_ADDRESS_FORM);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    submitLockRef.current = false;
    setErrors({});
    setServerError('');

    if (initialAddress) {
      setValues({
        label: initialAddress.label || 'Home',
        recipientName: initialAddress.recipientName || '',
        phone: initialAddress.phone || '',
        addressLine1: initialAddress.addressLine1 || '',
        addressLine2: initialAddress.addressLine2 || '',
        city: initialAddress.city || '',
        state: initialAddress.state || '',
        postalCode: initialAddress.postalCode || '',
        country: initialAddress.country || 'India',
        isDefault: Boolean(initialAddress.isDefault),
      });
    } else {
      setValues({
        ...EMPTY_ADDRESS_FORM,
        isDefault: !hasExistingAddresses,
      });
    }
  }, [isOpen, initialAddress, hasExistingAddresses]);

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;

    const validationErrors = validateAddressFields(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    submitLockRef.current = true;
    setServerError('');

    try {
      if (isEditMode) {
        await updateAddress.mutateAsync({
          customerId,
          addressId: initialAddress.id,
          addressData: values,
        });
        toast.success('Delivery address updated.');
      } else {
        await addAddress.mutateAsync({
          customerId,
          addressData: values,
        });
        toast.success('Delivery address added.');
      }
      onClose();
    } catch (err) {
      submitLockRef.current = false;
      const message =
        err?.message || 'Unable to save delivery address. Please try again.';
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
      title={isEditMode ? 'Edit Delivery Address' : 'Add Delivery Address'}
      description="Changes apply only to saved customer addresses and never overwrite past order delivery snapshots."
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
            form="cf-address-form"
            variant="primary"
            loading={isSubmitting}
            disabled={isSubmitting}
          >
            {isEditMode ? 'Save Address' : 'Add Address'}
          </Button>
        </>
      }
    >
      <form
        id="cf-address-form"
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

        <AddressFieldsGroup
          values={values}
          errors={errors}
          onChange={updateField}
          disabled={isSubmitting}
          idPrefix="addr-modal"
        />

        <div className="pt-1 border-t border-brand-border/70">
          <Checkbox
            id="addr-modal-default"
            label="Set as default delivery address"
            description={
              !hasExistingAddresses && !isEditMode
                ? 'First saved address automatically becomes default.'
                : 'Leave unchecked to keep the current default address unchanged.'
            }
            checked={values.isDefault}
            onChange={(e) => updateField('isDefault', e.target.checked)}
            disabled={isSubmitting || (!hasExistingAddresses && !isEditMode)}
          />
        </div>
      </form>
    </Modal>
  );
}
