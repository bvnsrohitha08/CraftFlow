import mongoose from 'mongoose';
import Customer from '../models/Customer.js';

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const validateObjectId = (id, label = 'ID') => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw createError(`Invalid ${label}`, 400);
  }
};

const validateEmail = (email) => {
  if (!email) return true;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
};

const validatePhone = (phone) => {
  if (!phone) return true;
  const trimmed = String(phone).trim();
  const phoneRegex = /^[+]?[\d\s().-]{7,20}$/;
  const digitCount = trimmed.replace(/\D/g, '').length;
  return phoneRegex.test(trimmed) && digitCount >= 7;
};

const normalizeRequiredString = (value, fieldLabel) => {
  if (value === undefined || value === null || typeof value !== 'string' || !value.trim()) {
    throw createError(`${fieldLabel} is required`, 400);
  }
  return value.trim();
};

const normalizeOptionalString = (value) => {
  if (value === undefined || value === null) return '';
  return String(value).trim();
};

/**
 * Validate and normalize an address payload for creation.
 */
const buildAddressPayload = (addressData) => {
  if (!addressData || typeof addressData !== 'object' || Array.isArray(addressData)) {
    throw createError('Address payload must be an object', 400);
  }

  if (addressData.isDefault !== undefined && typeof addressData.isDefault !== 'boolean') {
    throw createError('isDefault must be a boolean', 400);
  }

  const phone = normalizeOptionalString(addressData.phone);
  if (phone && !validatePhone(phone)) {
    throw createError('Please provide a valid address phone number', 400);
  }

  const postalCode =
    addressData.postalCode !== undefined && addressData.postalCode !== null
      ? String(addressData.postalCode).trim()
      : '';
  if (!postalCode) {
    throw createError('Postal code is required', 400);
  }

  const label = normalizeOptionalString(addressData.label) || 'Home';

  return {
    label,
    recipientName: normalizeOptionalString(addressData.recipientName),
    phone,
    addressLine1: normalizeRequiredString(addressData.addressLine1, 'Address line 1'),
    addressLine2: normalizeOptionalString(addressData.addressLine2),
    city: normalizeRequiredString(addressData.city, 'City'),
    state: normalizeRequiredString(addressData.state, 'State'),
    postalCode,
    country: normalizeRequiredString(addressData.country, 'Country'),
    isDefault: Boolean(addressData.isDefault),
  };
};

/**
 * Ensure strictly one address is marked as default whenever addresses exist.
 */
const enforceSingleDefaultAddress = (addresses, preferredIndex = null) => {
  if (!addresses || addresses.length === 0) return;

  let defaultIndex = preferredIndex;

  if (defaultIndex === null || defaultIndex < 0 || defaultIndex >= addresses.length) {
    // Prefer the last explicitly marked default address if multiple are true
    defaultIndex = -1;
    for (let i = addresses.length - 1; i >= 0; i -= 1) {
      if (addresses[i].isDefault) {
        defaultIndex = i;
        break;
      }
    }
    if (defaultIndex === -1) {
      defaultIndex = 0;
    }
  }

  for (let i = 0; i < addresses.length; i += 1) {
    addresses[i].isDefault = i === defaultIndex;
  }
};

/**
 * Find a customer belonging to the authenticated owner or throw 404.
 */
const findOwnedCustomerOrFail = async (ownerId, customerId) => {
  validateObjectId(customerId, 'customer ID');

  const customer = await Customer.findOne({ _id: customerId, ownerId });
  if (!customer) {
    throw createError('Customer not found', 404);
  }
  return customer;
};

/**
 * Guard against deleting a customer referenced by future Order records.
 */
const ensureCustomerHasNoOrders = async (ownerId, customerId) => {
  if (mongoose.models.Order) {
    const hasOrders = await mongoose.models.Order.exists({ ownerId, customerId });
    if (hasOrders) {
      throw createError('Cannot delete customer with existing orders', 409);
    }
  }
};

/**
 * Validate and normalize customer creation input according to Customer model rules.
 */
export const normalizeAndValidateCustomerInput = (customerData) => {
  if (!customerData || typeof customerData !== 'object' || Array.isArray(customerData)) {
    throw createError('Invalid customer payload', 400);
  }

  const name = normalizeRequiredString(customerData.name, 'Customer name');
  const phone =
    customerData.phone !== undefined && customerData.phone !== null
      ? String(customerData.phone).trim()
      : '';

  if (!phone) {
    throw createError('Customer phone is required', 400);
  }
  if (!validatePhone(phone)) {
    throw createError('Please provide a valid customer phone number', 400);
  }

  const email = normalizeOptionalString(customerData.email).toLowerCase();
  if (email && !validateEmail(email)) {
    throw createError('Please provide a valid customer email address', 400);
  }

  const whatsappNumber = normalizeOptionalString(customerData.whatsappNumber);
  if (whatsappNumber && !validatePhone(whatsappNumber)) {
    throw createError('Please provide a valid WhatsApp number', 400);
  }

  let addresses = [];
  if (customerData.addresses !== undefined) {
    if (!Array.isArray(customerData.addresses)) {
      throw createError('Addresses must be an array', 400);
    }
    addresses = customerData.addresses.map(buildAddressPayload);
    enforceSingleDefaultAddress(addresses);
  }

  return {
    name,
    phone,
    email,
    instagramUsername: normalizeOptionalString(customerData.instagramUsername),
    whatsappNumber,
    addresses,
    notes: normalizeOptionalString(customerData.notes),
  };
};

/**
 * Create a new customer belonging to the authenticated OWNER.
 */
export const createCustomer = async (ownerId, customerData) => {
  const normalized = normalizeAndValidateCustomerInput(customerData);

  const customer = await Customer.create({
    ownerId,
    ...normalized,
  });

  return customer.toJSON();
};

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * List all customers belonging to the authenticated OWNER, with optional name search.
 */
export const getCustomersByOwner = async (ownerId, filters = {}) => {
  const query = { ownerId };

  if (filters.search !== undefined && String(filters.search).trim() !== '') {
    const searchTerm = escapeRegex(String(filters.search).trim());
    query.name = new RegExp(searchTerm, 'i');
  }

  const customers = await Customer.find(query).sort({ createdAt: -1 });
  return customers.map((customer) => customer.toJSON());
};

/**
 * Get a single customer belonging to the authenticated OWNER.
 */
export const getCustomerById = async (ownerId, customerId) => {
  const customer = await findOwnedCustomerOrFail(ownerId, customerId);
  return customer.toJSON();
};

/**
 * Update customer details belonging to the authenticated OWNER.
 */
export const updateCustomerById = async (ownerId, customerId, updateData) => {
  if (!updateData || typeof updateData !== 'object' || Array.isArray(updateData)) {
    throw createError('Invalid update payload', 400);
  }

  const customer = await findOwnedCustomerOrFail(ownerId, customerId);

  if (updateData.name !== undefined) {
    customer.name = normalizeRequiredString(updateData.name, 'Customer name');
  }

  if (updateData.phone !== undefined) {
    const phone =
      updateData.phone !== null ? String(updateData.phone).trim() : '';
    if (!phone) {
      throw createError('Customer phone cannot be empty', 400);
    }
    if (!validatePhone(phone)) {
      throw createError('Please provide a valid customer phone number', 400);
    }
    customer.phone = phone;
  }

  if (updateData.email !== undefined) {
    const email = normalizeOptionalString(updateData.email).toLowerCase();
    if (email && !validateEmail(email)) {
      throw createError('Please provide a valid customer email address', 400);
    }
    customer.email = email;
  }

  if (updateData.instagramUsername !== undefined) {
    customer.instagramUsername = normalizeOptionalString(updateData.instagramUsername);
  }

  if (updateData.whatsappNumber !== undefined) {
    const whatsappNumber = normalizeOptionalString(updateData.whatsappNumber);
    if (whatsappNumber && !validatePhone(whatsappNumber)) {
      throw createError('Please provide a valid WhatsApp number', 400);
    }
    customer.whatsappNumber = whatsappNumber;
  }

  if (updateData.notes !== undefined) {
    customer.notes = normalizeOptionalString(updateData.notes);
  }

  if (updateData.addresses !== undefined) {
    if (!Array.isArray(updateData.addresses)) {
      throw createError('Addresses must be an array', 400);
    }
    const nextAddresses = updateData.addresses.map(buildAddressPayload);
    enforceSingleDefaultAddress(nextAddresses);
    customer.addresses = nextAddresses;
  }

  await customer.save();
  return customer.toJSON();
};

/**
 * Delete a customer belonging to the authenticated OWNER.
 */
export const deleteCustomerById = async (ownerId, customerId) => {
  const customer = await findOwnedCustomerOrFail(ownerId, customerId);
  await ensureCustomerHasNoOrders(ownerId, customer._id);
  await Customer.deleteOne({ _id: customer._id, ownerId });
  return { id: customer._id.toString() };
};

/**
 * Add an address to an existing customer.
 */
export const addCustomerAddress = async (ownerId, customerId, addressData) => {
  const customer = await findOwnedCustomerOrFail(ownerId, customerId);
  const newAddress = buildAddressPayload(addressData);

  customer.addresses.push(newAddress);
  const newIndex = customer.addresses.length - 1;

  if (newAddress.isDefault || customer.addresses.length === 1) {
    enforceSingleDefaultAddress(customer.addresses, newIndex);
  } else {
    enforceSingleDefaultAddress(customer.addresses);
  }

  await customer.save();
  const savedCustomer = customer.toJSON();
  const addedAddress = savedCustomer.addresses[savedCustomer.addresses.length - 1];

  return { customer: savedCustomer, address: addedAddress };
};

/**
 * Edit an existing saved address for a customer.
 */
export const updateCustomerAddress = async (ownerId, customerId, addressId, updateData) => {
  if (!updateData || typeof updateData !== 'object' || Array.isArray(updateData)) {
    throw createError('Invalid address update payload', 400);
  }

  const customer = await findOwnedCustomerOrFail(ownerId, customerId);
  validateObjectId(addressId, 'address ID');

  const targetIndex = customer.addresses.findIndex(
    (addr) => addr._id.toString() === addressId
  );
  if (targetIndex === -1) {
    throw createError('Address not found', 404);
  }

  const target = customer.addresses[targetIndex];

  if (updateData.label !== undefined) {
    target.label = normalizeOptionalString(updateData.label) || 'Home';
  }
  if (updateData.recipientName !== undefined) {
    target.recipientName = normalizeOptionalString(updateData.recipientName);
  }
  if (updateData.phone !== undefined) {
    const phone = normalizeOptionalString(updateData.phone);
    if (phone && !validatePhone(phone)) {
      throw createError('Please provide a valid address phone number', 400);
    }
    target.phone = phone;
  }
  if (updateData.addressLine1 !== undefined) {
    target.addressLine1 = normalizeRequiredString(updateData.addressLine1, 'Address line 1');
  }
  if (updateData.addressLine2 !== undefined) {
    target.addressLine2 = normalizeOptionalString(updateData.addressLine2);
  }
  if (updateData.city !== undefined) {
    target.city = normalizeRequiredString(updateData.city, 'City');
  }
  if (updateData.state !== undefined) {
    target.state = normalizeRequiredString(updateData.state, 'State');
  }
  if (updateData.postalCode !== undefined) {
    const postalCode =
      updateData.postalCode !== null ? String(updateData.postalCode).trim() : '';
    if (!postalCode) {
      throw createError('Postal code cannot be empty', 400);
    }
    target.postalCode = postalCode;
  }
  if (updateData.country !== undefined) {
    target.country = normalizeRequiredString(updateData.country, 'Country');
  }

  if (updateData.isDefault !== undefined) {
    if (typeof updateData.isDefault !== 'boolean') {
      throw createError('isDefault must be a boolean', 400);
    }
    target.isDefault = updateData.isDefault;
    if (updateData.isDefault) {
      enforceSingleDefaultAddress(customer.addresses, targetIndex);
    } else {
      // Ensure one address remains default when addresses exist
      enforceSingleDefaultAddress(customer.addresses);
    }
  }

  await customer.save();
  const savedCustomer = customer.toJSON();
  const updatedAddress = savedCustomer.addresses[targetIndex];

  return { customer: savedCustomer, address: updatedAddress };
};

/**
 * Delete a saved address from a customer.
 */
export const deleteCustomerAddress = async (ownerId, customerId, addressId) => {
  const customer = await findOwnedCustomerOrFail(ownerId, customerId);
  validateObjectId(addressId, 'address ID');

  const targetIndex = customer.addresses.findIndex(
    (addr) => addr._id.toString() === addressId
  );
  if (targetIndex === -1) {
    throw createError('Address not found', 404);
  }

  const wasDefault = customer.addresses[targetIndex].isDefault;
  customer.addresses.splice(targetIndex, 1);

  if (wasDefault && customer.addresses.length > 0) {
    enforceSingleDefaultAddress(customer.addresses, 0);
  }

  await customer.save();
  return customer.toJSON();
};

/**
 * Mark a specific saved address as the default address for a customer.
 */
export const setDefaultCustomerAddress = async (ownerId, customerId, addressId) => {
  const customer = await findOwnedCustomerOrFail(ownerId, customerId);
  validateObjectId(addressId, 'address ID');

  const targetIndex = customer.addresses.findIndex(
    (addr) => addr._id.toString() === addressId
  );
  if (targetIndex === -1) {
    throw createError('Address not found', 404);
  }

  enforceSingleDefaultAddress(customer.addresses, targetIndex);

  await customer.save();
  const savedCustomer = customer.toJSON();
  const defaultAddress = savedCustomer.addresses[targetIndex];

  return { customer: savedCustomer, address: defaultAddress };
};
