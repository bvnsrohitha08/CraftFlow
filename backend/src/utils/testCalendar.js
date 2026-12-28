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
import calendarRoutes from '../routes/calendarRoutes.js';
import { notFoundHandler, errorHandler } from '../middleware/errorHandler.js';
import User from '../models/User.js';
import Customer from '../models/Customer.js';
import ProductTemplate from '../models/ProductTemplate.js';
import Order from '../models/Order.js';
import Notification from '../models/Notification.js';
import { toCalendarDateString } from './deadline.js';
import {
  buildOrderCalendarEvents,
  parseCalendarQuery,
  shiftCalendarDateString,
} from './calendar.js';
import { saveOrderAtomically } from '../services/orderService.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/product-templates', productTemplateRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/calendar', calendarRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

const PORT = 5012;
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

let server;

async function runCalendarTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(PORT);
  const createdUserIds = [];

  console.log('\n--- STARTING STEP 11: CALENDAR & ORDER SCHEDULING TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';
    const todayIst = getCurrentIstParts();
    const todayCal = toCalendarDateString(new Date(), 'Asia/Kolkata');

    // Register two separate OWNER accounts
    const owner1Reg = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Calendar Artisan One',
        email: `cal_owner1_${timestamp}@example.com`,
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
        name: 'Calendar Artisan Two',
        email: `cal_owner2_${timestamp}@example.com`,
        password,
      },
    });
    assert.equal(owner2Reg.status, 201);
    const owner2Token = owner2Reg.json.data.token;
    const owner2Id = owner2Reg.json.data.user.id;
    createdUserIds.push(owner2Id);

    // -------------------------------------------------------------------------
    // GROUP 1: Empty Calendar, Views (Day/Monday-Week/Month/Custom) & Timezone
    // -------------------------------------------------------------------------
    console.log('1. Testing Empty Calendar, Day/Week/Month/Custom Views & Timezone Boundaries...');

    const emptyCalRes = await apiRequest('/api/calendar/events?view=week', { token: owner2Token });
    assert.equal(emptyCalRes.status, 200);
    assert.equal(emptyCalRes.json.data.totalEvents, 0);
    assert.equal(emptyCalRes.json.data.days.length, 0);
    assert.equal(emptyCalRes.json.data.weekStartsOn, 'MONDAY');

    // Verify Monday week boundary directly via parseCalendarQuery on Sunday 2026-11-29 in IST!
    const sundayIstNightUtc = new Date('2026-11-29T18:45:00.000Z'); // Monday 2026-11-30T00:15+05:30 IST!
    const weekBoundary = parseCalendarQuery({ view: 'week' }, { now: sundayIstNightUtc, timeZone: 'Asia/Kolkata' });
    assert.equal(weekBoundary.startDate, '2026-11-30');
    assert.equal(weekBoundary.endDate, '2026-12-06');

    const sundayRange = parseCalendarQuery({ view: 'week', date: '2026-11-29' }, { timeZone: 'Asia/Kolkata' });
    assert.equal(sundayRange.startDate, '2026-11-23'); // Monday
    assert.equal(sundayRange.endDate, '2026-11-29'); // Sunday

    const monthRange = parseCalendarQuery({ view: 'month', date: '2026-02-15' }, { timeZone: 'Asia/Kolkata' });
    assert.equal(monthRange.startDate, '2026-02-01');
    assert.equal(monthRange.endDate, '2026-02-28');

    const dayCal = await apiRequest(`/api/calendar/events?view=day&date=${todayCal}`, { token: owner2Token });
    assert.equal(dayCal.status, 200);
    assert.equal(dayCal.json.data.startDate, todayCal);
    assert.equal(dayCal.json.data.endDate, todayCal);

    // Reject ranges exceeding MAX_CALENDAR_RANGE_DAYS or inverted dates
    assert.equal(
      (await apiRequest('/api/calendar/events?view=custom&startDate=2026-01-01&endDate=2026-06-01', { token: owner1Token })).status,
      400
    );
    assert.equal(
      (await apiRequest('/api/calendar/events?view=custom&startDate=2026-12-10&endDate=2026-12-01', { token: owner1Token })).status,
      400
    );

    // -------------------------------------------------------------------------
    // Setup Customer & 2 Templates for Owner 1
    // -------------------------------------------------------------------------
    const custRes = await apiRequest('/api/customers', {
      method: 'POST',
      token: owner1Token,
      body: {
        name: 'Kavya Iyer',
        phone: '+91 9845077661',
        addresses: [
          {
            label: 'Studio',
            addressLine1: '24 Residency Rd',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560025',
            country: 'India',
            isDefault: true,
          },
        ],
      },
    });
    assert.equal(custRes.status, 201);
    const customerId = custRes.json.data.customer.id;
    const addrId = custRes.json.data.customer.addresses[0].id;

    const tmpl1Res = await apiRequest('/api/product-templates', {
      method: 'POST',
      token: owner1Token,
      body: {
        templateName: 'Brass Anklet Set',
        category: 'Jewelry',
        fields: [{ label: 'Size', type: 'text', required: true }],
      },
    });
    assert.equal(tmpl1Res.status, 201);
    const tmpl1Id = tmpl1Res.json.data.template.id;

    const tmpl2Res = await apiRequest('/api/product-templates', {
      method: 'POST',
      token: owner1Token,
      body: {
        templateName: 'Linen Table Runner',
        category: 'Home',
        fields: [{ label: 'Length', type: 'number', required: true }],
      },
    });
    assert.equal(tmpl2Res.status, 201);
    const tmpl2Id = tmpl2Res.json.data.template.id;

    // -------------------------------------------------------------------------
    // GROUP 2: Production Scheduling Lifecycle, Validation, Approval & Conflict
    // -------------------------------------------------------------------------
    console.log('2. Testing Production Scheduling, Validation, Clearing, Approval Preservation & Conflicts...');

    const dPlus1 = shiftCalendarDateString(todayCal, 1);
    const dPlus2 = shiftCalendarDateString(todayCal, 2);
    const dPlus3 = shiftCalendarDateString(todayCal, 3);
    const dPlus4 = shiftCalendarDateString(todayCal, 4);
    const dPlus5 = shiftCalendarDateString(todayCal, 5);
    const dPlus6 = shiftCalendarDateString(todayCal, 6);
    const dMinus2 = shiftCalendarDateString(todayCal, -2);
    const dMinus1 = shiftCalendarDateString(todayCal, -1);

    // Order A (tmpl1): delivery deadline dPlus5, price INR 2000
    const oARes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: tmpl1Id,
        deliveryAddressId: addrId,
        expectedDeliveryDate: istDate(todayIst.year, todayIst.month, todayIst.day + 5, 16, 0).toISOString(),
        items: [{ quantity: 10, unitPrice: 200, customizationValues: { Size: 'M' } }],
      },
    });
    assert.equal(oARes.status, 201);
    const oAId = oARes.json.data.order.id;

    // Reject invalid dates (end < start, end > expectedDeliveryDate, direct tamper on PATCH /orders/:id)
    assert.equal(
      (await apiRequest(`/api/orders/${oAId}/schedule`, {
        method: 'PATCH',
        token: owner1Token,
        body: { plannedStartDate: dPlus4, plannedEndDate: dPlus2 },
      })).status,
      400
    );
    assert.equal(
      (await apiRequest(`/api/orders/${oAId}/schedule`, {
        method: 'PATCH',
        token: owner1Token,
        body: { plannedStartDate: dPlus1, plannedEndDate: dPlus6 },
      })).status,
      400
    );
    assert.equal(
      (await apiRequest(`/api/orders/${oAId}`, {
        method: 'PATCH',
        token: owner1Token,
        body: { productionSchedule: { plannedStartDate: dPlus1, plannedEndDate: dPlus3 } },
      })).status,
      400
    );

    // Schedule before production begins (status = NEW) -> status remains NEW!
    const schedCreateRes = await apiRequest(`/api/orders/${oAId}/schedule`, {
      method: 'PATCH',
      token: owner1Token,
      body: {
        plannedStartDate: dPlus1,
        plannedEndDate: dPlus4,
        schedulingNotes: 'Initial casting slot',
      },
    });
    assert.equal(schedCreateRes.status, 200);
    assert.equal(schedCreateRes.json.data.order.status, 'NEW');
    assert.equal(schedCreateRes.json.data.order.productionScheduleHistory.length, 1);
    assert.equal(schedCreateRes.json.data.order.productionScheduleHistory[0].eventType, 'SCHEDULE_CREATED');

    // Approve order A, advance to IN_PROGRESS, then reschedule -> approvalStatus MUST stay APPROVED & actual timestamps null!
    await apiRequest(`/api/orders/${oAId}/approval`, {
      method: 'PATCH',
      token: owner1Token,
      body: { approvalStatus: 'APPROVED', customerRevisionNumber: 1, approvalChannel: 'WHATSAPP' },
    });
    await apiRequest(`/api/orders/${oAId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'CONFIRMED' },
    });
    await apiRequest(`/api/orders/${oAId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'IN_PROGRESS' },
    });

    const schedUpdateRes = await apiRequest(`/api/orders/${oAId}/schedule`, {
      method: 'PATCH',
      token: owner1Token,
      body: {
        plannedStartDate: dMinus1, // spans yesterday..dPlus4 so it overlaps [today..dPlus3]!
        plannedEndDate: dPlus4,
        schedulingNotes: 'Started one day early',
      },
    });
    assert.equal(schedUpdateRes.status, 200);
    assert.equal(schedUpdateRes.json.data.order.approvalStatus, 'APPROVED');
    assert.equal(schedUpdateRes.json.data.order.items[0].productionStartedAt, null);
    assert.equal(schedUpdateRes.json.data.order.items[0].productionCompletedAt, null);
    assert.equal(schedUpdateRes.json.data.order.productionScheduleHistory.length, 2);

    // Concurrent revision mismatch rejected with 409, AND Mongoose __v concurrent save protection
    assert.equal(
      (await apiRequest(`/api/orders/${oAId}/schedule`, {
        method: 'PATCH',
        token: owner1Token,
        body: { plannedStartDate: todayCal, plannedEndDate: dPlus4, expectedRevisionNumber: 999 },
      })).status,
      409
    );

    // Pull expectedDeliveryDate earlier (to dPlus2) via PATCH /api/orders/:id -> schedule conflict exposed!
    const pullDeadlineRes = await apiRequest(`/api/orders/${oAId}`, {
      method: 'PATCH',
      token: owner1Token,
      body: {
        expectedDeliveryDate: istDate(todayIst.year, todayIst.month, todayIst.day + 2, 16, 0).toISOString(),
        modificationReason: 'Urgent festival request',
      },
    });
    assert.equal(pullDeadlineRes.status, 200);
    assert.equal(pullDeadlineRes.json.data.order.scheduleConflict.hasConflict, true);
    assert.equal(pullDeadlineRes.json.data.order.scheduleConflict.conflicts[0].code, 'END_AFTER_EXPECTED_DELIVERY');
    assert.equal(pullDeadlineRes.json.data.order.scheduleConflict.conflicts[0].daysAfterDeadline, 2);

    const getSchedRes = await apiRequest(`/api/orders/${oAId}/schedule`, { token: owner1Token });
    assert.equal(getSchedRes.status, 200);
    assert.equal(getSchedRes.json.data.scheduleConflict.hasConflict, true);

    // Fix conflict cleanly by moving plannedEndDate to dPlus2 -> conflict resolves!
    const fixSchedRes = await apiRequest(`/api/orders/${oAId}/schedule`, {
      method: 'PATCH',
      token: owner1Token,
      body: { plannedStartDate: dMinus1, plannedEndDate: dPlus2 },
    });
    assert.equal(fixSchedRes.status, 200);
    assert.equal(fixSchedRes.json.data.order.scheduleConflict.hasConflict, false);

    // Pull deadline once more on a second order later OR leave one conflict? Let's keep oB conflicting in Group 3!

    // Test clearing schedule: reject missing reason (400), accept valid reason -> SCHEDULE_CLEARED logged
    const oTempClear = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: tmpl2Id,
        deliveryAddressId: addrId,
        items: [{ quantity: 4, unitPrice: 300, customizationValues: { Length: 120 } }],
      },
    });
    assert.equal(oTempClear.status, 201);
    const oClearId = oTempClear.json.data.order.id;
    await apiRequest(`/api/orders/${oClearId}/schedule`, {
      method: 'PATCH',
      token: owner1Token,
      body: { plannedStartDate: dPlus1, plannedEndDate: dPlus3 },
    });
    assert.equal(
      (await apiRequest(`/api/orders/${oClearId}/schedule`, {
        method: 'PATCH',
        token: owner1Token,
        body: { clearSchedule: true },
      })).status,
      400
    );
    const clearedOk = await apiRequest(`/api/orders/${oClearId}/schedule`, {
      method: 'PATCH',
      token: owner1Token,
      body: { clearSchedule: true, reason: 'Waiting on customer fabric swap' },
    });
    assert.equal(clearedOk.status, 200);
    assert.equal(clearedOk.json.data.order.productionSchedule.plannedStartDate, null);
    assert.equal(clearedOk.json.data.order.productionScheduleHistory.at(-1).eventType, 'SCHEDULE_CLEARED');

    // -------------------------------------------------------------------------
    // GROUP 3: Calendar Events, Overlaps, Filters, Completed Payments, Pickups & Cancel
    // -------------------------------------------------------------------------
    console.log('3. Testing Calendar Events, Overlapping Spans, Completed Payments, Pickups & Filtering...');

    // Order B (tmpl2): overdue deadline (dMinus1), conflicting schedule (dMinus1..dPlus1), partial production (3/6 -> 50%)
    const oBRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: tmpl2Id,
        deliveryAddressId: addrId,
        expectedDeliveryDate: istDate(todayIst.year, todayIst.month, todayIst.day + 4, 15, 0).toISOString(),
        items: [{ quantity: 6, unitPrice: 500, customizationValues: { Length: 200 } }],
      },
    });
    const oBId = oBRes.json.data.order.id;
    await apiRequest(`/api/orders/${oBId}/schedule`, {
      method: 'PATCH',
      token: owner1Token,
      body: { plannedStartDate: dMinus1, plannedEndDate: dPlus3 },
    });
    // Now pull oB deadline back to dMinus1 to force conflict + OVERDUE deadline
    await apiRequest(`/api/orders/${oBId}`, {
      method: 'PATCH',
      token: owner1Token,
      body: {
        expectedDeliveryDate: istDate(todayIst.year, todayIst.month, todayIst.day - 1, 15, 0).toISOString(),
        modificationReason: 'Force conflict check',
      },
    });
    await apiRequest(`/api/orders/${oBId}/approval`, {
      method: 'PATCH',
      token: owner1Token,
      body: { approvalStatus: 'APPROVED', customerRevisionNumber: 2, approvalChannel: 'PHONE' },
    });
    await apiRequest(`/api/orders/${oBId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'CONFIRMED' } });
    const bInProg = await apiRequest(`/api/orders/${oBId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'IN_PROGRESS' } });
    await apiRequest(`/api/orders/${oBId}/items/${bInProg.json.data.order.items[0].id}/production`, {
      method: 'PATCH',
      token: owner1Token,
      body: { completedQuantity: 3 },
    });

    // Order C: COMPLETED with unpaid balance & paymentDueDate today -> PAYMENT_DUE stays active while ORDER_DEADLINE is COMPLETED!
    const oCRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: tmpl1Id,
        fulfilment: {
          method: 'CUSTOMER_PICKUP',
          pickupLocation: 'Studio Front',
          scheduledPickupDate: istDate(todayIst.year, todayIst.month, todayIst.day, 17, 0).toISOString(),
        },
        expectedDeliveryDate: istDate(todayIst.year, todayIst.month, todayIst.day, 18, 0).toISOString(),
        items: [{ quantity: 2, unitPrice: 750, customizationValues: { Size: 'S' } }],
      },
    });
    const oCId = oCRes.json.data.order.id;
    const oCPriced = await apiRequest(`/api/orders/${oCId}/pricing`, {
      method: 'PATCH',
      token: owner1Token,
      body: { paymentDueDate: istDate(todayIst.year, todayIst.month, todayIst.day, 19, 0).toISOString() },
    });
    await apiRequest(`/api/orders/${oCId}/approval`, {
      method: 'PATCH',
      token: owner1Token,
      body: {
        approvalStatus: 'APPROVED',
        customerRevisionNumber: oCPriced.json.data.order.customerRevisionNumber,
        approvalChannel: 'IN_PERSON',
      },
    });
    await apiRequest(`/api/orders/${oCId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'CONFIRMED' } });
    const cInProg = await apiRequest(`/api/orders/${oCId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'IN_PROGRESS' } });
    await apiRequest(`/api/orders/${oCId}/items/${cInProg.json.data.order.items[0].id}/production`, {
      method: 'PATCH',
      token: owner1Token,
      body: { completedQuantity: 2 },
    });
    await apiRequest(`/api/orders/${oCId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'READY_FOR_DELIVERY' } });
    // Scheduling blocked once READY_FOR_DELIVERY!
    assert.equal(
      (await apiRequest(`/api/orders/${oCId}/schedule`, {
        method: 'PATCH',
        token: owner1Token,
        body: { plannedStartDate: todayCal, plannedEndDate: todayCal },
      })).status,
      409
    );
    await apiRequest(`/api/orders/${oCId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'AWAITING_PICKUP' } });
    await apiRequest(`/api/orders/${oCId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'PICKED_UP', receivedBy: 'Kavya' } });
    await apiRequest(`/api/orders/${oCId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'COMPLETED' } });

    // Order D: CUSTOMER_PICKUP awaiting pickup tomorrow -> active CUSTOMER_PICKUP event!
    const oDRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: tmpl1Id,
        fulfilment: {
          method: 'CUSTOMER_PICKUP',
          pickupLocation: 'Studio Front',
          scheduledPickupDate: istDate(todayIst.year, todayIst.month, todayIst.day + 1, 14, 0).toISOString(),
        },
        items: [{ quantity: 1, unitPrice: 900, customizationValues: { Size: 'L' } }],
      },
    });
    const oDId = oDRes.json.data.order.id;
    await apiRequest(`/api/orders/${oDId}/approval`, {
      method: 'PATCH',
      token: owner1Token,
      body: { approvalStatus: 'APPROVED', customerRevisionNumber: 1, approvalChannel: 'WHATSAPP' },
    });
    await apiRequest(`/api/orders/${oDId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'CONFIRMED' } });
    const dInProg = await apiRequest(`/api/orders/${oDId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'IN_PROGRESS' } });
    await apiRequest(`/api/orders/${oDId}/items/${dInProg.json.data.order.items[0].id}/production`, {
      method: 'PATCH',
      token: owner1Token,
      body: { completedQuantity: 1 },
    });
    await apiRequest(`/api/orders/${oDId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'READY_FOR_DELIVERY' } });
    await apiRequest(`/api/orders/${oDId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'AWAITING_PICKUP' } });

    // Order E: CANCELLED with deadline today -> excluded from default view, included when eventStatus=CANCELLED
    const oERes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: tmpl1Id,
        deliveryAddressId: addrId,
        expectedDeliveryDate: istDate(todayIst.year, todayIst.month, todayIst.day, 15, 0).toISOString(),
        items: [{ quantity: 3, unitPrice: 400, customizationValues: { Size: 'XL' } }],
      },
    });
    const oEId = oERes.json.data.order.id;
    await apiRequest(`/api/orders/${oEId}/status`, { method: 'PATCH', token: owner1Token, body: { status: 'CANCELLED', reason: 'Cancelled test' } });

    // Query overlapping window [today..dPlus1] -> oA (dMinus1..dPlus2) and oB (dMinus1..dPlus3) both start BEFORE today and end AFTER dPlus1!
    const calRes = await apiRequest(
      `/api/calendar/events?view=custom&startDate=${todayCal}&endDate=${dPlus1}`,
      { token: owner1Token }
    );
    assert.equal(calRes.status, 200);
    const calData = calRes.json.data;
    assert.equal(calData.overlappingProductionSchedules.length, 2);

    const flatActiveEvents = calData.days.flatMap((d) => d.events);
    // Order C PAYMENT_DUE is active DUE_TODAY even though Order C is COMPLETED!
    assert.ok(flatActiveEvents.some((e) => e.orderId === oCId && e.eventType === 'PAYMENT_DUE' && e.eventStatus === 'DUE_TODAY'));
    // Order D CUSTOMER_PICKUP is UPCOMING tomorrow!
    assert.ok(flatActiveEvents.some((e) => e.orderId === oDId && e.eventType === 'CUSTOMER_PICKUP' && e.eventStatus === 'UPCOMING'));
    // Cancelled Order E MUST NOT appear in default view!
    assert.equal(flatActiveEvents.some((e) => e.orderId === oEId), false);
    // Order C completed ORDER_DEADLINE MUST NOT appear in default view!
    assert.equal(flatActiveEvents.some((e) => e.orderId === oCId && e.eventType === 'ORDER_DEADLINE'), false);

    // Explicit filters: eventStatus=CANCELLED, eventStatus=COMPLETED, productTemplateId=tmpl2Id
    const cancelledRes = await apiRequest(
      `/api/calendar/events?view=custom&startDate=${todayCal}&endDate=${dPlus1}&eventStatus=CANCELLED`,
      { token: owner1Token }
    );
    assert.equal(cancelledRes.status, 200);
    assert.ok(cancelledRes.json.data.days.flatMap((d) => d.events).some((e) => e.orderId === oEId && e.eventStatus === 'CANCELLED'));

    const completedEvRes = await apiRequest(
      `/api/calendar/events?view=custom&startDate=${todayCal}&endDate=${dPlus1}&eventStatus=COMPLETED`,
      { token: owner1Token }
    );
    assert.equal(completedEvRes.status, 200);
    assert.ok(completedEvRes.json.data.days.flatMap((d) => d.events).some((e) => e.orderId === oCId && e.eventType === 'ORDER_DEADLINE'));

    // Pay Order C in full -> its PAYMENT_DUE event becomes COMPLETED and disappears from active view!
    await apiRequest(`/api/orders/${oCId}/payments`, {
      method: 'POST',
      token: owner1Token,
      body: { amount: 1500, paymentDate: new Date().toISOString(), paymentMethod: 'UPI', paymentType: 'FINAL' },
    });
    const afterPaidCal = await apiRequest(
      `/api/calendar/events?view=day&date=${todayCal}&eventType=PAYMENT_DUE`,
      { token: owner1Token }
    );
    assert.equal(
      afterPaidCal.json.data.days.flatMap((d) => d.events).some((e) => e.orderId === oCId),
      false
    );

    // -------------------------------------------------------------------------
    // GROUP 4: Workload Planning, Unscheduled Orders & Conflict Counting
    // -------------------------------------------------------------------------
    console.log('4. Testing Daily Workload, Multi-Order Days & Unscheduled Orders...');

    const workRes = await apiRequest(
      `/api/calendar/workload?view=custom&startDate=${todayCal}&endDate=${dPlus1}`,
      { token: owner1Token }
    );
    assert.equal(workRes.status, 200);
    const workData = workRes.json.data;
    assert.equal(workData.days.length, 2);
    assert.ok(workData.summary.multiOrderDaysCount >= 2);
    assert.equal(workData.summary.ordersWithConflictsCount, 1); // oB

    const todayBucket = workData.days.find((d) => d.date === todayCal);
    // oA remaining qty = 10, oB remaining qty = 3 -> 13 remaining NOT split/divided across days!
    assert.equal(todayBucket.scheduledProductionOrdersCount, 2);
    assert.equal(todayBucket.hasMultipleScheduledOrders, true);
    assert.equal(todayBucket.scheduledOrdersRemainingQuantity, 13);
    assert.equal(todayBucket.conflictingOrdersCount, 1);

    const dPlus1Bucket = workData.days.find((d) => d.date === dPlus1);
    assert.equal(dPlus1Bucket.scheduledPickupsCount, 1); // oD pickup!

    // Unscheduled orders: oClearId was explicitly cleared, so it is in unscheduled list!
    const unschedRes = await apiRequest('/api/calendar/unscheduled', { token: owner1Token });
    assert.equal(unschedRes.status, 200);
    assert.ok(unschedRes.json.data.orders.some((o) => o.orderId === oClearId));
    assert.equal(unschedRes.json.data.orders.some((o) => o.orderId === oAId), false);

    // -------------------------------------------------------------------------
    // GROUP 5: Legacy Orders, Security, No Duplicate Notifications & Concurrency
    // -------------------------------------------------------------------------
    console.log('5. Testing Legacy Orders, Security Isolation, Notifications & Concurrency...');

    // Legacy order inserted directly without productionSchedule works seamlessly
    const legacyId = new mongoose.Types.ObjectId();
    await Order.collection.insertOne({
      _id: legacyId,
      ownerId: new mongoose.Types.ObjectId(owner2Id),
      orderNumber: `CF-LEG-CAL-${timestamp}`,
      customerId: new mongoose.Types.ObjectId(customerId),
      productTemplateId: new mongoose.Types.ObjectId(tmpl1Id),
      customerSnapshot: { name: 'Legacy Patron', phone: '+91 9000000000', email: '' },
      templateSnapshot: {
        templateId: new mongoose.Types.ObjectId(tmpl1Id),
        templateName: 'Brass Anklet Set',
        category: 'Jewelry',
        fields: [],
      },
      expectedDeliveryDate: istDate(todayIst.year, todayIst.month, todayIst.day, 14, 0),
      items: [
        {
          _id: new mongoose.Types.ObjectId(),
          itemNumber: 1,
          quantity: 2,
          unitPrice: 500,
          customizationValues: {},
        },
      ],
      status: 'NEW',
      __v: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const owner2Cal = await apiRequest(`/api/calendar/events?view=week`, { token: owner2Token });
    assert.equal(owner2Cal.status, 200);
    const owner2Events = owner2Cal.json.data.days.flatMap((d) => d.events);
    assert.equal(owner2Events.some((e) => e.orderId === legacyId.toString() && e.eventType === 'ORDER_DEADLINE'), true);
    assert.equal(owner2Events.some((e) => e.orderId === oAId), false);

    // Unauthenticated & cross-artisan rejection
    assert.equal((await apiRequest('/api/calendar/events')).status, 401);
    assert.equal((await apiRequest(`/api/orders/${oAId}/schedule`)).status, 401);
    assert.equal((await apiRequest(`/api/orders/${oAId}/schedule`, { token: owner2Token })).status, 404);
    assert.equal(
      (await apiRequest(`/api/orders/${oAId}/schedule`, {
        method: 'PATCH',
        token: owner2Token,
        body: { plannedStartDate: todayCal, plannedEndDate: dPlus1 },
      })).status,
      404
    );

    // Legacy order without productionSchedule can be read and scheduled cleanly
    const legacySchedRes = await apiRequest(`/api/orders/${legacyId.toString()}/schedule`, {
      method: 'PATCH',
      token: owner2Token,
      body: { plannedStartDate: todayCal, plannedEndDate: todayCal, schedulingNotes: 'Legacy scheduled' },
    });
    assert.equal(legacySchedRes.status, 200);

    // Deterministic optimistic concurrency (__v VersionError -> 409) check
    const docA = await Order.findById(legacyId);
    const docB = await Order.findById(legacyId);
    docA.productionSchedule.schedulingNotes = 'Concurrent Slot A';
    await saveOrderAtomically(docA);
    docB.productionSchedule.schedulingNotes = 'Concurrent Slot B';
    await assert.rejects(() => saveOrderAtomically(docB), { statusCode: 409 });

    // Calendar requests MUST NOT create duplicate notifications
    const notifCountForOwners = await Notification.countDocuments({
      ownerId: { $in: [new mongoose.Types.ObjectId(owner1Id), new mongoose.Types.ObjectId(owner2Id)] },
      orderId: legacyId,
    });
    assert.equal(notifCountForOwners, 0);

    // Verify buildOrderCalendarEvents on a partially produced IN_PROGRESS order marks PRODUCTION_START COMPLETED
    const partialStartedEvents = buildOrderCalendarEvents(
      {
        _id: 'test-ord',
        orderNumber: 'CF-PART',
        customerSnapshot: { name: 'Test' },
        templateSnapshot: { templateName: 'Test' },
        status: 'IN_PROGRESS',
        productionSchedule: {
          plannedStartDate: istDate(todayIst.year, todayIst.month, todayIst.day + 1, 10, 0),
          plannedEndDate: istDate(todayIst.year, todayIst.month, todayIst.day + 3, 10, 0),
        },
        items: [{ quantity: 4, completedQuantity: 1 }],
      },
      {
        productionSummary: { totalOrderedQuantity: 4, productionProgressPercentage: 25, productionStatus: 'IN_PROGRESS' },
        now: new Date(),
        timeZone: 'Asia/Kolkata',
      }
    );
    assert.equal(partialStartedEvents.find((e) => e.eventType === 'PRODUCTION_START').eventStatus, 'COMPLETED');
    assert.equal(partialStartedEvents.find((e) => e.eventType === 'PRODUCTION_END').eventStatus, 'UPCOMING');

    console.log('\nALL STEP 11 CALENDAR & ORDER SCHEDULING TESTS PASSED!\n');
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

runCalendarTests().catch((error) => {
  console.error('\nSTEP 11 CALENDAR TESTS FAILED:', error);
  process.exit(1);
});
