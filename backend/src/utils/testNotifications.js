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
import { notFoundHandler, errorHandler } from '../middleware/errorHandler.js';
import User from '../models/User.js';
import Customer from '../models/Customer.js';
import ProductTemplate from '../models/ProductTemplate.js';
import Order from '../models/Order.js';
import Notification from '../models/Notification.js';
import { evaluateDueReminders } from '../services/notificationService.js';
import {
  getCalendarDaysDiff,
  toCalendarDateString,
} from './deadline.js';
import {
  isReminderSchedulerRunning,
  runScheduledEvaluation,
  startReminderScheduler,
  stopReminderScheduler,
} from './reminderScheduler.js';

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
app.use(notFoundHandler);
app.use(errorHandler);

const PORT = 5010;
const BASE_URL = `http://localhost:${PORT}`;

/**
 * Construct a UTC Date corresponding to a specific Asia/Kolkata (UTC+05:30) wall clock moment.
 */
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

async function runNotificationTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(PORT);
  const createdUserIds = [];

  console.log('\n--- STARTING STEP 9: SMART REMINDERS & NOTIFICATIONS TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';
    const todayIst = getCurrentIstParts();

    // Register two separate OWNER accounts
    const owner1Reg = await apiRequest('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Notification Artisan One',
        email: `notif_owner1_${timestamp}@example.com`,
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
        name: 'Notification Artisan Two',
        email: `notif_owner2_${timestamp}@example.com`,
        password,
      },
    });
    assert.equal(owner2Reg.status, 201);
    const owner2Token = owner2Reg.json.data.token;
    const owner2Id = owner2Reg.json.data.user.id;
    createdUserIds.push(owner2Id);

    // Create customer + template for Owner 1
    const custRes = await apiRequest('/api/customers', {
      method: 'POST',
      token: owner1Token,
      body: {
        name: 'Meera Nair',
        phone: '+91 9845011223',
        email: 'meera@example.com',
        addresses: [
          {
            label: 'Home',
            addressLine1: '18 Indiranagar 12th Main',
            city: 'Bengaluru',
            state: 'Karnataka',
            postalCode: '560038',
            country: 'India',
            isDefault: true,
          },
        ],
      },
    });
    assert.equal(custRes.status, 201);
    const customerId = custRes.json.data.customer.id;
    const addressId = custRes.json.data.customer.addresses[0].id;

    const tmplRes = await apiRequest('/api/product-templates', {
      method: 'POST',
      token: owner1Token,
      body: {
        templateName: 'Handwoven Silk Stole',
        category: 'Textiles',
        fields: [
          {
            label: 'Weave',
            type: 'text',
            required: true,
          },
        ],
      },
    });
    assert.equal(tmplRes.status, 201);
    const templateId = tmplRes.json.data.template.id;

    // -------------------------------------------------------------------------
    // GROUP 1: Order Deadline Reminders (7/3/1/0/overdue, lifecycle & cleanup)
    // -------------------------------------------------------------------------
    console.log('1. Testing Order Deadline Reminders & Targeted Lifecycle Resolution...');

    // Far deadline initially (20 days out) so createOrder doesn't immediately generate alerts
    const order1DueDate = istDate(todayIst.year, todayIst.month, todayIst.day + 20, 14, 0);
    const createOrder1 = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        fulfilment: { method: 'COURIER' },
        expectedDeliveryDate: order1DueDate.toISOString(),
        items: [
          {
            quantity: 2,
            unitPrice: 1500,
            customizationValues: { Weave: 'Kanchipuram Border' },
          },
        ],
      },
    });
    assert.equal(createOrder1.status, 201);
    const order1Id = createOrder1.json.data.order.id;

    // Advance Order 1 to READY_FOR_DELIVERY to prove READY_FOR_DELIVERY/DISPATCHED still remind
    let r = await apiRequest(`/api/orders/${order1Id}/approval`, {
      method: 'PATCH',
      token: owner1Token,
      body: {
        approvalStatus: 'APPROVED',
        customerRevisionNumber: 1,
        approvalChannel: 'WHATSAPP',
      },
    });
    assert.equal(r.status, 200);
    r = await apiRequest(`/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'CONFIRMED' },
    });
    assert.equal(r.status, 200);
    r = await apiRequest(`/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'IN_PROGRESS' },
    });
    assert.equal(r.status, 200);
    const order1ItemId = r.json.data.order.items[0].id || r.json.data.order.items[0].itemId;
    r = await apiRequest(`/api/orders/${order1Id}/items/${order1ItemId}/production`, {
      method: 'PATCH',
      token: owner1Token,
      body: { completedQuantity: 2 },
    });
    assert.equal(r.status, 200);
    r = await apiRequest(`/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'READY_FOR_DELIVERY' },
    });
    assert.equal(r.status, 200);

    // No deadline order: should produce 0 notifications
    const noDeadlineOrderRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [{ quantity: 1, unitPrice: 1200, customizationValues: { Weave: 'Plain' } }],
      },
    });
    assert.equal(noDeadlineOrderRes.status, 201);
    const noDeadlineOrderId = noDeadlineOrderRes.json.data.order.id;

    // Evaluate across 7, 3, 1, 0, -1, -2 day windows relative to order1DueDate
    const clock7 = istDate(todayIst.year, todayIst.month, todayIst.day + 13, 10, 0); // diff = 7
    await evaluateDueReminders({ now: clock7, ownerId: owner1Id });
    let notifs = await Notification.find({ ownerId: owner1Id, orderId: order1Id, isResolved: false });
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].type, 'ORDER_DEADLINE');
    assert.equal(notifs[0].reminderStage, 'DAYS_BEFORE_7');
    assert.equal(notifs[0].priority, 'LOW');

    const clock3 = istDate(todayIst.year, todayIst.month, todayIst.day + 17, 10, 0); // diff = 3
    await evaluateDueReminders({ now: clock3, ownerId: owner1Id });
    notifs = await Notification.find({ ownerId: owner1Id, orderId: order1Id, isResolved: false });
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].reminderStage, 'DAYS_BEFORE_3');
    assert.equal(notifs[0].priority, 'MEDIUM');

    const clock1 = istDate(todayIst.year, todayIst.month, todayIst.day + 19, 10, 0); // diff = 1
    await evaluateDueReminders({ now: clock1, ownerId: owner1Id });
    notifs = await Notification.find({ ownerId: owner1Id, orderId: order1Id, isResolved: false });
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].reminderStage, 'DAYS_BEFORE_1');
    assert.equal(notifs[0].priority, 'HIGH');

    const clock0 = istDate(todayIst.year, todayIst.month, todayIst.day + 20, 10, 0); // diff = 0
    await evaluateDueReminders({ now: clock0, ownerId: owner1Id });
    notifs = await Notification.find({ ownerId: owner1Id, orderId: order1Id, isResolved: false });
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].reminderStage, 'DUE_TODAY');
    assert.equal(notifs[0].priority, 'URGENT');

    // Dispatch order -> DISPATCHED still eligible for overdue reminders
    r = await apiRequest(`/api/orders/${order1Id}/fulfilment`, {
      method: 'PATCH',
      token: owner1Token,
      body: { courierName: 'BlueDart', trackingNumber: 'BD-901' },
    });
    assert.equal(r.status, 200);
    r = await apiRequest(`/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'DISPATCHED' },
    });
    assert.equal(r.status, 200);

    const clockOverdue1 = istDate(todayIst.year, todayIst.month, todayIst.day + 21, 10, 0); // diff = -1
    await evaluateDueReminders({ now: clockOverdue1, ownerId: owner1Id });
    notifs = await Notification.find({ ownerId: owner1Id, orderId: order1Id, isResolved: false });
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].type, 'ORDER_OVERDUE');
    assert.equal(notifs[0].reminderStage, 'OVERDUE_DAILY');
    assert.equal(notifs[0].priority, 'URGENT');

    const clockOverdue2 = istDate(todayIst.year, todayIst.month, todayIst.day + 22, 10, 0); // diff = -2
    await evaluateDueReminders({ now: clockOverdue2, ownerId: owner1Id });
    notifs = await Notification.find({ ownerId: owner1Id, orderId: order1Id, isResolved: false });
    assert.equal(notifs.length, 1);
    assert.equal(notifs[0].reminderDate, toCalendarDateString(clockOverdue2, 'Asia/Kolkata'));

    // Verify no-deadline order still has zero notifications
    const noDeadlineCount = await Notification.countDocuments({ ownerId: owner1Id, orderId: noDeadlineOrderId });
    assert.equal(noDeadlineCount, 0);

    // Deliver order -> active deadline alert immediately resolves via targeted reconciliation
    r = await apiRequest(`/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'DELIVERED', receivedBy: 'Meera Nair' },
    });
    assert.equal(r.status, 200);
    const activeAfterDeliver = await Notification.countDocuments({
      ownerId: owner1Id,
      orderId: order1Id,
      isResolved: false,
    });
    assert.equal(activeAfterDeliver, 0);

    // -------------------------------------------------------------------------
    // GROUP 2: Payment Deadline Reminders (upcoming, overdue, COMPLETED, settle/void)
    // -------------------------------------------------------------------------
    console.log('2. Testing Payment Deadline Reminders, INR Formatting & Payment/Void Reconciliation...');

    const paymentDueDate = istDate(todayIst.year, todayIst.month, todayIst.day + 25, 14, 0);
    const completedPayDue = istDate(todayIst.year, todayIst.month, todayIst.day + 2, 14, 0); // 2 days from real today

    // Create a fresh priced order, set paymentDueDate BEFORE dispatch, then move to COMPLETED
    const createPayOrder = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        fulfilment: { method: 'COURIER', courierName: 'BlueDart' },
        items: [{ quantity: 2, unitPrice: 1500, customizationValues: { Weave: 'Pay Stole' } }],
      },
    });
    assert.equal(createPayOrder.status, 201);
    const payOrderId = createPayOrder.json.data.order.id;

    r = await apiRequest(`/api/orders/${payOrderId}/pricing`, {
      method: 'PATCH',
      token: owner1Token,
      body: { paymentDueDate: completedPayDue.toISOString() },
    });
    assert.equal(r.status, 200);
    const payRev = r.json.data.order.customerRevisionNumber;
    const payItemId = r.json.data.order.items[0].id || r.json.data.order.items[0].itemId;

    await apiRequest(`/api/orders/${payOrderId}/approval`, {
      method: 'PATCH',
      token: owner1Token,
      body: { approvalStatus: 'APPROVED', customerRevisionNumber: payRev, approvalChannel: 'WHATSAPP' },
    });
    await apiRequest(`/api/orders/${payOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'CONFIRMED' },
    });
    await apiRequest(`/api/orders/${payOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'IN_PROGRESS' },
    });
    await apiRequest(`/api/orders/${payOrderId}/items/${payItemId}/production`, {
      method: 'PATCH',
      token: owner1Token,
      body: { completedQuantity: 2 },
    });
    await apiRequest(`/api/orders/${payOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'READY_FOR_DELIVERY' },
    });
    await apiRequest(`/api/orders/${payOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'DISPATCHED' },
    });
    await apiRequest(`/api/orders/${payOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'DELIVERED', receivedBy: 'Meera Nair' },
    });
    r = await apiRequest(`/api/orders/${payOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'COMPLETED' },
    });
    assert.equal(r.status, 200);

    let payNotifsOrder1 = await Notification.find({
      ownerId: owner1Id,
      orderId: payOrderId,
      type: { $in: ['PAYMENT_DEADLINE', 'PAYMENT_OVERDUE'] },
      isResolved: false,
    });
    assert.equal(payNotifsOrder1.length, 1);
    assert.equal(payNotifsOrder1[0].type, 'PAYMENT_DEADLINE');
    assert.equal(payNotifsOrder1[0].priority, 'MEDIUM');
    assert.ok(payNotifsOrder1[0].message.includes('INR 3000.00'));

    // Test overdue payment clock on COMPLETED order
    const completedPayOverdueClock = istDate(todayIst.year, todayIst.month, todayIst.day + 3, 10, 0);
    await evaluateDueReminders({ now: completedPayOverdueClock, ownerId: owner1Id });
    payNotifsOrder1 = await Notification.find({
      ownerId: owner1Id,
      orderId: payOrderId,
      type: { $in: ['PAYMENT_DEADLINE', 'PAYMENT_OVERDUE'] },
      isResolved: false,
    });
    assert.equal(payNotifsOrder1.length, 1);
    assert.equal(payNotifsOrder1[0].type, 'PAYMENT_OVERDUE');
    assert.equal(payNotifsOrder1[0].priority, 'URGENT');

    // Pay off payOrderId in full -> payment notifications immediately resolve!
    const fullPayRes = await apiRequest(`/api/orders/${payOrderId}/payments`, {
      method: 'POST',
      token: owner1Token,
      body: {
        amount: 3000,
        paymentDate: new Date().toISOString(),
        paymentMethod: 'UPI',
        paymentType: 'FINAL',
      },
    });
    assert.equal(fullPayRes.status, 201);
    const fullPayId = fullPayRes.json.data.payment.id;

    let activePayAfterFull = await Notification.countDocuments({
      ownerId: owner1Id,
      orderId: payOrderId,
      type: { $in: ['PAYMENT_DEADLINE', 'PAYMENT_OVERDUE'] },
      isResolved: false,
    });
    assert.equal(activePayAfterFull, 0);

    // Void the full payment -> active payment reminder immediately returns via targeted reconciliation!
    const voidPayRes = await apiRequest(`/api/orders/${payOrderId}/payments/${fullPayId}/void`, {
      method: 'PATCH',
      token: owner1Token,
      body: { reason: 'Cheque/UPI bounced' },
    });
    assert.equal(voidPayRes.status, 200);
    activePayAfterFull = await Notification.countDocuments({
      ownerId: owner1Id,
      orderId: payOrderId,
      type: { $in: ['PAYMENT_DEADLINE', 'PAYMENT_OVERDUE'] },
      isResolved: false,
    });
    assert.equal(activePayAfterFull, 1);

    // Pay full again to keep payOrderId settled
    await apiRequest(`/api/orders/${payOrderId}/payments`, {
      method: 'POST',
      token: owner1Token,
      body: {
        amount: 3000,
        paymentDate: new Date().toISOString(),
        paymentMethod: 'CASH',
        paymentType: 'FINAL',
      },
    });

    // Unpriced order with paymentDueDate -> must NOT generate payment reminders
    const unpricedOrderRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [{ quantity: 1, customizationValues: { Weave: 'Unpriced Custom' } }],
      },
    });
    assert.equal(unpricedOrderRes.status, 201);
    const unpricedOrderId = unpricedOrderRes.json.data.order.id;
    await apiRequest(`/api/orders/${unpricedOrderId}/pricing`, {
      method: 'PATCH',
      token: owner1Token,
      body: { paymentDueDate: paymentDueDate.toISOString() },
    });
    await evaluateDueReminders({
      now: istDate(todayIst.year, todayIst.month, todayIst.day + 25, 10, 0),
      ownerId: owner1Id,
    });
    const unpricedPayNotifs = await Notification.countDocuments({
      ownerId: owner1Id,
      orderId: unpricedOrderId,
      type: { $in: ['PAYMENT_DEADLINE', 'PAYMENT_OVERDUE'] },
    });
    assert.equal(unpricedPayNotifs, 0);

    // -------------------------------------------------------------------------
    // GROUP 3: Customer Pickup Reminders (1/0/overdue, withdraw, reschedule, pickup)
    // -------------------------------------------------------------------------
    console.log('3. Testing Customer Pickup Reminders & Withdrawal/Reschedule Reconciliation...');

    const pickupScheduled = istDate(todayIst.year, todayIst.month, todayIst.day + 10, 16, 0);
    const pickupOrderRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: templateId,
        fulfilment: {
          method: 'CUSTOMER_PICKUP',
          pickupLocation: 'Studio Flagship Desk',
          scheduledPickupDate: pickupScheduled.toISOString(),
        },
        items: [{ quantity: 1, unitPrice: 1800, customizationValues: { Weave: 'Pickup Gold' } }],
      },
    });
    assert.equal(pickupOrderRes.status, 201);
    const pickupOrderId = pickupOrderRes.json.data.order.id;

    // Move pickup order to AWAITING_PICKUP
    await apiRequest(`/api/orders/${pickupOrderId}/approval`, {
      method: 'PATCH',
      token: owner1Token,
      body: { approvalStatus: 'APPROVED', customerRevisionNumber: 1, approvalChannel: 'IN_PERSON' },
    });
    await apiRequest(`/api/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'CONFIRMED' },
    });
    const pInProg = await apiRequest(`/api/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'IN_PROGRESS' },
    });
    await apiRequest(
      `/api/orders/${pickupOrderId}/items/${pInProg.json.data.order.items[0].id || pInProg.json.data.order.items[0].itemId}/production`,
      {
        method: 'PATCH',
        token: owner1Token,
        body: { completedQuantity: 1 },
      }
    );
    await apiRequest(`/api/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'READY_FOR_DELIVERY' },
    });
    const pAwait = await apiRequest(`/api/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'AWAITING_PICKUP' },
    });
    assert.equal(pAwait.status, 200);

    // 3 days before pickup -> NO pickup alert (only <= 1 day triggers pickup alert)
    await evaluateDueReminders({
      now: istDate(todayIst.year, todayIst.month, todayIst.day + 7, 10, 0),
      ownerId: owner1Id,
    });
    let pickupNotifs = await Notification.find({
      ownerId: owner1Id,
      orderId: pickupOrderId,
      type: 'CUSTOMER_PICKUP',
      isResolved: false,
    });
    assert.equal(pickupNotifs.length, 0);

    // 1 day before pickup -> HIGH
    await evaluateDueReminders({
      now: istDate(todayIst.year, todayIst.month, todayIst.day + 9, 10, 0),
      ownerId: owner1Id,
    });
    pickupNotifs = await Notification.find({
      ownerId: owner1Id,
      orderId: pickupOrderId,
      type: 'CUSTOMER_PICKUP',
      isResolved: false,
    });
    assert.equal(pickupNotifs.length, 1);
    assert.equal(pickupNotifs[0].priority, 'HIGH');
    assert.equal(pickupNotifs[0].reminderStage, 'DAYS_BEFORE_1');

    // Today pickup -> URGENT
    await evaluateDueReminders({
      now: istDate(todayIst.year, todayIst.month, todayIst.day + 10, 10, 0),
      ownerId: owner1Id,
    });
    pickupNotifs = await Notification.find({
      ownerId: owner1Id,
      orderId: pickupOrderId,
      type: 'CUSTOMER_PICKUP',
      isResolved: false,
    });
    assert.equal(pickupNotifs.length, 1);
    assert.equal(pickupNotifs[0].priority, 'URGENT');
    assert.equal(pickupNotifs[0].reminderStage, 'DUE_TODAY');

    // Overdue pickup -> URGENT OVERDUE_DAILY
    await evaluateDueReminders({
      now: istDate(todayIst.year, todayIst.month, todayIst.day + 11, 10, 0),
      ownerId: owner1Id,
    });
    pickupNotifs = await Notification.find({
      ownerId: owner1Id,
      orderId: pickupOrderId,
      type: 'CUSTOMER_PICKUP',
      isResolved: false,
    });
    assert.equal(pickupNotifs.length, 1);
    assert.equal(pickupNotifs[0].reminderStage, 'OVERDUE_DAILY');

    // Withdraw AWAITING_PICKUP -> READY_FOR_DELIVERY resolves active pickup notification!
    const withdrawRes = await apiRequest(`/api/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'READY_FOR_DELIVERY', reason: 'Finishing polish needed' },
    });
    assert.equal(withdrawRes.status, 200);
    const activePickupAfterWithdraw = await Notification.countDocuments({
      ownerId: owner1Id,
      orderId: pickupOrderId,
      type: 'CUSTOMER_PICKUP',
      isResolved: false,
    });
    assert.equal(activePickupAfterWithdraw, 0);

    // Move back to AWAITING_PICKUP with real today scheduledPickupDate, confirm alert created, then complete pickup
    const realTodayPickup = istDate(todayIst.year, todayIst.month, todayIst.day, 17, 0);
    const updFulRes = await apiRequest(`/api/orders/${pickupOrderId}/fulfilment`, {
      method: 'PATCH',
      token: owner1Token,
      body: { scheduledPickupDate: realTodayPickup.toISOString() },
    });
    assert.equal(updFulRes.status, 200);
    await apiRequest(`/api/orders/${pickupOrderId}/approval`, {
      method: 'PATCH',
      token: owner1Token,
      body: {
        approvalStatus: 'APPROVED',
        customerRevisionNumber: updFulRes.json.data.order.customerRevisionNumber,
        approvalChannel: 'PHONE',
      },
    });
    await apiRequest(`/api/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'AWAITING_PICKUP' },
    });
    pickupNotifs = await Notification.find({
      ownerId: owner1Id,
      orderId: pickupOrderId,
      type: 'CUSTOMER_PICKUP',
      isResolved: false,
    });
    assert.equal(pickupNotifs.length, 1);

    await apiRequest(`/api/orders/${pickupOrderId}/status`, {
      method: 'PATCH',
      token: owner1Token,
      body: { status: 'PICKED_UP', receivedBy: 'Meera Nair' },
    });
    const activePickupAfterPickedUp = await Notification.countDocuments({
      ownerId: owner1Id,
      orderId: pickupOrderId,
      type: 'CUSTOMER_PICKUP',
      isResolved: false,
    });
    assert.equal(activePickupAfterPickedUp, 0);

    // -------------------------------------------------------------------------
    // GROUP 4: Scheduler, Overlap, Recovery, Timezone, Read/Resolved & Filters
    // -------------------------------------------------------------------------
    console.log('4. Testing Scheduler Lifecycle, Recovery, Timezone & Notification API...');

    // Order for API / recovery / rescheduling tests
    const schedOrderDue = istDate(todayIst.year, todayIst.month, todayIst.day + 1, 14, 0);
    const schedOrderRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        expectedDeliveryDate: schedOrderDue.toISOString(),
        items: [{ quantity: 1, unitPrice: 1400, customizationValues: { Weave: 'API Stole' } }],
      },
    });
    assert.equal(schedOrderRes.status, 201);
    const schedOrderId = schedOrderRes.json.data.order.id;

    // Duplicate prevention: repeated evaluation creates 0 duplicates
    const eval1 = await evaluateDueReminders({ now: new Date(), ownerId: owner1Id });
    const eval2 = await evaluateDueReminders({ now: new Date(), ownerId: owner1Id });
    assert.equal(eval2.created, 0);
    assert.equal(eval2.resolved, 0);
    assert.ok(eval1.processed >= 1);

    // Reschedule deadline 20 days out -> targeted hook resolves active deadline alert!
    await apiRequest(`/api/orders/${schedOrderId}`, {
      method: 'PATCH',
      token: owner1Token,
      body: {
        expectedDeliveryDate: istDate(todayIst.year, todayIst.month, todayIst.day + 20, 14, 0).toISOString(),
      },
    });
    const activeSchedAfterResched = await Notification.countDocuments({
      ownerId: owner1Id,
      orderId: schedOrderId,
      isResolved: false,
    });
    assert.equal(activeSchedAfterResched, 0);

    // Reset schedOrder back to due tomorrow via direct DB update so missed reminder recovery catches it
    await Order.updateOne(
      { _id: schedOrderId },
      { $set: { expectedDeliveryDate: schedOrderDue } }
    );

    // respectReminderTime before 09:00 IST skips; startReminderScheduler catches up immediately!
    const beforeNineIst = istDate(todayIst.year, todayIst.month, todayIst.day, 8, 30);
    const skippedRes = await evaluateDueReminders({
      now: beforeNineIst,
      respectReminderTime: true,
      reminderTime: '09:00',
      ownerId: owner1Id,
    });
    assert.equal(skippedRes.skippedBeforeReminderTime, true);

    const startRes = await startReminderScheduler({
      runImmediately: true,
      intervalMs: 60000,
    });
    assert.equal(startRes.started, true);
    assert.equal(isReminderSchedulerRunning(), true);
    assert.equal(startRes.initialResult.status, 'completed');
    assert.equal(stopReminderScheduler(), true);
    assert.equal(isReminderSchedulerRunning(), false);

    // Recovered active notification exists for schedOrderId
    const recoveredNotifs = await Notification.find({
      ownerId: owner1Id,
      orderId: schedOrderId,
      isResolved: false,
    });
    assert.equal(recoveredNotifs.length, 1);
    const targetNotifId = recoveredNotifs[0]._id.toString();

    // Concurrent overlap guard + error recovery tests
    let releaseSlowEval;
    const slowGate = new Promise((resolve) => {
      releaseSlowEval = resolve;
    });
    const slowPromise = runScheduledEvaluation({
      evaluator: async () => {
        await slowGate;
        return { ok: true };
      },
    });
    const overlapResult = await runScheduledEvaluation({
      evaluator: async () => ({ ok: true }),
    });
    assert.equal(overlapResult.skippedOverlap, true);
    releaseSlowEval();
    const slowDone = await slowPromise;
    assert.equal(slowDone.status, 'completed');

    const origConsoleError = console.error;
    console.error = () => {};
    const errEval = await runScheduledEvaluation({
      evaluator: async () => {
        throw new Error('Simulated transient DB error');
      },
    });
    console.error = origConsoleError;
    assert.equal(errEval.status, 'error');
    const postErrEval = await runScheduledEvaluation({
      evaluator: async () => ({ recovered: true }),
    });
    assert.equal(postErrEval.status, 'completed');

    // Timezone boundary test: 2026-12-10T18:45:00.000Z is 2026-12-11T00:15+05:30 IST
    const utcEveningAfterIstMidnight = new Date('2026-12-10T18:45:00.000Z');
    assert.equal(toCalendarDateString(utcEveningAfterIstMidnight, 'Asia/Kolkata'), '2026-12-11');
    assert.equal(
      getCalendarDaysDiff(new Date('2026-12-11T09:00:00.000Z'), utcEveningAfterIstMidnight, 'Asia/Kolkata'),
      0
    );

    // Notification API endpoints: list, filter, summary, read single, read-all
    const listRes = await apiRequest(`/api/notifications?orderId=${schedOrderId}&isResolved=false&page=1&limit=5`, {
      token: owner1Token,
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.notifications.length, 1);

    const getSingleRes = await apiRequest(`/api/notifications/${targetNotifId}`, {
      token: owner1Token,
    });
    assert.equal(getSingleRes.status, 200);
    assert.equal(getSingleRes.json.data.notification.isRead, false);
    assert.equal(getSingleRes.json.data.notification.isResolved, false);

    // Mark single notification read -> isRead: true, readAt set, isResolved STILL false
    const readSingleRes = await apiRequest(`/api/notifications/${targetNotifId}/read`, {
      method: 'PATCH',
      token: owner1Token,
    });
    assert.equal(readSingleRes.status, 200);
    assert.equal(readSingleRes.json.data.notification.isRead, true);
    assert.ok(readSingleRes.json.data.notification.readAt);
    assert.equal(readSingleRes.json.data.notification.isResolved, false);

    const summaryRes = await apiRequest('/api/notifications/summary', { token: owner1Token });
    assert.equal(summaryRes.status, 200);
    assert.equal(summaryRes.json.data.summary.countBasis, 'notifications');
    assert.ok(summaryRes.json.data.summary.orderDeadlineCount >= 1);

    const readAllRes = await apiRequest('/api/notifications/read-all', {
      method: 'PATCH',
      token: owner1Token,
    });
    assert.equal(readAllRes.status, 200);

    const afterReadAllSummary = await apiRequest('/api/notifications/summary', { token: owner1Token });
    assert.equal(afterReadAllSummary.json.data.summary.totalUnread, 0);
    assert.equal(afterReadAllSummary.json.data.summary.activeUnread, 0);

    // Deleting unmodified NEW order resolves its notifications
    const freshDelOrderRes = await apiRequest('/api/orders', {
      method: 'POST',
      token: owner1Token,
      body: {
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        expectedDeliveryDate: schedOrderDue.toISOString(),
        items: [{ quantity: 1, unitPrice: 1200, customizationValues: { Weave: 'Delete Test' } }],
      },
    });
    assert.equal(freshDelOrderRes.status, 201);
    const freshDelOrderId = freshDelOrderRes.json.data.order.id;
    assert.equal(
      await Notification.countDocuments({ ownerId: owner1Id, orderId: freshDelOrderId, isResolved: false }),
      1
    );

    const delOrderRes = await apiRequest(`/api/orders/${freshDelOrderId}`, {
      method: 'DELETE',
      token: owner1Token,
    });
    assert.equal(delOrderRes.status, 200);
    const activeAfterDelete = await Notification.countDocuments({
      ownerId: owner1Id,
      orderId: freshDelOrderId,
      isResolved: false,
    });
    assert.equal(activeAfterDelete, 0);

    // -------------------------------------------------------------------------
    // GROUP 5: Security, Validation & Legacy Compatibility
    // -------------------------------------------------------------------------
    console.log('5. Testing Cross-Artisan Isolation, Validation, Tampering & Legacy Orders...');

    // Unauthenticated access rejected with 401
    const unauthRes = await apiRequest('/api/notifications');
    assert.equal(unauthRes.status, 401);

    // Cross-artisan isolation returns 404
    const crossGet = await apiRequest(`/api/notifications/${targetNotifId}`, { token: owner2Token });
    assert.equal(crossGet.status, 404);
    const crossRead = await apiRequest(`/api/notifications/${targetNotifId}/read`, {
      method: 'PATCH',
      token: owner2Token,
    });
    assert.equal(crossRead.status, 404);

    // Direct client creation / update / deletion routes rejected
    const clientPost = await apiRequest('/api/notifications', {
      method: 'POST',
      token: owner1Token,
      body: { title: 'Spoofed' },
    });
    assert.equal(clientPost.status, 404);
    const clientPatch = await apiRequest(`/api/notifications/${targetNotifId}`, {
      method: 'PATCH',
      token: owner1Token,
      body: { isResolved: true },
    });
    assert.equal(clientPatch.status, 404);
    const clientDelete = await apiRequest(`/api/notifications/${targetNotifId}`, {
      method: 'DELETE',
      token: owner1Token,
    });
    assert.equal(clientDelete.status, 404);

    // Invalid query filters / IDs rejected cleanly with 400
    assert.equal(
      (await apiRequest('/api/notifications?type=FAKE_TYPE', { token: owner1Token })).status,
      400
    );
    assert.equal(
      (await apiRequest('/api/notifications?isRead=not_bool', { token: owner1Token })).status,
      400
    );
    assert.equal(
      (await apiRequest('/api/notifications?limit=250', { token: owner1Token })).status,
      400
    );
    assert.equal(
      (await apiRequest('/api/notifications/not-an-objectid', { token: owner1Token })).status,
      400
    );

    // Legacy order without deadlines or paise pricing evaluates without error
    await Order.collection.insertOne({
      ownerId: new mongoose.Types.ObjectId(owner2Id),
      orderNumber: `CF-LEG-${timestamp}`,
      customerId: new mongoose.Types.ObjectId(customerId),
      productTemplateId: new mongoose.Types.ObjectId(templateId),
      customerSnapshot: { name: 'Legacy Patron', phone: '+91 9000000000', email: '' },
      productTemplateSnapshot: {
        name: 'Legacy Craft',
        category: 'Craft',
        basePrice: 500,
        fields: [],
      },
      items: [
        {
          itemId: 'legacy-1',
          quantity: 1,
          unitPrice: 500,
          customFields: {},
        },
      ],
      status: 'IN_PROGRESS',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const legacyEval = await evaluateDueReminders({ now: new Date(), ownerId: owner2Id });
    assert.equal(legacyEval.created, 0);

    console.log('\nALL STEP 9 NOTIFICATION TESTS PASSED!\n');
  } finally {
    stopReminderScheduler();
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

runNotificationTests().catch((error) => {
  console.error('\nSTEP 9 NOTIFICATION TESTS FAILED:', error);
  process.exit(1);
});
