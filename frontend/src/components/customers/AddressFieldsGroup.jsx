import { Input } from '../ui';
import { isValidOptionalPhone } from '../../services/customerService';

export const EMPTY_ADDRESS_FORM = {
  label: 'Home',
  recipientName: '',
  phone: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  postalCode: '',
  country: 'India',
  isDefault: false,
};

export function validateAddressFields(address, prefix = '') {
  const errors = {};
  const key = (field) => (prefix ? `${prefix}.${field}` : field);

  if (address.phone?.trim() && !isValidOptionalPhone(address.phone)) {
    errors[key('phone')] = 'Please enter a valid phone number (at least 7 digits).';
  }
  if (!address.addressLine1?.trim()) {
    errors[key('addressLine1')] = 'Address line 1 is required.';
  }
  if (!address.city?.trim()) {
    errors[key('city')] = 'City is required.';
  }
  if (!address.state?.trim()) {
    errors[key('state')] = 'State is required.';
  }
  if (!address.postalCode?.trim()) {
    errors[key('postalCode')] = 'Postal code is required.';
  }
  if (!address.country?.trim()) {
    errors[key('country')] = 'Country is required.';
  }
  return errors;
}

export function AddressFieldsGroup({
  values,
  errors = {},
  onChange,
  errorPrefix = '',
  disabled = false,
  idPrefix = 'address',
}) {
  const getError = (field) =>
    errorPrefix ? errors[`${errorPrefix}.${field}`] : errors[field];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
      <Input
        id={`${idPrefix}-label`}
        name="label"
        label="Address Label"
        value={values.label}
        onChange={(e) => onChange('label', e.target.value)}
        placeholder="e.g. Home, Studio, Office"
        disabled={disabled}
      />

      <Input
        id={`${idPrefix}-recipient`}
        name="recipientName"
        label="Recipient Name"
        value={values.recipientName}
        onChange={(e) => onChange('recipientName', e.target.value)}
        placeholder="Recipient full name (optional)"
        disabled={disabled}
      />

      <Input
        id={`${idPrefix}-phone`}
        name="addressPhone"
        type="tel"
        label="Delivery Contact Phone"
        value={values.phone}
        onChange={(e) => onChange('phone', e.target.value)}
        error={getError('phone')}
        placeholder="Optional — e.g. +91 98765 43210"
        disabled={disabled}
      />

      <Input
        id={`${idPrefix}-country`}
        name="country"
        label="Country"
        required
        value={values.country}
        onChange={(e) => onChange('country', e.target.value)}
        error={getError('country')}
        placeholder="e.g. India"
        disabled={disabled}
      />

      <Input
        id={`${idPrefix}-line1`}
        name="addressLine1"
        label="Address Line 1"
        required
        wrapperClassName="sm:col-span-2"
        value={values.addressLine1}
        onChange={(e) => onChange('addressLine1', e.target.value)}
        error={getError('addressLine1')}
        placeholder="House/flat no., street, building"
        disabled={disabled}
      />

      <Input
        id={`${idPrefix}-line2`}
        name="addressLine2"
        label="Address Line 2"
        wrapperClassName="sm:col-span-2"
        value={values.addressLine2}
        onChange={(e) => onChange('addressLine2', e.target.value)}
        placeholder="Landmark, area, or apartment (optional)"
        disabled={disabled}
      />

      <Input
        id={`${idPrefix}-city`}
        name="city"
        label="City"
        required
        value={values.city}
        onChange={(e) => onChange('city', e.target.value)}
        error={getError('city')}
        placeholder="e.g. Bengaluru"
        disabled={disabled}
      />

      <Input
        id={`${idPrefix}-state`}
        name="state"
        label="State / Region"
        required
        value={values.state}
        onChange={(e) => onChange('state', e.target.value)}
        error={getError('state')}
        placeholder="e.g. Karnataka"
        disabled={disabled}
      />

      <Input
        id={`${idPrefix}-postal`}
        name="postalCode"
        label="Postal Code"
        required
        value={values.postalCode}
        onChange={(e) => onChange('postalCode', e.target.value)}
        error={getError('postalCode')}
        placeholder="e.g. 560038"
        disabled={disabled}
      />
    </div>
  );
}
