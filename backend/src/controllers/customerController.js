import {
  createCustomer as createCustomerService,
  getCustomersByOwner,
  getCustomerById,
  updateCustomerById,
  deleteCustomerById,
  addCustomerAddress,
  updateCustomerAddress,
  deleteCustomerAddress,
  setDefaultCustomerAddress,
} from '../services/customerService.js';

/**
 * Add a new customer for the authenticated OWNER.
 * POST /api/customers
 */
export const createCustomer = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const customer = await createCustomerService(ownerId, req.body);

    res.status(201).json({
      success: true,
      message: 'Customer created successfully',
      data: { customer },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get all customers belonging to the authenticated OWNER.
 * GET /api/customers
 */
export const getCustomers = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const { search } = req.query;
    const customers = await getCustomersByOwner(ownerId, { search });

    res.status(200).json({
      success: true,
      message: 'Customers retrieved successfully',
      data: {
        customers,
        count: customers.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get a single customer belonging to the authenticated OWNER.
 * GET /api/customers/:id
 */
export const getCustomer = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const customer = await getCustomerById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Customer retrieved successfully',
      data: { customer },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update a customer belonging to the authenticated OWNER.
 * PATCH /api/customers/:id
 */
export const updateCustomer = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const customer = await updateCustomerById(ownerId, req.params.id, req.body);

    res.status(200).json({
      success: true,
      message: 'Customer updated successfully',
      data: { customer },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete a customer belonging to the authenticated OWNER.
 * DELETE /api/customers/:id
 */
export const deleteCustomer = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const result = await deleteCustomerById(ownerId, req.params.id);

    res.status(200).json({
      success: true,
      message: 'Customer deleted successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Add an address to a customer belonging to the authenticated OWNER.
 * POST /api/customers/:id/addresses
 */
export const addAddress = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const result = await addCustomerAddress(ownerId, req.params.id, req.body);

    res.status(201).json({
      success: true,
      message: 'Address added successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Update a saved address for a customer belonging to the authenticated OWNER.
 * PATCH /api/customers/:id/addresses/:addressId
 */
export const updateAddress = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const result = await updateCustomerAddress(
      ownerId,
      req.params.id,
      req.params.addressId,
      req.body
    );

    res.status(200).json({
      success: true,
      message: 'Address updated successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Delete a saved address from a customer belonging to the authenticated OWNER.
 * DELETE /api/customers/:id/addresses/:addressId
 */
export const deleteAddress = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const customer = await deleteCustomerAddress(
      ownerId,
      req.params.id,
      req.params.addressId
    );

    res.status(200).json({
      success: true,
      message: 'Address deleted successfully',
      data: { customer },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Mark a saved address as the default address for a customer.
 * PATCH /api/customers/:id/addresses/:addressId/default
 */
export const setDefaultAddress = async (req, res, next) => {
  try {
    const ownerId = req.user.id;
    const result = await setDefaultCustomerAddress(
      ownerId,
      req.params.id,
      req.params.addressId
    );

    res.status(200).json({
      success: true,
      message: 'Default address updated successfully',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
