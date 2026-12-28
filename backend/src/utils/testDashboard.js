import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import healthRoutes from '../routes/healthRoutes.js';
import authRoutes from '../routes/authRoutes.js';
import customerRoutes from '../routes/customerRoutes.js';
import productTemplateRoutes from '../routes/productTemplateRoutes.js';
import orderRoutes from '../routes/orderRoutes.js';
import notificationRoutes from '../routes/notificationRoutes.js';
import dashboardRoutes from '../routes/dashboardRoutes.js';
import { notFoundHandler, errorHandler } from '../middleware/errorHandler.js';
import User from '../models/User.js';
import Customer from '../models/Customer.js';
import ProductTemplate from '../models/ProductTemplate.js';
import Order from '../models/Order.js';
import Notification from '../models/Notification.js';
import { assertSafeIntegerPaise } from './analytics.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/product-templates', productTemplateRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

const PORT = 5011;
const BASE_URL = `http://localhost:${PORT}`;

const istDate = (year, month, day, hour = 10, minute = 0) =>
  new Date(Date.UTC(year, month - 1, day, hour, minute, 0) - 330 * 60 * 1000);

const getCurrentIstParts = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  return {
    year: Number(parts.find((p) => p.type === 'year').value),
    month: Number(parts.find((p) => p.type === 'month').value),
    day: Number(parts.find((p) => p.type === 'day').value),
  };
};

const apiRequest = async (path, { method = 'GET', token = null, body } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  return { status: res.status, json };
};

const advanceApprovedOrder = async (
  orderId,
  token,
  {
    targetStatus,
    customerRevisionNumber = 1,
    completeProduction = false,
    fulfilmentMethod = 'COURIER',
    receivedBy = 'Customer',
  }
) => {
  const appRes = await apiRequest(`/api/orders/${orderId}/approval`, {
    method: 'PATCH',
    token,
    body: {
      approvalStatus: 'APPROVED',
      customerRevisionNumber,
      approvalChannel: 'WHATSAPP',
    },
  });
  assert.equal(appRes.status, 200);

  if (targetStatus === 'APPROVED_ONLY') return appRes.json.data.order;

  let res = await apiRequest(`/api/orders/${orderId}/status`, {
    method: 'PATCH',
    token,
    body: { status: 'CONFIRMED' },
  });
  assert.equal(res.status, 200);
  if (targetStatus === 'CONFIRMED') return res.json.data.order;

  res = await apiRequest(`/api/orders/${orderId}/status`, {
    method: 'PATCH',
    token,
    body: { status: 'IN_PROGRESS' },
  });
  assert.equal(res.status, 200);
  let order = res.json.data.order;

  if (completeProduction) {
    for (const item of order.items) {
      const prodRes = await apiRequest(
        `/api/orders/${orderId}/items/${item.id}/production`,
        {
          method: 'PATCH',
          token,
          body: { completedQuantity: item.quantity },
        }
      );
      assert.equal(prodRes.status, 200);
      order = prodRes.json.data.order;
    }
  }
  if (targetStatus === 'IN_PROGRESS') return order;

  res = await apiRequest(`/api/orders/${orderId}/status`, {
    method: 'PATCH',
    token,
    body: { status: 'READY_FOR_DELIVERY' },
  });
  assert.equal(res.status, 200);
  if (targetStatus === 'READY_FOR_DELIVERY') return res.json.data.order;

  if (fulfilmentMethod === 'CUSTOMER_PICKUP') {
    res = await apiRequest(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'AWAITING_PICKUP' },
    });
    assert.equal(res.status, 200);
    if (targetStatus === 'AWAITING_PICKUP') return res.json.data.order;

    res = await apiRequest(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'PICKED_UP', receivedBy },
    });
    assert.equal(res.status, 200);
    if (targetStatus === 'PICKED_UP') return res.json.data.order;
  } else {
    res = await apiRequest(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'DISPATCHED' },
    });
    assert.equal(res.status, 200);
    if (targetStatus === 'DISPATCHED') return res.json.data.order;

    res = await apiRequest(`/api/orders/${orderId}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'DELIVERED', receivedBy },
    });
    assert.equal(res.status, 200);
    if (targetStatus === 'DELIVERED') return res.json.data.order;
  }

  res = await apiRequest(`/api/orders/${orderId}/status`, {
    method: 'PATCH',
    token,
    body: { status: 'COMPLETED' },
  });
  assert.equal(res.status, 200);
  return res.json.data.order;
};

let server;

async function runDashboardTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(PORT);
  const createdUserIds = [];

  console.log('\n--- STARTING STEP 10: DASHBOARD & BUSINESS ANALYTICS TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';
    const todayIst = getCurrentIstParts();

    // Register two separate OWNER accounts
    const owner1Reg = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Dashboard Artisan One',
        email: `dash_owner1_${timestamp}@example.com`,
        password,
      },
    });
    assert.equal(owner1Reg.status, 201);
    const owner1Token = owner1Reg.json.data.token;
    const owner1Id = owner1Reg.json.data.user.id;
    createdUserIds.push(owner1Id);

    const owner2Reg = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Dashboard Artisan Two',
        email: `dash_owner2_${timestamp}@example.com`,
        password,
      },
    });
    assert.equal(owner2Reg.status, 201);
    const owner2Token = owner2Reg.json.data.token;
    const owner2Id = owner2Reg.json.data.user.id;
    createdUserIds.push(owner2Id);

    // -------------------------------------------------------------------------
    // GROUP 1: Empty State & Zero-Division Safety (Owner 2)
    // -------------------------------------------------------------------------
    console.log('1. Testing Empty Dashboard State & Zero-Denominator Null Safety...');
    const emptyDash = await apiRequest('/api/dashboard', { token: owner2Token });
    assert.equal(emptyDash.status, 200);
    assert.equal(emptyDash.json.data.overview.totalOrders, 0);
    assert.equal(emptyDash.json.data.overview.totalActiveOrders, 0);
    assert.equal(emptyDash.json.data.overview.totalPendingPayments, 0);
    assert.equal(emptyDash.json.data.orderAnalytics.completionRate, null);
    assert.equal(emptyDash.json.data.orderAnalytics.cancellationRate, null);
    assert.equal(emptyDash.json.data.productionAnalytics.overallProgressPercentage, null);
    assert.equal(emptyDash.json.data.financialAnalytics.estimatedOrderProfit, null);
    assert.equal(emptyDash.json.data.financialAnalytics.estimatedProfitMargin, null);
    assert.equal(emptyDash.json.data.fulfilmentAnalytics.onTimeDeliveryRate, null);
    assert.equal(emptyDash.json.data.fulfilmentAnalytics.averageDaysLate, null);

    // -------------------------------------------------------------------------
    // Setup Customers & Templates for Owner 1
    // -------------------------------------------------------------------------
    const cust1Res = await apiRequest('/api/customers', {
      method: 'POST',
      token: owner1Token,
      body: {
        name: 'Asha Menon',
        phone: '+91 9845099881',
        addresses: [
          {
            label: 'Home',
            addressLine1: '10 Silk Board',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560068',
            country: 'India',
            isDefault: true,
          },
        ],
      },
    });
    assert.equal(cust1Res.status, 201);
    const cust1Id = cust1Res.json.data.customer.id;
    const addr1Id = cust1Res.json.data.customer.addresses[0].id;

    const cust2Res = await apiRequest('/api/customers', {
      method: 'POST',
      token: owner1Token,
      body: { name: 'Vikram Rao', phone: '+91 9845099882' },
    });
    assert.equal(cust2Res.status, 201);

    const tmpl1Res = await apiRequest('/api/product-templates', {
      method: 'POST',
      token: owner1Token,
      body: {
        templateName: 'Zari Stole',
        category: 'Textiles',
        fields: [{ label: 'Color', type: 'text', required: true }],
      },
    });
    assert.equal(tmpl1Res.status, 201);
    const tmpl1Id = tmpl1Res.json.data.template.id;

    const tmpl2Res = await apiRequest('/api/product-templates', {
      method: 'POST',
      token: owner1Token,
      body: {
        templateName: 'Carved Cedar Bowl',
        category: 'Woodwork',
        fields: [{ label: 'Diameter', type: 'number', required: true }],
      },
    });
    assert.equal(tmpl2Res.status, 201);
    const tmpl2Id = tmpl2Res.json.data.template.id;

    const tmplInactiveRes = await apiRequest('/api/product-templates', {
      method: 'POST',
      token: owner1Token,
      body: {
        templateName: 'Archived Clay Lamp',
        category: 'Pottery',
        isActive: false,
        fields: [{ label: 'Finish', type: 'text', required: false }],
      },
    });
    assert.equal(tmplInactiveRes.status, 201);

    // -------------------------------------------------------------------------
    // Populate Lifecycle, Production, Deadline & Financial Scenarios
    // -------------------------------------------------------------------------
    const dueToday = istDate(todayIst.year, todayIst.month, todayIst.day, 15, 0);
    const dueTomorrow = istDate(todayIst.year, todayIst.month, todayIst.day + 1, 15, 0);
    const dueOverdue = istDate(todayIst.year, todayIst.month, todayIst.day - 2, 15, 0);
    const dueLater = istDate(todayIst.year, todayIst.month, todayIst.day + 5, 15, 0);

    // 1) NEW order: dueToday, PRICED INR 1000.00 (unapproved, 0/10 qty -> ratio test Part 1)
    const oNewRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId: cust1Id,
        productTemplateId: tmpl1Id,
        deliveryAddressId: addr1Id,
        expectedDeliveryDate: dueToday.toISOString(),
        items: [{ quantity: 10, unitPrice: 100, customizationValues: { Color: 'Crimson' } }],
      },
    });
    assert.equal(oNewRes.status, 201);
    const oNewId = oNewRes.json.data.order.id;
    await apiRequest(`/api/orders/${oNewId}/pricing`, {
      method: 'PATCH',
      token: owner1Token,
      body: { paymentDueDate: dueTomorrow.toISOString() },
    });

    // 2) IN_PROGRESS order: overdue (-2d), PRICED INR 2000.00, 10/90? Wait: let's make qty 90 completed 0 and Order 3 qty 10 completed 10 for exact 10/100=10% math!
    const oInProgRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId: cust1Id,
        productTemplateId: tmpl2Id,
        deliveryAddressId: addr1Id,
        expectedDeliveryDate: dueOverdue.toISOString(),
        items: [{ quantity: 80, unitPrice: 25, customizationValues: { Diameter: 12 } }],
      },
    });
    assert.equal(oInProgRes.status, 201);
    const oInProgId = oInProgRes.json.data.order.id;
    const inProgPrice = await apiRequest(`/api/orders/${oInProgId}/pricing`, {
      method: 'PATCH',
      token: owner1Token,
      body: { paymentDueDate: dueOverdue.toISOString() },
    });
    assert.equal(inProgPrice.status, 200);
    await advanceApprovedOrder(oInProgId, owner1Token, {
      targetStatus: 'IN_PROGRESS',
      customerRevisionNumber: inProgPrice.json.data.order.customerRevisionNumber,
      completeProduction: false,
    });
    // Record advance payment (INR 500) + MATERIAL expense (INR 300) + voided duplicate expense (INR 999)
    await apiRequest(`/api/orders/${oInProgId}/payments`, {
      method: 'POST',
      token: owner1Token,
      body: {
        amount: 500,
        paymentDate: new Date().toISOString(),
        paymentMethod: 'UPI',
        paymentType: 'ADVANCE',
      },
    });
    await apiRequest(`/api/orders/${oInProgId}/expenses`, {
      method: 'POST',
      token: owner1Token,
      body: {
        category: 'MATERIAL',
        description: 'Cedar wood block',
        amount: 300,
        expenseDate: new Date().toISOString(),
      },
    });
    const voidExpCreate = await apiRequest(`/api/orders/${oInProgId}/expenses`, {
      method: 'POST',
      token: owner1Token,
      body: {
        category: 'OTHER',
        description: 'Mistaken entry',
        amount: 999,
        expenseDate: new Date().toISOString(),
      },
    });
    await apiRequest(
      `/api/orders/${oInProgId}/expenses/${voidExpCreate.json.data.expense.id}/void`,
      { method: 'PATCH', token: owner1Token, body: { reason: 'Wrong order' } }
    );

    // 3) AWAITING_PICKUP order: 10/10 qty completed (100% on 10 units), dueTomorrow, scheduledPickup dueToday, CUSTOMER_PICKUP, PRICED INR 1500
    const oPickupRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId: cust1Id,
        productTemplateId: tmpl1Id,
        fulfilment: {
          method: 'CUSTOMER_PICKUP',
          pickupLocation: 'Studio Front Desk',
          scheduledPickupDate: dueToday.toISOString(),
        },
        expectedDeliveryDate: dueTomorrow.toISOString(),
        items: [{ quantity: 10, unitPrice: 150, customizationValues: { Color: 'Gold' } }],
      },
    });
    assert.equal(oPickupRes.status, 201);
    const oPickupId = oPickupRes.json.data.order.id;
    await advanceApprovedOrder(oPickupId, owner1Token, {
      targetStatus: 'AWAITING_PICKUP',
      completeProduction: true,
      fulfilmentMethod: 'CUSTOMER_PICKUP',
    });

    // Active totals across (1), (2), (3): 10 + 80 + 10 = 100 ordered, 0 + 0 + 10 = 10 completed -> 10.00% overall vs (0+0+100)/3 = 33.33% average!

    // 4) DELIVERED (fulfilled awaiting explicit completion): dueLater, PRICED INR 1200, delivered on time
    const oDeliveredRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId: cust1Id,
        productTemplateId: tmpl1Id,
        deliveryAddressId: addr1Id,
        fulfilment: { method: 'COURIER', courierName: 'DTDC' },
        expectedDeliveryDate: dueLater.toISOString(),
        items: [{ quantity: 2, unitPrice: 600, customizationValues: { Color: 'Emerald' } }],
      },
    });
    assert.equal(oDeliveredRes.status, 201);
    const oDeliveredId = oDeliveredRes.json.data.order.id;
    await advanceApprovedOrder(oDeliveredId, owner1Token, {
      targetStatus: 'DELIVERED',
      completeProduction: true,
      fulfilmentMethod: 'COURIER',
      receivedBy: 'Asha Menon',
    });

    // 5) COMPLETED order with outstanding payment balance & dueOverdue + late delivery: PRICED INR 800
    const oCompletedRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId: cust1Id,
        productTemplateId: tmpl2Id,
        deliveryAddressId: addr1Id,
        fulfilment: { method: 'LOCAL_DELIVERY' },
        expectedDeliveryDate: dueOverdue.toISOString(),
        items: [{ quantity: 1, unitPrice: 800, customizationValues: { Diameter: 18 } }],
      },
    });
    assert.equal(oCompletedRes.status, 201);
    const oCompletedId = oCompletedRes.json.data.order.id;
    const compPrice = await apiRequest(`/api/orders/${oCompletedId}/pricing`, {
      method: 'PATCH',
      token: owner1Token,
      body: { paymentDueDate: dueOverdue.toISOString() },
    });
    assert.equal(compPrice.status, 200);
    await advanceApprovedOrder(oCompletedId, owner1Token, {
      targetStatus: 'COMPLETED',
      customerRevisionNumber: compPrice.json.data.order.customerRevisionNumber,
      completeProduction: true,
      fulfilmentMethod: 'LOCAL_DELIVERY',
      receivedBy: 'Asha Menon',
    });

    // 6) CANCELLED order: PRICED INR 5000 (excluded from revenue!), WITH active payment INR 1000 retained & expense INR 200 (kept in cash flow!)
    const oCancelledRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId: cust1Id,
        productTemplateId: tmpl1Id,
        deliveryAddressId: addr1Id,
        expectedDeliveryDate: dueToday.toISOString(),
        items: [{ quantity: 5, unitPrice: 1000, customizationValues: { Color: 'Silver' } }],
      },
    });
    assert.equal(oCancelledRes.status, 201);
    const oCancelledId = oCancelledRes.json.data.order.id;
    await apiRequest(`/api/orders/${oCancelledId}/payments`, {
      method: 'POST',
      token: owner1Token,
      body: {
        amount: 1000,
        paymentDate: new Date().toISOString(),
        paymentMethod: 'BANK_TRANSFER',
        paymentType: 'ADVANCE',
      },
    });
    await apiRequest(`/api/orders/${oCancelledId}/expenses`, {
      method: 'POST',
      token: owner1Token,
      body: {
        category: 'PACKAGING',
        description: 'Custom box',
        amount: 200,
        expenseDate: new Date().toISOString(),
      },
    });
    const cancelRes = await apiRequest(`/api/orders/${oCancelledId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'CANCELLED', reason: 'Customer withdrew' },
    });
    assert.equal(cancelRes.status, 200);

    // 7) PARTIALLY_PRICED order WITHOUT deadline (status CONFIRMED? Keep it NEW so qty doesn't pollute 100? Actually let's check!)
    // Better: make PARTIALLY_PRICED order have quantity 1+1? No, check production first OR calculate expected totals cleanly:
    // Let's make Order 7 COMPLETED? No, unpriced active order -> wait: if Order 7 is NEW with 1 item priced + 1 item unpriced, qty is 2 -> active qty becomes 102! Let's check exact ratios!
    // Even cleaner: give Order 2 qty 78 instead? Or adjust expected assertion to exact 10 / 102? Wait: let's insert a PARTIALLY_PRICED order with NO_DEADLINE (`NEW`, qty 10 -> total active = 110) OR test exact `10 / 110 = 9.09%` vs order-level average!
    const oPartialRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId: cust1Id,
        productTemplateId: tmpl2Id,
        deliveryAddressId: addr1Id,
        items: [
          { quantity: 5, unitPrice: 200, customizationValues: { Diameter: 6 } },
          { quantity: 5, customizationValues: { Diameter: 8 } },
        ],
      },
    });
    assert.equal(oPartialRes.status, 201);

    // 8) Historical legacy COMPLETED & CANCELLED orders WITHOUT completedAt / cancelledAt event dates,
    //    with updatedAt artificially set to today (must NOT be substituted in period queries!).
    await Order.collection.insertMany([
      {
        ownerId: new mongoose.Types.ObjectId(owner1Id),
        orderNumber: `CF-HIST-COMP-${timestamp}`,
        customerId: new mongoose.Types.ObjectId(cust1Id),
        productTemplateId: new mongoose.Types.ObjectId(tmpl1Id),
        customerSnapshot: { name: 'Asha Menon', phone: '+91 9845099881', email: '' },
        templateSnapshot: {
          templateId: new mongoose.Types.ObjectId(tmpl1Id),
          templateName: 'Zari Stole',
          category: 'Textiles',
          fields: [],
        },
        items: [{ quantity: 1, unitPrice: 400, customizationValues: {} }], // legacy rupee unitPrice without unitPricePaise!
        status: 'COMPLETED',
        fulfilment: { method: 'COURIER' }, // missing completedAt & deliveredAt!
        createdAt: istDate(2025, 1, 10, 10, 0),
        updatedAt: new Date(), // updatedAt is TODAY!
      },
      {
        ownerId: new mongoose.Types.ObjectId(owner1Id),
        orderNumber: `CF-HIST-CANC-${timestamp}`,
        customerId: new mongoose.Types.ObjectId(cust1Id),
        productTemplateId: new mongoose.Types.ObjectId(tmpl2Id),
        customerSnapshot: { name: 'Asha Menon', phone: '+91 9845099881', email: '' },
        templateSnapshot: {
          templateId: new mongoose.Types.ObjectId(tmpl2Id),
          templateName: 'Carved Cedar Bowl',
          category: 'Woodwork',
          fields: [],
        },
        items: [{ quantity: 2, unitPrice: 300, customizationValues: {} }],
        status: 'CANCELLED', // missing cancelledAt!
        createdAt: istDate(2025, 1, 11, 10, 0),
        updatedAt: new Date(), // updatedAt is TODAY!
      },
    ]);

    // -------------------------------------------------------------------------
    // GROUP 2: Overview Endpoint Assertions
    // -------------------------------------------------------------------------
    console.log('2. Verifying Dashboard Overview & Fulfilled vs Completed Distinctions...');
    const dashRes = await apiRequest('/api/dashboard', { token: owner1Token });
    assert.equal(dashRes.status, 200);
    const {
      overview,
      orderAnalytics,
      productionAnalytics,
      deadlineAnalytics,
      financialAnalytics,
      fulfilmentAnalytics,
    } = dashRes.json.data;

    assert.equal(overview.totalOrders, 9);
    assert.equal(overview.newOrders, 2); // oNew + oPartial
    assert.equal(overview.inProgressOrders, 1); // oInProg
    assert.equal(overview.awaitingPickupOrders, 1); // oPickup
    assert.equal(overview.deliveredOrders, 1); // oDelivered
    assert.equal(overview.completedOrders, 2); // oCompleted + CF-HIST-COMP
    assert.equal(overview.cancelledOrders, 2); // oCancelled + CF-HIST-CANC
    assert.equal(overview.totalActiveOrders, 4); // oNew + oPartial + oInProg + oPickup
    assert.equal(overview.fulfilledAwaitingCompletionOrders, 1); // oDelivered
    assert.equal(overview.fulfilledOrders, 3); // oDelivered + oCompleted + CF-HIST-COMP
    assert.equal(overview.totalCustomers, 2);
    assert.equal(overview.activeProductTemplates, 2); // excludes inactive Clay Lamp!
    assert.equal(overview.ordersDueToday, 1); // oNew
    assert.equal(overview.overdueOrders, 1); // oInProg
    assert.equal(overview.upcomingDeadlines, 1); // oPickup (dueTomorrow)
    assert.ok(overview.unreadNotifications >= 2);
    assert.ok(overview.activeUrgentNotifications >= 2);

    // -------------------------------------------------------------------------
    // GROUP 3: Order Analytics, Trends & Historical Unknown-Date Rules
    // -------------------------------------------------------------------------
    console.log('3. Verifying Order Analytics, Period Filters & No-updatedAt Substitution...');
    assert.equal(orderAnalytics.countByStatus.COMPLETED, 2);
    assert.equal(orderAnalytics.countByStatus.CANCELLED, 2);
    assert.equal(orderAnalytics.unknownCompletionDateCount, 1); // CF-HIST-COMP
    assert.equal(orderAnalytics.unknownCancellationDateCount, 1); // CF-HIST-CANC
    assert.equal(orderAnalytics.countByProductTemplate.length, 2);

    // Filter to TODAY using preset=TODAY -> historical orders from 2025 whose updatedAt is today MUST NOT count!
    const todayOrdersRes = await apiRequest(
      '/api/dashboard/orders?preset=TODAY&trendGranularity=MONTH',
      { token: owner1Token }
    );
    assert.equal(todayOrdersRes.status, 200);
    const todayOA = todayOrdersRes.json.data.orderAnalytics;
    assert.equal(todayOA.ordersCreatedInPeriod, 7);
    assert.equal(todayOA.ordersCompletedInPeriod, 1, 'Only oCompleted with real completedAt counts; updatedAt excluded');
    assert.equal(todayOA.ordersCancelledInPeriod, 1, 'Only oCancelled with real cancelledAt counts; updatedAt excluded');
    assert.equal(todayOA.unknownCompletionDateCount, 1);
    assert.equal(todayOA.unknownCancellationDateCount, 1);
    assert.equal(todayOA.orderCreationTrends.length, 1);
    assert.equal(todayOA.orderCreationTrends[0].count, 7);

    // -------------------------------------------------------------------------
    // GROUP 4: Production Analytics (Ratio vs Average, Legacy Safe Handling)
    // -------------------------------------------------------------------------
    console.log('4. Verifying Production Analytics Ratio & Template Workload...');
    // Active orders: oNew (10 qty, 0 done), oPartial (10 qty, 0 done), oInProg (80 qty, 0 done), oPickup (10 qty, 10 done)
    // Total = 110 ordered, 10 completed, 100 remaining => 10/110 = 9.09% (average of 0,0,0,100 would be 25%)
    assert.equal(productionAnalytics.activeProductionOrderCount, 4);
    assert.equal(productionAnalytics.totalOrderedQuantity, 110);
    assert.equal(productionAnalytics.totalCompletedQuantity, 10);
    assert.equal(productionAnalytics.remainingQuantity, 100);
    assert.equal(productionAnalytics.ordersAwaitingProduction, 3);
    assert.equal(productionAnalytics.ordersInProduction, 0);
    assert.equal(productionAnalytics.ordersCompletedProduction, 1);
    assert.equal(productionAnalytics.overallProgressPercentage, 9.09);
    assert.equal(productionAnalytics.workloadByProductTemplate.length, 2);

    // -------------------------------------------------------------------------
    // GROUP 5: Deadline Analytics (Filter Independence, Urgency Sort & Completed Pay)
    // -------------------------------------------------------------------------
    console.log('5. Verifying Deadline Analytics Independence, Lightweight Cards & Sorting...');
    const deadlinesFilteredRes = await apiRequest(
      '/api/dashboard/deadlines?startDate=2020-01-01&endDate=2020-01-02&deadlineLimit=10',
      { token: owner1Token }
    );
    assert.equal(deadlinesFilteredRes.status, 200);
    const dl = deadlinesFilteredRes.json.data.deadlineAnalytics;
    assert.equal(dl.counts.dueToday, 1);
    assert.equal(dl.counts.dueTomorrow, 1);
    assert.equal(dl.counts.overdueOrders, 1);
    assert.equal(dl.counts.ordersWithoutDeadlines, 1); // oPartial
    assert.equal(dl.counts.upcomingCustomerPickups, 1); // oPickup
    // Overdue payment orders: oInProg (pending 1500, due -2d) AND oCompleted (pending 800, due -2d)!
    assert.equal(dl.counts.overduePaymentOrders, 2);
    assert.equal(dl.counts.upcomingPaymentDeadlines, 1); // oNew (dueTomorrow)

    // Verify lightweight card structure
    const card = dl.overdueOrders[0];
    assert.equal(card.orderId, oInProgId);
    assert.equal(card.customerName, 'Asha Menon');
    assert.equal(card.productTemplateName, 'Carved Cedar Bowl');
    assert.equal(card.daysOverdue, 2);
    assert.equal(card.pendingPayment, 1500);
    assert.equal(card.pendingPaymentPaise, 150000);

    // -------------------------------------------------------------------------
    // GROUP 6: Financial Analytics (Paise Accuracy, Value Distinctions & Overflow)
    // -------------------------------------------------------------------------
    console.log('6. Verifying Financial Analytics Paise Precision, Distinctions & Fulfilment...');
    // Priced non-cancelled orders:
    // oNew: 1000 (not approved)
    // oInProg: 2000 (approved)
    // oPickup: 1500 (approved)
    // oDelivered: 1200 (approved, fulfilled)
    // oCompleted: 800 (approved, fulfilled, completed)
    // CF-HIST-COMP: 400 (legacy rupee unitPrice -> 40000 paise, unapproved since approvalStatus defaults PENDING, fulfilled, completed)
    // Total Priced Value = 1000 + 2000 + 1500 + 1200 + 800 + 400 = 6900 (690000 paise)
    // Approved Priced Value = 2000 + 1500 + 1200 + 800 = 5500 (550000 paise)
    // Fulfilled Value = 1200 + 800 + 400 = 2400 (240000 paise)
    // Completed Value = 800 + 400 = 1200 (120000 paise)
    // Cancelled: oCancelled (5000 excluded from revenue, 1000 retained payment, 200 expense kept!)
    // Payments received = 500 (oInProg) + 1000 (oCancelled) = 1500 (150000 paise)
    // Expenses = 300 (oInProg MATERIAL) + 200 (oCancelled PACKAGING) = 500 (50000 paise; 999 voided excluded!)
    // Net cash flow = 1500 - 500 = 1000 (100000 paise)
    // Pending payments = 1000 (oNew) + 1500 (oInProg) + 1500 (oPickup) + 1200 (oDelivered) + 800 (oCompleted) + 400 (CF-HIST-COMP) = 6400
    assert.equal(financialAnalytics.pricedOrderCount, 6);
    assert.equal(financialAnalytics.partiallyPricedOrderCount, 1);
    assert.equal(financialAnalytics.totalPricedOrderValuePaise, 690000);
    assert.equal(financialAnalytics.totalPricedOrderValue, 6900);
    assert.equal(financialAnalytics.approvedOrderValuePaise, 550000);
    assert.equal(financialAnalytics.fulfilledOrderValuePaise, 240000);
    assert.equal(financialAnalytics.completedOrderValuePaise, 120000);
    assert.equal(financialAnalytics.totalPaymentsReceivedPaise, 150000);
    assert.equal(financialAnalytics.totalPendingPaymentsPaise, 640000);
    assert.equal(financialAnalytics.retainedCustomerFundsPaise, 100000);
    assert.equal(financialAnalytics.totalRecordedExpensesPaise, 50000);
    assert.equal(financialAnalytics.expensesByCategory.MATERIAL, 300);
    assert.equal(financialAnalytics.expensesByCategory.PACKAGING, 200);
    assert.equal(financialAnalytics.netRecordedCashFlowPaise, 100000);
    assert.equal(financialAnalytics.estimatedOrderProfitPaise, 690000 - 30000);
    assert.equal(financialAnalytics.excludedRecords.voidedExpenseCount, 1);

    // Fulfilment analytics check
    // Fulfilled orders: oDelivered (onTime true), oCompleted (due -2d, delivered today -> late 2d), CF-HIST-COMP (unknown perf)
    assert.equal(fulfilmentAnalytics.fulfilledCount, 3);
    assert.equal(fulfilmentAnalytics.onTimeCount, 1);
    assert.equal(fulfilmentAnalytics.lateCount, 1);
    assert.equal(fulfilmentAnalytics.unknownPerformanceCount, 1);
    assert.equal(fulfilmentAnalytics.onTimeDeliveryRate, 50);
    assert.equal(fulfilmentAnalytics.averageDaysLate, 2);

    // Safe integer paise limit guard check
    assert.throws(() => assertSafeIntegerPaise(Number.MAX_SAFE_INTEGER + 1, 'test'), /safe integer/);

    // -------------------------------------------------------------------------
    // GROUP 7: Security, Owner Isolation & Query Validation
    // -------------------------------------------------------------------------
    console.log('7. Testing Unauthenticated Rejection, Isolation, Read-Only Enforcement & Query Validation...');

    assert.equal((await apiRequest('/api/dashboard')).status, 401);
    assert.equal((await apiRequest('/api/dashboard', { method: 'POST', token: owner1Token, body: {} })).status, 404);
    assert.equal((await apiRequest('/api/dashboard/finance', { method: 'PATCH', token: owner1Token, body: {} })).status, 404);

    // Owner 2 remains completely isolated from Owner 1's newly created records
    const owner2Overview = await apiRequest('/api/dashboard/overview', { token: owner2Token });
    assert.equal(owner2Overview.status, 200);
    assert.equal(owner2Overview.json.data.overview.totalOrders, 0);

    // Invalid query params rejected with 400
    assert.equal((await apiRequest('/api/dashboard?preset=INVALID', { token: owner1Token })).status, 400);
    assert.equal((await apiRequest('/api/dashboard?trendGranularity=HOURLY', { token: owner1Token })).status, 400);
    assert.equal((await apiRequest('/api/dashboard?startDate=2026-02-31', { token: owner1Token })).status, 400);
    assert.equal((await apiRequest('/api/dashboard?startDate=2026-12-01&endDate=2026-11-01', { token: owner1Token })).status, 400);
    assert.equal((await apiRequest('/api/dashboard?deadlineLimit=500', { token: owner1Token })).status, 400);

    console.log('\nALL STEP 10 DASHBOARD & BUSINESS ANALYTICS TESTS PASSED!\n');
  } finally {
    const objIds = createdUserIds.map((id) => new mongoose.Types.ObjectId(id));
    if (objIds.length > 0) {
      await Notification.deleteMany({ ownerId: { $in: objIds } });
      await Order.deleteMany({ ownerId: { $in: objIds } });
      await ProductTemplate.deleteMany({ ownerId: { $in: objIds } });
      await Customer.deleteMany({ ownerId: { $in: objIds } });
      await User.deleteMany({ _id: { $in: objIds } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.connection.close();
  }
}

runDashboardTests().catch((error) => {
  console.error('\nSTEP 10 DASHBOARD TESTS FAILED:', error);
  process.exit(1);
});
