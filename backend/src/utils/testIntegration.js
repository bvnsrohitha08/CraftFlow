import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import User from '../models/User.js';
import ArtisanProfile from '../models/ArtisanProfile.js';
import Customer from '../models/Customer.js';
import ProductTemplate from '../models/ProductTemplate.js';
import Order from '../models/Order.js';
import Notification from '../models/Notification.js';
import { toCalendarDateString } from './deadline.js';
import { shiftCalendarDateString } from './calendar.js';

dotenv.config();

const TEST_MONGO_URI =
  process.env.MONGO_URI_TEST || 'mongodb://localhost:27017/craftflow_step12_integration';
const PORT = 5013;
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

const apiRequest = async (path, { method = 'GET', token = null, body, headers: extraHeaders = {} } = {}) => {
  const headers = { ...extraHeaders };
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

let server;

async function runIntegrationTests() {
  await mongoose.connect(TEST_MONGO_URI);
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to isolated integration test MongoDB');
  }

  const app = createApp({ authRateLimitMax: 200 });
  server = app.listen(PORT);

  const createdUserIds = [];

  console.log('\n--- STARTING STEP 12: END-TO-END INTEGRATION TESTS ---\n');

  try {
    const timestamp = Date.now();
    const todayIst = getCurrentIstParts();
    const todayCal = toCalendarDateString(new Date(), 'Asia/Kolkata');
    const plus1 = shiftCalendarDateString(todayCal, 1);
    const plus2 = shiftCalendarDateString(todayCal, 2);
    const plus5 = shiftCalendarDateString(todayCal, 5);
    const email = `e2e_artisan_${timestamp}@example.com`;
    const password = 'E2EPassword@123';

    // 1. Register artisan
    console.log('1–6. Registering artisan, logging in, creating profile, customer, addresses & template...');
    const regRes = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: { name: 'Ananya Crafts', email, password },
    });
    assert.equal(regRes.status, 201);
    const ownerId = regRes.json.data.user.id;
    createdUserIds.push(ownerId);

    // 2. Log in & obtain JWT token
    const loginRes = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    assert.equal(loginRes.status, 200);
    const token = loginRes.json.data.token;
    assert.ok(token);

    // 3. Create artisan business profile
    const profRes = await apiRequest('/api/artisan-profile', {
      method: 'POST',
      token,
      body: {
        businessName: 'Ananya Handloom Atelier',
        craftCategory: 'Handloom Textiles',
        contactEmail: email,
        contactPhone: '+91 9845012345',
        city: 'Mysuru',
        state: 'Karnataka',
        country: 'India',
      },
    });
    assert.equal(profRes.status, 201);

    // 4. Register a customer
    const custRes = await apiRequest('/api/customers', {
      method: 'POST',
      token,
      body: {
        name: 'Rohan Sharma',
        phone: '+91 9811122233',
        email: 'rohan.customer@example.com',
      },
    });
    assert.equal(custRes.status, 201);
    const customerId = custRes.json.data.customer.id;

    // 5. Add customer delivery addresses
    const addr1Res = await apiRequest(`/api/customers/${customerId}/addresses`, {
      method: 'POST',
      token,
      body: {
        label: 'Home',
        recipientName: 'Rohan Sharma',
        phone: '+91 9811122233',
        addressLine1: '101 Lotus Residency',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'India',
        isDefault: true,
      },
    });
    assert.equal(addr1Res.status, 201);
    const homeAddressId = addr1Res.json.data.address.id;

    const addr2Res = await apiRequest(`/api/customers/${customerId}/addresses`, {
      method: 'POST',
      token,
      body: {
        label: 'Office',
        addressLine1: '202 Tech Park',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560037',
        country: 'India',
      },
    });
    assert.equal(addr2Res.status, 201);

    // 6. Create dynamic product template
    const tmplRes = await apiRequest('/api/product-templates', {
      method: 'POST',
      token,
      body: {
        templateName: 'Custom Zari Saree',
        category: 'Sarees',
        fields: [
          { label: 'Color', type: 'text', required: true },
          { label: 'Border Style', type: 'select', required: true, options: ['Temple', 'Floral'] },
          { label: 'Blouse Included', type: 'checkbox', required: false },
        ],
      },
    });
    assert.equal(tmplRes.status, 201);
    const templateId = tmplRes.json.data.template.id;

    // 7. Create a customized order containing multiple items
    console.log('7–16. Creating multi-item order, modifying, approving, scheduling, financing & completing production...');
    const orderDeliveryDate = istDate(todayIst.year, todayIst.month, todayIst.day + 5, 16, 0);
    const paymentDueDate = istDate(todayIst.year, todayIst.month, todayIst.day + 6, 16, 0);
    const order1CreateRes = await apiRequest('/api/orders', {
      method: 'POST',
      token,
      body: {
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: homeAddressId,
        expectedDeliveryDate: orderDeliveryDate.toISOString(),
        fulfilment: { method: 'COURIER', courierName: 'BlueDart' },
        deliveryCharges: 200,
        paymentDueDate: paymentDueDate.toISOString(),
        items: [
          {
            quantity: 2,
            unitPrice: 2500,
            customizationValues: { Color: 'Crimson', 'Border Style': 'Temple', 'Blouse Included': true },
          },
          {
            quantity: 1,
            unitPrice: 3000,
            customizationValues: { Color: 'Ivory', 'Border Style': 'Floral', 'Blouse Included': false },
          },
        ],
      },
    });
    assert.equal(order1CreateRes.status, 201);
    const order1 = order1CreateRes.json.data.order;
    const order1Id = order1.id;
    assert.equal(order1.pricing.finalOrderAmount, 8200); // (5000 + 3000) + 200 delivery

    // 8. Modify order customization requirements
    const modRes = await apiRequest(`/api/orders/${order1Id}`, {
      method: 'PATCH',
      token,
      body: {
        modificationReason: 'Customer updated first saree shade to Maroon',
        items: [
          {
            id: order1.items[0].id,
            quantity: 2,
            unitPrice: 2500,
            customizationValues: { Color: 'Maroon', 'Border Style': 'Temple', 'Blouse Included': true },
          },
          {
            id: order1.items[1].id,
            quantity: 1,
            unitPrice: 3000,
            customizationValues: { Color: 'Ivory', 'Border Style': 'Floral', 'Blouse Included': false },
          },
        ],
      },
    });
    assert.equal(modRes.status, 200);
    const modOrder = modRes.json.data.order;
    assert.equal(modOrder.customerRevisionNumber, 2);

    // 9. Record manual customer approval
    const approveRes = await apiRequest(`/api/orders/${order1Id}/approval`, {
      method: 'PATCH',
      token,
      body: {
        approvalStatus: 'APPROVED',
        customerRevisionNumber: 2,
        approvalChannel: 'WHATSAPP',
        approvalNotes: 'Approved updated maroon swatch',
      },
    });
    assert.equal(approveRes.status, 200);

    // 10. Confirm the order
    const confRes = await apiRequest(`/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'CONFIRMED' },
    });
    assert.equal(confRes.status, 200);

    // 11. Assign production schedule (approval preserved, status stays CONFIRMED)
    const schedRes = await apiRequest(`/api/orders/${order1Id}/schedule`, {
      method: 'PATCH',
      token,
      body: {
        plannedStartDate: plus1,
        plannedEndDate: plus2,
        schedulingNotes: 'Loom 2 priority weave',
      },
    });
    assert.equal(schedRes.status, 200);
    assert.equal(schedRes.json.data.order.status, 'CONFIRMED');
    assert.equal(schedRes.json.data.order.approvalStatus, 'APPROVED');

    // 12. Record advance payment (INR 3200 via idempotencyKey)
    const advPayRes = await apiRequest(`/api/orders/${order1Id}/payments`, {
      method: 'POST',
      token,
      body: {
        amount: 3200,
        paymentDate: new Date().toISOString(),
        paymentMethod: 'UPI',
        paymentType: 'ADVANCE',
        idempotencyKey: `adv-${timestamp}`,
      },
    });
    assert.equal(advPayRes.status, 201);

    // 13. Start production
    const inProgRes = await apiRequest(`/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'IN_PROGRESS' },
    });
    assert.equal(inProgRes.status, 200);

    // 14. Record item-level production progress (partial on item 1)
    const partProdRes = await apiRequest(
      `/api/orders/${order1Id}/items/${order1.items[0].id}/production`,
      {
        method: 'PATCH',
        token,
        body: { completedQuantity: 1, productionNotes: 'First maroon saree woven' },
      }
    );
    assert.equal(partProdRes.status, 200);

    // 15. Record production expenses (MATERIAL 1800 + LABOUR 1200 + PACKAGING 200)
    await apiRequest(`/api/orders/${order1Id}/expenses`, {
      method: 'POST',
      token,
      body: {
        category: 'MATERIAL',
        description: 'Pure silk yarn & zari',
        amount: 1800,
        expenseDate: new Date().toISOString(),
      },
    });
    await apiRequest(`/api/orders/${order1Id}/expenses`, {
      method: 'POST',
      token,
      body: {
        category: 'LABOUR',
        description: 'Master weaver wage',
        amount: 1200,
        expenseDate: new Date().toISOString(),
      },
    });

    // 16. Complete production (all remaining items to 100%)
    await apiRequest(`/api/orders/${order1Id}/items/${order1.items[0].id}/production`, {
      method: 'PATCH',
      token,
      body: { completedQuantity: 2 },
    });
    const compItem2Res = await apiRequest(
      `/api/orders/${order1Id}/items/${order1.items[1].id}/production`,
      {
        method: 'PATCH',
        token,
        body: { completedQuantity: 1 },
      }
    );
    assert.equal(compItem2Res.status, 200);
    assert.equal(compItem2Res.json.data.order.productionSummary.productionStatus, 'COMPLETED');

    // 17. Mark order as READY_FOR_DELIVERY
    console.log('17–26. Fulfilling, completing, settling payment & verifying finance, dashboard, notifications & calendar...');
    assert.equal(
      (await apiRequest(`/api/orders/${order1Id}/status`, { method: 'PATCH', token, body: { status: 'READY_FOR_DELIVERY' } })).status,
      200
    );

    // 18. Record fulfilment details (trackingNumber)
    assert.equal(
      (await apiRequest(`/api/orders/${order1Id}/fulfilment`, {
        method: 'PATCH',
        token,
        body: { courierName: 'BlueDart', trackingNumber: `BD-${timestamp}` },
      })).status,
      200
    );

    // 19. Dispatch order
    assert.equal(
      (await apiRequest(`/api/orders/${order1Id}/status`, { method: 'PATCH', token, body: { status: 'DISPATCHED' } })).status,
      200
    );

    // 20. Deliver order
    assert.equal(
      (await apiRequest(`/api/orders/${order1Id}/status`, {
        method: 'PATCH',
        token,
        body: { status: 'DELIVERED', receivedBy: 'Rohan Sharma' },
      })).status,
      200
    );

    // 21. Complete order
    assert.equal(
      (await apiRequest(`/api/orders/${order1Id}/status`, { method: 'PATCH', token, body: { status: 'COMPLETED' } })).status,
      200
    );

    // 22. Record remaining payment (INR 5000) -> full INR 8200 received!
    const finalPayRes = await apiRequest(`/api/orders/${order1Id}/payments`, {
      method: 'POST',
      token,
      body: {
        amount: 5000,
        paymentDate: new Date().toISOString(),
        paymentMethod: 'BANK_TRANSFER',
        paymentType: 'FINAL',
      },
    });
    assert.equal(finalPayRes.status, 201);

    // 23. Verify final financial calculations
    const finRes = await apiRequest(`/api/orders/${order1Id}/finance`, { token });
    assert.equal(finRes.status, 200);
    const fin = finRes.json.data;
    assert.equal(fin.paymentSummary.finalOrderAmountPaise, 820000);
    assert.equal(fin.paymentSummary.totalReceivedPaise, 820000);
    assert.equal(fin.paymentSummary.pendingBalancePaise, 0);
    assert.equal(fin.paymentSummary.paymentStatus, 'PAID');
    assert.equal(fin.expenseSummary.totalExpensesPaise, 300000);
    assert.equal(fin.profitability.estimatedOrderProfitPaise, 520000);
    assert.equal(fin.profitability.netRecordedCashFlowPaise, 520000);

    // 24. Verify dashboard statistics
    const dashRes = await apiRequest('/api/dashboard', { token });
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.json.data.overview.totalOrders, 1);
    assert.equal(dashRes.json.data.overview.completedOrders, 1);
    assert.equal(dashRes.json.data.overview.totalPendingPaymentsPaise, 0);
    assert.equal(dashRes.json.data.financialAnalytics.completedOrderValuePaise, 820000);
    assert.equal(dashRes.json.data.fulfilmentAnalytics.onTimeDeliveryRate, 100);

    // 25. Verify notification resolution for Order 1
    const activeNotifsRes = await apiRequest(`/api/notifications?orderId=${order1Id}&isResolved=false`, { token });
    assert.equal(activeNotifsRes.status, 200);
    assert.equal(activeNotifsRes.json.data.notifications.length, 0);

    // 26. Verify calendar updates (no active ORDER_DEADLINE / PAYMENT_DUE / PRODUCTION events in default view, but present under eventStatus=COMPLETED)
    const activeCalRes = await apiRequest(
      `/api/calendar/events?view=custom&startDate=${todayCal}&endDate=${shiftCalendarDateString(todayCal, 10)}`,
      { token }
    );
    assert.equal(activeCalRes.status, 200);
    assert.equal(activeCalRes.json.data.totalEvents, 0);

    const compCalRes = await apiRequest(
      `/api/calendar/events?view=custom&startDate=${todayCal}&endDate=${shiftCalendarDateString(todayCal, 10)}&eventStatus=COMPLETED`,
      { token }
    );
    assert.equal(compCalRes.status, 200);
    assert.ok(compCalRes.json.data.totalEvents >= 3);

    // Snapshot Order 1 state before Step 27 & Customer/Order modifications
    const snapshotOrder1Before = (await apiRequest(`/api/orders/${order1Id}`, { token })).json.data.order;

    // 27. Create another order for the same customer (+ update customer phone)
    console.log('27–28. Creating second order, updating customer, and verifying historical Order 1 immutability...');
    await apiRequest(`/api/customers/${customerId}`, {
      method: 'PATCH',
      token,
      body: { phone: '+91 9999988888' },
    });

    const order2Res = await apiRequest('/api/orders', {
      method: 'POST',
      token,
      body: {
        customerId,
        productTemplateId: templateId,
        fulfilment: {
          method: 'CUSTOMER_PICKUP',
          pickupLocation: 'Atelier Front Desk',
          scheduledPickupDate: istDate(todayIst.year, todayIst.month, todayIst.day + 1, 12, 0).toISOString(),
        },
        items: [
          {
            quantity: 1,
            unitPrice: 1800,
            customizationValues: { Color: 'Emerald', 'Border Style': 'Floral' },
          },
        ],
      },
    });
    assert.equal(order2Res.status, 201);
    const order2 = order2Res.json.data.order;
    assert.notEqual(order2.orderNumber, order1.orderNumber);
    assert.equal(order2.customerSnapshot.phone, '+91 9999988888');

    // 28. Confirm previous order record remains completely unchanged
    const snapshotOrder1After = (await apiRequest(`/api/orders/${order1Id}`, { token })).json.data.order;
    assert.equal(snapshotOrder1After.customerSnapshot.phone, '+91 9811122233');
    assert.equal(snapshotOrder1After.status, snapshotOrder1Before.status);
    assert.equal(snapshotOrder1After.pricing.finalOrderAmountPaise, snapshotOrder1Before.pricing.finalOrderAmountPaise);
    assert.equal(snapshotOrder1After.items[0].customizationValues.Color, 'Maroon');

    // Execute full Customer Pickup workflow on Order 2 -> AWAITING_PICKUP -> PICKED_UP -> COMPLETED
    console.log('29. Verifying Customer Pickup & Local Delivery workflows...');
    await apiRequest(`/api/orders/${order2.id}/approval`, {
      method: 'PATCH',
      token,
      body: { approvalStatus: 'APPROVED', customerRevisionNumber: 1, approvalChannel: 'IN_PERSON' },
    });
    await apiRequest(`/api/orders/${order2.id}/status`, { method: 'PATCH', token, body: { status: 'CONFIRMED' } });
    await apiRequest(`/api/orders/${order2.id}/status`, { method: 'PATCH', token, body: { status: 'IN_PROGRESS' } });
    await apiRequest(`/api/orders/${order2.id}/items/${order2.items[0].id}/production`, {
      method: 'PATCH',
      token,
      body: { completedQuantity: 1 },
    });
    await apiRequest(`/api/orders/${order2.id}/status`, { method: 'PATCH', token, body: { status: 'READY_FOR_DELIVERY' } });
    await apiRequest(`/api/orders/${order2.id}/status`, { method: 'PATCH', token, body: { status: 'AWAITING_PICKUP' } });

    const pickupCal = await apiRequest(`/api/calendar/events?view=day&date=${plus1}&eventType=CUSTOMER_PICKUP`, { token });
    assert.equal(pickupCal.status, 200);
    assert.equal(pickupCal.json.data.totalEvents, 1);

    await apiRequest(`/api/orders/${order2.id}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'PICKED_UP', receivedBy: 'Rohan Sharma' },
    });
    const pickComplete = await apiRequest(`/api/orders/${order2.id}/status`, { method: 'PATCH', token, body: { status: 'COMPLETED' } });
    assert.equal(pickComplete.status, 200);

    // Execute Local Delivery workflow on Order 3
    const order3Res = await apiRequest('/api/orders', {
      method: 'POST',
      token,
      body: {
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: homeAddressId,
        fulfilment: {
          method: 'LOCAL_DELIVERY',
          deliveryPersonName: 'Suresh',
          deliveryPersonPhone: '+91 9740011223',
        },
        items: [
          {
            quantity: 1,
            unitPrice: 2000,
            customizationValues: { Color: 'Peacock', 'Border Style': 'Temple' },
          },
        ],
      },
    });
    assert.equal(order3Res.status, 201);
    const order3 = order3Res.json.data.order;
    await apiRequest(`/api/orders/${order3.id}/approval`, {
      method: 'PATCH',
      token,
      body: { approvalStatus: 'APPROVED', customerRevisionNumber: 1, approvalChannel: 'PHONE' },
    });
    await apiRequest(`/api/orders/${order3.id}/status`, { method: 'PATCH', token, body: { status: 'CONFIRMED' } });
    await apiRequest(`/api/orders/${order3.id}/status`, { method: 'PATCH', token, body: { status: 'IN_PROGRESS' } });
    await apiRequest(`/api/orders/${order3.id}/items/${order3.items[0].id}/production`, {
      method: 'PATCH',
      token,
      body: { completedQuantity: 1 },
    });
    await apiRequest(`/api/orders/${order3.id}/status`, { method: 'PATCH', token, body: { status: 'READY_FOR_DELIVERY' } });
    await apiRequest(`/api/orders/${order3.id}/status`, { method: 'PATCH', token, body: { status: 'DISPATCHED' } });
    await apiRequest(`/api/orders/${order3.id}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'DELIVERED', receivedBy: 'Rohan Sharma' },
    });
    const localComplete = await apiRequest(`/api/orders/${order3.id}/status`, { method: 'PATCH', token, body: { status: 'COMPLETED' } });
    assert.equal(localComplete.status, 200);

    console.log('\nALL STEP 12 END-TO-END INTEGRATION TESTS PASSED!\n');
  } finally {
    const objIds = createdUserIds.map((id) => new mongoose.Types.ObjectId(id));
    if (objIds.length > 0) {
      await Notification.deleteMany({ ownerId: { $in: objIds } });
      await Order.deleteMany({ ownerId: { $in: objIds } });
      await ProductTemplate.deleteMany({ ownerId: { $in: objIds } });
      await Customer.deleteMany({ ownerId: { $in: objIds } });
      await ArtisanProfile.deleteMany({ ownerId: { $in: objIds } });
      await User.deleteMany({ _id: { $in: objIds } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.connection.close();
  }
}

runIntegrationTests().catch((error) => {
  console.error('\nSTEP 12 INTEGRATION TESTS FAILED:', error);
  process.exit(1);
});
