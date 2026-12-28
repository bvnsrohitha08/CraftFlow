import { apiClient } from './apiClient';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[\d\s().-]{7,20}$/;

export const getCustomersQueryKey = (userId, search = '') => [
  'customers',
  'list',
  userId || 'anonymous',
  String(search || '').trim(),
];

export const getCustomerDetailQueryKey = (userId, customerId) => [
  'customers',
  'detail',
  userId || 'anonymous',
  customerId || '',
];

export const getCustomerOrdersQueryKey = (userId, customerId) => [
  'customers',
  'orders',
  userId || 'anonymous',
  customerId || '',
];

export const getCustomerOrderCountsQueryKey = (userId) => [
  'orders',
  'customer-counts',
  userId || 'anonymous',
];

export const isValidCustomerEmail = (value) => {
  if (!value || !String(value).trim()) return true;
  return EMAIL_REGEX.test(String(value).trim());
};

export const isValidCustomerPhone = (value) => {
  if (!value || !String(value).trim()) return false;
  const trimmed = String(value).trim();
  const digitCount = trimmed.replace(/\D/g, '').length;
  return PHONE_REGEX.test(trimmed) && digitCount >= 7;
};

export const isValidOptionalPhone = (value) => {
  if (!value || !String(value).trim()) return true;
  return isValidCustomerPhone(value);
};

export const normalizeAddressPayload = (addr) => ({
  label: String(addr.label || '').trim() || 'Home',
  recipientName: String(addr.recipientName || '').trim(),
  phone: String(addr.phone || '').trim(),
  addressLine1: String(addr.addressLine1 || '').trim(),
  addressLine2: String(addr.addressLine2 || '').trim(),
  city: String(addr.city || '').trim(),
  state: String(addr.state || '').trim(),
  postalCode: String(addr.postalCode || '').trim(),
  country: String(addr.country || '').trim(),
  isDefault: Boolean(addr.isDefault),
});

export async function getCustomers({ search = '' } = {}) {
  const trimmedSearch = String(search || '').trim();
  const params = trimmedSearch ? { search: trimmedSearch } : {};
  const response = await apiClient.get('/customers', { params });
  return {
    customers: response.data?.data?.customers ?? [],
    count: response.data?.data?.count ?? 0,
  };
}

export async function getCustomerById(customerId) {
  const response = await apiClient.get(`/customers/${customerId}`);
  return response.data?.data?.customer ?? null;
}

export async function createCustomer(customerData) {
  const payload = {
    name: String(customerData.name || '').trim(),
    phone: String(customerData.phone || '').trim(),
    email: String(customerData.email || '').trim().toLowerCase(),
    instagramUsername: String(customerData.instagramUsername || '').trim(),
    whatsappNumber: String(customerData.whatsappNumber || '').trim(),
    notes: String(customerData.notes || '').trim(),
  };

  if (Array.isArray(customerData.addresses) && customerData.addresses.length > 0) {
    payload.addresses = customerData.addresses.map(normalizeAddressPayload);
  }

  const response = await apiClient.post('/customers', payload);
  return response.data?.data?.customer;
}

export async function updateCustomer(customerId, customerData) {
  const payload = {
    name: String(customerData.name || '').trim(),
    phone: String(customerData.phone || '').trim(),
    email: String(customerData.email || '').trim().toLowerCase(),
    instagramUsername: String(customerData.instagramUsername || '').trim(),
    whatsappNumber: String(customerData.whatsappNumber || '').trim(),
    notes: String(customerData.notes || '').trim(),
  };

  const response = await apiClient.patch(`/customers/${customerId}`, payload);
  return response.data?.data?.customer;
}

export async function deleteCustomer(customerId) {
  const response = await apiClient.delete(`/customers/${customerId}`);
  return response.data?.data;
}

export async function addCustomerAddress(customerId, addressData) {
  const payload = normalizeAddressPayload(addressData);
  const response = await apiClient.post(`/customers/${customerId}/addresses`, payload);
  return response.data?.data;
}

export async function updateCustomerAddress(customerId, addressId, addressData) {
  const payload = normalizeAddressPayload(addressData);
  const response = await apiClient.patch(
    `/customers/${customerId}/addresses/${addressId}`,
    payload
  );
  return response.data?.data;
}

export async function deleteCustomerAddress(customerId, addressId) {
  const response = await apiClient.delete(
    `/customers/${customerId}/addresses/${addressId}`
  );
  return response.data?.data?.customer;
}

export async function setDefaultCustomerAddress(customerId, addressId) {
  const response = await apiClient.patch(
    `/customers/${customerId}/addresses/${addressId}/default`
  );
  return response.data?.data;
}

export async function getCustomerOrders(customerId) {
  const response = await apiClient.get('/orders', {
    params: { customerId },
  });
  return response.data?.data?.orders ?? [];
}

/**
 * Derive accurate per-customer order counts from one single GET /api/orders query
 * so the customers list avoids per-row N+1 order history requests.
 */
export async function getCustomerOrderCountsMap() {
  const response = await apiClient.get('/orders');
  const orders = response.data?.data?.orders ?? [];
  const counts = {};
  for (const order of orders) {
    const cid = order?.customerId ? String(order.customerId) : null;
    if (cid) {
      counts[cid] = (counts[cid] || 0) + 1;
    }
  }
  return counts;
}
