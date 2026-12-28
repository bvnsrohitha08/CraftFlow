import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import healthRoutes from '../routes/healthRoutes.js';
import authRoutes from '../routes/authRoutes.js';
import artisanProfileRoutes from '../routes/artisanProfileRoutes.js';
import customerRoutes from '../routes/customerRoutes.js';
import productTemplateRoutes from '../routes/productTemplateRoutes.js';
import orderRoutes from '../routes/orderRoutes.js';
import { notFoundHandler, errorHandler } from '../middleware/errorHandler.js';
import User from '../models/User.js';
import Customer from '../models/Customer.js';
import ProductTemplate from '../models/ProductTemplate.js';
import Order from '../models/Order.js';
import { calculatePaymentDeadlineSummary } from './deadline.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/artisan-profile', artisanProfileRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/product-templates', productTemplateRoutes);
app.use('/api/orders', orderRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

let server;

const istDateOffset = (daysOffset) => {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = fmt.formatToParts(now);
  const y = Number(parts.find((p) => p.type === 'year').value);
  const m = Number(parts.find((p) => p.type === 'month').value);
  const d = Number(parts.find((p) => p.type === 'day').value);
  // 00:00:00 IST (UTC+05:30) for the target IST calendar day so daysOffset <= 0
  // is deterministically non-future at any time of day while preserving IST calendar boundaries.
  const istMidnightUtcMs = Date.UTC(y, m - 1, d + daysOffset, 0, 0, 0) - 330 * 60 * 1000;
  return new Date(istMidnightUtcMs).toISOString();
};

async function runFinanceTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5009);
  const baseUrl = 'http://localhost:5009';
  const createdUserIds = [];

  console.log('\n--- STARTING STEP 8: PAYMENTS & FINANCIAL MANAGEMENT TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';

    // Register two separate OWNER accounts
    const owner1Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Finance Artisan One',
        email: `fin_owner1_${timestamp}@example.com`,
        password,
      }),
    });
    const owner1Data = await owner1Res.json();
    assert.equal(owner1Res.status, 201);
    const owner1Token = owner1Data.data.token;
    const owner1Id = owner1Data.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(owner1Id));

    const owner2Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Finance Artisan Two',
        email: `fin_owner2_${timestamp}@example.com`,
        password,
      }),
    });
    const owner2Token = (await owner2Res.json()).data.token;
    createdUserIds.push(new mongoose.Types.ObjectId((await Order.db.collection('users').findOne({ email: `fin_owner2_${timestamp}@example.com` }))._id));

    // Create customer & product template
    const custRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        name: 'Neha Kulkarni',
        phone: '+919866611122',
        addresses: [
          {
            label: 'Home',
            addressLine1: '18 Banyan Tree Rd',
            city: 'Nagpur',
            state: 'Maharashtra',
            postalCode: '440001',
            country: 'India',
          },
        ],
      }),
    });
    const custData = await custRes.json();
    const customerId = custData.data.customer.id;
    const addressId = custData.data.customer.addresses[0].id;

    const tplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        templateName: 'Handwoven Silk Stole',
        category: 'Textiles',
        fields: [
          { label: 'Weave', type: 'select', required: true, options: ['Kanjeevaram', 'Banarasi'] },
        ],
      }),
    });
    const templateId = (await tplRes.json()).data.template.id;

    // ------------------------------------------------------------------
    // A. PRICING, DECIMAL PRECISION, PARTIAL VS ZERO PRICING & VALIDATION
    // ------------------------------------------------------------------
    // Create an order with 1 priced item (19.99 * 3 = 59.97) and 1 unpriced item -> PARTIALLY_PRICED
    const partialOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        fulfilment: { method: 'LOCAL_DELIVERY' },
        items: [
          { customizationValues: { Weave: 'Kanjeevaram' }, quantity: 3, unitPrice: 19.99 },
          { customizationValues: { Weave: 'Banarasi' }, quantity: 2 },
        ],
      }),
    });
    assert.equal(partialOrderRes.status, 201);
    const partialOrder = (await partialOrderRes.json()).data.order;
    assert.equal(partialOrder.pricing.pricingStatus, 'PARTIALLY_PRICED');
    assert.equal(partialOrder.pricing.subtotal, null, 'Incomplete pricing must return null subtotal');
    assert.equal(partialOrder.pricing.finalOrderAmount, null, 'Incomplete pricing must return null finalOrderAmount');
    assert.equal(partialOrder.financeSummary.paymentSummary.paymentStatus, 'UNPRICED');
    assert.equal(partialOrder.financeSummary.paymentDeadlineSummary.paymentDeadlineStatus, 'UNPRICED');
    assert.equal(partialOrder.financeSummary.profitability.estimatedOrderProfit, null);

    // Reject payment against incomplete pricing (409)
    const payPartialRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        amount: 20,
        paymentDate: istDateOffset(0),
        paymentMethod: 'UPI',
        paymentType: 'ADVANCE',
      }),
    });
    assert.equal(payPartialRes.status, 409, 'Payment rejected against incomplete pricing');

    // Reject invalid monetary inputs (negative, >2 decimals, NaN/string)
    const badDecimalRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/pricing`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ deliveryCharges: 10.125 }),
    });
    assert.equal(badDecimalRes.status, 400, 'Excessive decimal precision (>2) rejected');

    const badNegRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/pricing`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ discount: -5 }),
    });
    assert.equal(badNegRes.status, 400, 'Negative monetary amount rejected');

    // Price second item explicitly at 0 (zero-priced item allowed!) + deliveryCharges + discount + paymentDueDate
    const item2Id = partialOrder.items[1].id;
    const priceCompleteRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/pricing`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        itemPrices: [{ itemId: item2Id, unitPrice: 0 }],
        deliveryCharges: 40.03,
        discount: 10,
        paymentDueDate: istDateOffset(2), // DUE_SOON
      }),
    });
    assert.equal(priceCompleteRes.status, 200);
    const pricedOrder = (await priceCompleteRes.json()).data.order;
    // 19.99 * 3 = 59.97 (5997 paise) + 2 * 0 = 59.97; + 40.03 (4003) - 10.00 (1000) = 90.00 (9000 paise)
    assert.equal(pricedOrder.pricing.pricingStatus, 'PRICED');
    assert.equal(pricedOrder.pricing.subtotalPaise, 5997);
    assert.equal(pricedOrder.pricing.subtotal, 59.97);
    assert.equal(pricedOrder.pricing.finalOrderAmountPaise, 9000);
    assert.equal(pricedOrder.pricing.finalOrderAmount, 90);
    assert.equal(pricedOrder.financeSummary.paymentSummary.paymentStatus, 'UNPAID');
    assert.equal(pricedOrder.financeSummary.paymentDeadlineSummary.paymentDeadlineStatus, 'DUE_SOON');

    // Reject discount exceeding subtotal + deliveryCharges
    const badDiscountRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/pricing`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ discount: 100.01 }),
    });
    assert.equal(badDiscountRes.status, 400, 'Discount exceeding subtotal + delivery rejected');

    // Approve order, then verify internal financialNotes do NOT invalidate approval,
    // whereas customer-facing price change DOES invalidate approval
    const approveRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/approval`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: pricedOrder.customerRevisionNumber,
      }),
    });
    assert.equal(approveRes.status, 200);

    const finNotesRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/pricing`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ financialNotes: 'Internal margin check ok' }),
    });
    assert.equal((await finNotesRes.json()).data.order.approvalStatus, 'APPROVED', 'Internal financialNotes preserve approval');

    const priceChangeRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/pricing`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ deliveryCharges: 50.03 }), // final becomes 100.00
    });
    const priceChangedOrder = (await priceChangeRes.json()).data.order;
    assert.equal(priceChangedOrder.pricing.finalOrderAmount, 100);
    assert.equal(priceChangedOrder.approvalStatus, 'PENDING', 'Customer-facing price change invalidates approval');

    // Recalculate totals via PATCH /api/orders/:id item modification
    const itemModRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        items: [
          { id: partialOrder.items[0].id, customizationValues: { Weave: 'Kanjeevaram' }, quantity: 3, unitPrice: 100 },
          { id: item2Id, customizationValues: { Weave: 'Banarasi' }, quantity: 2, unitPrice: 50 },
        ],
      }),
    });
    assert.equal(itemModRes.status, 200);
    const itemModOrder = (await itemModRes.json()).data.order;
    // 3*100 + 2*50 + 50.03 - 10 = 440.03
    assert.equal(itemModOrder.pricing.subtotal, 400);
    assert.equal(itemModOrder.pricing.finalOrderAmount, 440.03);
    console.log('✅ Pricing: decimals, zero-value items, discount guards, approval invalidation & recalculation passed');

    // ------------------------------------------------------------------
    // B. PAYMENTS, IDEMPOTENCY, VOIDING, OVERPAYMENT & LIFECYCLE INDEPENDENCE
    // ------------------------------------------------------------------
    // Record historical advance payment (before order creation date!) with idempotencyKey
    const advanceKey = `pay-adv-${timestamp}`;
    const advRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        amount: 140.03,
        paymentDate: '2025-01-15T10:00:00Z',
        paymentMethod: 'UPI',
        paymentType: 'ADVANCE',
        transactionReference: 'UPI-12345',
        notes: 'Historical advance before entry',
        idempotencyKey: advanceKey,
      }),
    });
    assert.equal(advRes.status, 201);
    const advData = await advRes.json();
    assert.equal(advData.data.order.financeSummary.paymentSummary.paymentStatus, 'PARTIALLY_PAID');
    assert.equal(advData.data.order.financeSummary.paymentSummary.pendingBalance, 300);

    // Retry same idempotencyKey + same payload -> 200 replay, no duplicate payment
    const advReplayRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        amount: 140.03,
        paymentDate: '2025-01-15T10:00:00Z',
        paymentMethod: 'UPI',
        paymentType: 'ADVANCE',
        transactionReference: 'UPI-12345',
        notes: 'Historical advance before entry',
        idempotencyKey: advanceKey,
      }),
    });
    assert.equal(advReplayRes.status, 200);
    assert.equal((await advReplayRes.json()).data.order.payments.length, 1, 'Idempotent retry must not duplicate payment');

    // Reuse same idempotencyKey with different payload -> 409 conflict
    const advConflictRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        amount: 150,
        paymentDate: '2025-01-15T10:00:00Z',
        paymentMethod: 'UPI',
        paymentType: 'ADVANCE',
        idempotencyKey: advanceKey,
      }),
    });
    assert.equal(advConflictRes.status, 409, 'Idempotency key reuse with different data rejected');

    // Reject zero, negative, future payment, and excessive payment
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ amount: 0, paymentDate: istDateOffset(0), paymentMethod: 'CASH', paymentType: 'INSTALLMENT' }),
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ amount: 100, paymentDate: istDateOffset(3), paymentMethod: 'CASH', paymentType: 'INSTALLMENT' }),
        })
      ).status,
      400
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ amount: 300.01, paymentDate: istDateOffset(0), paymentMethod: 'CASH', paymentType: 'INSTALLMENT' }),
        })
      ).status,
      409,
      'Excessive payment exceeding pendingBalance rejected'
    );

    // Record second installment (200) -> wrong entry, then void it with mandatory reason
    const instRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        amount: 200,
        paymentDate: istDateOffset(0),
        paymentMethod: 'BANK_TRANSFER',
        paymentType: 'INSTALLMENT',
      }),
    });
    assert.equal(instRes.status, 201);
    const wrongPaymentId = (await instRes.json()).data.payment.id;

    // Void without reason rejected (400)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments/${wrongPaymentId}/void`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({}),
        })
      ).status,
      400
    );

    const voidPayRes = await fetch(
      `${baseUrl}/api/orders/${partialOrder.id}/payments/${wrongPaymentId}/void`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ reason: 'Entered wrong amount' }),
      }
    );
    assert.equal(voidPayRes.status, 200);
    const afterVoidOrder = (await voidPayRes.json()).data.order;
    assert.equal(afterVoidOrder.payments.length, 2, 'Voided payment record preserved');
    assert.equal(afterVoidOrder.financeSummary.paymentSummary.totalReceived, 140.03, 'Voided payment excluded from totals');

    // Duplicate void rejected (409)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${partialOrder.id}/payments/${wrongPaymentId}/void`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ reason: 'Double void' }),
        })
      ).status,
      409
    );

    // Price reduction below already received amount (140.03) -> OVERPAID without mutating payment!
    const reduceBelowPaidRes = await fetch(`${baseUrl}/api/orders/${partialOrder.id}/pricing`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        itemPrices: [
          { itemId: partialOrder.items[0].id, unitPrice: 20 },
          { itemId: item2Id, unitPrice: 0 },
        ],
        deliveryCharges: 50,
        discount: 10,
      }), // 3*20 + 0 + 50 - 10 = 100.00 (< 140.03 received!)
    });
    assert.equal(reduceBelowPaidRes.status, 200);
    const overpaidOrder = (await reduceBelowPaidRes.json()).data.order;
    assert.equal(overpaidOrder.financeSummary.paymentSummary.paymentStatus, 'OVERPAID');
    assert.equal(overpaidOrder.financeSummary.paymentSummary.overpaidAmount, 40.03);
    assert.equal(overpaidOrder.financeSummary.paymentSummary.pendingBalance, 0);
    assert.equal(overpaidOrder.financeSummary.paymentDeadlineSummary.paymentDeadlineStatus, 'SETTLED');
    console.log('✅ Payments: historical advance, idempotency, voiding, overpayment on price reduction passed');

    // ------------------------------------------------------------------
    // C. LIFECYCLE INDEPENDENCE: POST-COMPLETION PAYMENTS, POST-DISPATCH PRICING LOCK & CANCELLED ORDERS
    // ------------------------------------------------------------------
    // Create an order with finalOrderAmount = 500, approve, produce, dispatch, deliver, complete WITHOUT paying first
    const compOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        fulfilment: { method: 'LOCAL_DELIVERY' },
        pricing: { paymentDueDate: istDateOffset(-2) }, // OVERDUE once priced
        items: [{ customizationValues: { Weave: 'Kanjeevaram' }, quantity: 2, unitPrice: 250 }],
      }),
    });
    const compOrder = (await compOrderRes.json()).data.order;
    const compItemId = compOrder.items[0].id;

    await fetch(`${baseUrl}/api/orders/${compOrder.id}/approval`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ approvalStatus: 'APPROVED', approvalChannel: 'PHONE', customerRevisionNumber: 1 }),
    });
    await fetch(`${baseUrl}/api/orders/${compOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    await fetch(`${baseUrl}/api/orders/${compOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    await fetch(`${baseUrl}/api/orders/${compOrder.id}/items/${compItemId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 2 }),
    });
    await fetch(`${baseUrl}/api/orders/${compOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
    });
    await fetch(`${baseUrl}/api/orders/${compOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DISPATCHED' }),
    });

    // Pricing protected after dispatch (409)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${compOrder.id}/pricing`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ discount: 50 }),
        })
      ).status,
      409,
      'Agreed pricing protected after dispatch'
    );

    await fetch(`${baseUrl}/api/orders/${compOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DELIVERED' }),
    });
    await fetch(`${baseUrl}/api/orders/${compOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });

    // COMPLETED order with pending balance remains eligible for OVERDUE payment alert!
    const compFinance = (
      await (
        await fetch(`${baseUrl}/api/orders/${compOrder.id}/finance`, {
          headers: { Authorization: `Bearer ${owner1Token}` },
        })
      ).json()
    ).data;
    assert.equal(compFinance.paymentDeadlineSummary.paymentDeadlineStatus, 'OVERDUE');
    assert.equal(compFinance.paymentDeadlineSummary.isPaymentOverdue, true);

    // Record legitimate final payment AFTER COMPLETED -> becomes PAID & SETTLED!
    const postCompPayRes = await fetch(`${baseUrl}/api/orders/${compOrder.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        amount: 500,
        paymentDate: istDateOffset(0),
        paymentMethod: 'CASH',
        paymentType: 'FINAL',
      }),
    });
    assert.equal(postCompPayRes.status, 201);
    const paidCompOrder = (await postCompPayRes.json()).data.order;
    assert.equal(paidCompOrder.status, 'COMPLETED');
    assert.equal(paidCompOrder.financeSummary.paymentSummary.paymentStatus, 'PAID');
    assert.equal(paidCompOrder.financeSummary.paymentDeadlineSummary.paymentDeadlineStatus, 'SETTLED');
    console.log('✅ Lifecycle independence, post-dispatch pricing lock & post-COMPLETED payment passed');

    // ------------------------------------------------------------------
    // D. EXPENSES, PROFITABILITY, ZERO-VALUE ORDER & CANCELLED ORDER
    // ------------------------------------------------------------------
    // Record expenses across all 5 categories (plus multiple in MATERIAL) and void one
    const expPayloads = [
      { category: 'MATERIAL', description: 'Raw silk yarn', amount: 150, expenseDate: istDateOffset(-1), idempotencyKey: `exp-1-${timestamp}` },
      { category: 'MATERIAL', description: 'Zari border thread', amount: 100, expenseDate: istDateOffset(-1) },
      { category: 'LABOUR', description: 'Handloom weaving', amount: 200, expenseDate: istDateOffset(0) },
      { category: 'PACKAGING', description: 'Gift box', amount: 50, expenseDate: istDateOffset(0) },
      { category: 'DELIVERY', description: 'Local rider payout', amount: 80, expenseDate: istDateOffset(0) },
      { category: 'OTHER', description: 'Misc finishing', amount: 20, expenseDate: istDateOffset(0) },
    ];
    let wrongExpId;
    for (let i = 0; i < expPayloads.length; i += 1) {
      const r = await fetch(`${baseUrl}/api/orders/${compOrder.id}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify(expPayloads[i]),
      });
      assert.equal(r.status, 201);
      if (i === 5) wrongExpId = (await r.json()).data.expense.id;
    }

    // Expense idempotency replay check
    const expReplayRes = await fetch(`${baseUrl}/api/orders/${compOrder.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify(expPayloads[0]),
    });
    assert.equal(expReplayRes.status, 200);

    // Void the OTHER (20) expense -> active expenses = 150+100+200+50+80 = 580
    // Final order amount = 500, totalReceived = 500 -> estimatedProfit = -80, margin = -16%, netCashFlow = -80
    const voidExpRes = await fetch(
      `${baseUrl}/api/orders/${compOrder.id}/expenses/${wrongExpId}/void`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ reason: 'Not needed for this order' }),
      }
    );
    assert.equal(voidExpRes.status, 200);
    const expAfterVoid = (await voidExpRes.json()).data.order;
    assert.equal(expAfterVoid.expenses.length, 6, 'Voided expense preserved');
    assert.equal(expAfterVoid.financeSummary.expenseSummary.totalExpenses, 580);
    assert.equal(expAfterVoid.financeSummary.expenseSummary.expensesByCategory.MATERIAL, 250);
    assert.equal(expAfterVoid.financeSummary.profitability.estimatedOrderProfit, -80, 'Negative profit supported');
    assert.equal(expAfterVoid.financeSummary.profitability.estimatedProfitMargin, -16);
    assert.equal(expAfterVoid.financeSummary.profitability.netRecordedCashFlow, -80);

    // Zero-value fully priced order -> PAID with null profit margin
    const zeroOrder = (
      await (
        await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({
            customerId,
            productTemplateId: templateId,
            deliveryAddressId: addressId,
            items: [{ customizationValues: { Weave: 'Banarasi' }, quantity: 1, unitPrice: 0 }],
          }),
        })
      ).json()
    ).data.order;
    assert.equal(zeroOrder.pricing.pricingStatus, 'PRICED');
    assert.equal(zeroOrder.financeSummary.paymentSummary.paymentStatus, 'PAID');
    assert.equal(zeroOrder.financeSummary.profitability.estimatedProfitMargin, null);

    // Cancelled order financial handling: advance (100) retained, expense (40) preserved, new payment blocked
    const cancelFinOrder = (
      await (
        await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({
            customerId,
            productTemplateId: templateId,
            deliveryAddressId: addressId,
            pricing: { paymentDueDate: istDateOffset(-1) },
            items: [{ customizationValues: { Weave: 'Banarasi' }, quantity: 1, unitPrice: 300 }],
          }),
        })
      ).json()
    ).data.order;
    await fetch(`${baseUrl}/api/orders/${cancelFinOrder.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ amount: 100, paymentDate: istDateOffset(0), paymentMethod: 'UPI', paymentType: 'ADVANCE' }),
    });
    await fetch(`${baseUrl}/api/orders/${cancelFinOrder.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ category: 'MATERIAL', description: 'Cut fabric', amount: 40, expenseDate: istDateOffset(0) }),
    });
    const cancelledRes = await fetch(`${baseUrl}/api/orders/${cancelFinOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    const cancelledFin = (await cancelledRes.json()).data.order;
    assert.equal(cancelledFin.financeSummary.paymentSummary.pendingBalance, 0, 'Cancelled order not collectible pending');
    assert.equal(cancelledFin.financeSummary.paymentSummary.retainedCustomerFunds, 100, 'Retained customer funds exposed');
    assert.equal(cancelledFin.financeSummary.profitability.estimatedOrderProfit, null, 'Cancelled order not earned revenue');
    assert.equal(cancelledFin.financeSummary.profitability.netRecordedCashFlow, 60);
    assert.equal(cancelledFin.financeSummary.paymentDeadlineSummary.paymentDeadlineStatus, 'CANCELLED');
    assert.equal(cancelledFin.financeSummary.paymentDeadlineSummary.isPaymentOverdue, false);

    // Reject new payment on cancelled order (409)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${cancelFinOrder.id}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ amount: 50, paymentDate: istDateOffset(0), paymentMethod: 'CASH', paymentType: 'OTHER' }),
        })
      ).status,
      409
    );
    console.log('✅ Expenses, voiding, negative profit, zero-value order & cancelled order rules passed');

    // ------------------------------------------------------------------
    // E. PAYMENT DEADLINE TIMEZONE BOUNDARIES, FILTERING, SECURITY & COMPATIBILITY
    // ------------------------------------------------------------------
    const tzDueToday = calculatePaymentDeadlineSummary(
      { status: 'NEW', pricing: { paymentDueDate: '2026-12-01T00:00:00+05:30' } },
      { pricingStatus: 'PRICED', paymentStatus: 'UNPAID' },
      { now: new Date('2026-11-30T18:30:00Z'), timeZone: 'Asia/Kolkata' }
    );
    assert.equal(tzDueToday.paymentDeadlineStatus, 'DUE_TODAY');
    assert.equal(tzDueToday.daysUntilPaymentDue, 0);

    const tzDueSoon = calculatePaymentDeadlineSummary(
      { status: 'NEW', pricing: { paymentDueDate: '2026-12-01T00:00:00+05:30' } },
      { pricingStatus: 'PRICED', paymentStatus: 'PARTIALLY_PAID' },
      { now: new Date('2026-11-30T18:29:59Z'), timeZone: 'Asia/Kolkata' }
    );
    assert.equal(tzDueSoon.paymentDeadlineStatus, 'DUE_SOON');
    assert.equal(tzDueSoon.daysUntilPaymentDue, 1);

    // Filter by paymentStatus=OVERPAID and paymentDeadlineStatus=SETTLED
    const fOverpaid = await (
      await fetch(`${baseUrl}/api/orders?paymentStatus=OVERPAID`, {
        headers: { Authorization: `Bearer ${owner1Token}` },
      })
    ).json();
    assert.equal(fOverpaid.data.orders.length, 1);
    assert.equal(fOverpaid.data.orders[0].id, partialOrder.id);

    const fSettled = await (
      await fetch(`${baseUrl}/api/orders?paymentDeadlineStatus=SETTLED`, {
        headers: { Authorization: `Bearer ${owner1Token}` },
      })
    ).json();
    assert.ok(fSettled.data.orders.length >= 2);

    // Cross-artisan (404) & unauthenticated (401)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${partialOrder.id}/finance`, {
          headers: { Authorization: `Bearer ${owner2Token}` },
        })
      ).status,
      404
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/orders/${partialOrder.id}/finance`)).status,
      401
    );

    // Tampering protection via general PATCH
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${zeroOrder.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ payments: [] }),
        })
      ).status,
      400
    );

    // Prevent permanent deletion of NEW order that has only a voided expense (financial record)
    const expOnlyOrder = (
      await (
        await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({
            customerId,
            productTemplateId: templateId,
            deliveryAddressId: addressId,
            items: [{ customizationValues: { Weave: 'Banarasi' }, quantity: 1 }],
          }),
        })
      ).json()
    ).data.order;
    const expAdd = (
      await (
        await fetch(`${baseUrl}/api/orders/${expOnlyOrder.id}/expenses`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ category: 'OTHER', description: 'Sample', amount: 10, expenseDate: istDateOffset(0) }),
        })
      ).json()
    ).data.expense;
    await fetch(`${baseUrl}/api/orders/${expOnlyOrder.id}/expenses/${expAdd.id}/void`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ reason: 'Voided test expense' }),
    });
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${expOnlyOrder.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${owner1Token}` },
        })
      ).status,
      409,
      'Orders containing voided financial records cannot be permanently deleted'
    );

    // Concurrent financial writes -> VersionError protection
    const docA = await Order.findById(zeroOrder.id);
    const docB = await Order.findById(zeroOrder.id);
    docA.pricing.financialNotes = 'Concurrent fin A';
    await docA.save();
    docB.pricing.financialNotes = 'Stale fin B';
    await assert.rejects(() => docB.save(), { name: 'VersionError' });

    // Legacy order compatibility: existing unitPrice: 200 (INR) with NO unitPricePaise
    // MUST resolve as ₹200 (20000 paise), NOT 200 paise (₹2)!
    const legacyId = (
      await Order.collection.insertOne({
        ownerId: new mongoose.Types.ObjectId(owner1Id),
        customerId: new mongoose.Types.ObjectId(customerId),
        orderNumber: `CF-LEGACY-FIN-${timestamp}`,
        productTemplateId: new mongoose.Types.ObjectId(templateId),
        templateSnapshot: {
          templateId: new mongoose.Types.ObjectId(templateId),
          templateName: 'Legacy Stole',
          category: 'Textiles',
          fields: [{ label: 'Weave', type: 'select', required: true, options: ['Banarasi'] }],
        },
        customerSnapshot: { name: 'Neha Kulkarni', phone: '+919866611122', email: '' },
        deliveryAddress: {
          phone: '+919866611122',
          addressLine1: '18 Banyan Tree Rd',
          city: 'Nagpur',
          state: 'Maharashtra',
          postalCode: '440001',
          country: 'India',
        },
        items: [
          {
            _id: new mongoose.Types.ObjectId(),
            itemNumber: 1,
            customizationValues: { Weave: 'Banarasi' },
            quantity: 2,
            unitPrice: 200,
          },
        ],
        status: 'COMPLETED',
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    ).insertedId;

    const legacyFin = (
      await (
        await fetch(`${baseUrl}/api/orders/${legacyId.toString()}/finance`, {
          headers: { Authorization: `Bearer ${owner1Token}` },
        })
      ).json()
    ).data;
    assert.equal(legacyFin.pricing.subtotal, 400, 'Legacy rupee unitPrice=200 * qty=2 must be ₹400, NOT ₹4');
    assert.equal(legacyFin.pricing.subtotalPaise, 40000);
    assert.equal(legacyFin.paymentSummary.paymentStatus, 'UNPAID');
    assert.equal(legacyFin.paymentDeadlineSummary.paymentDeadlineStatus, 'NO_DEADLINE');
    console.log('✅ Payment deadlines, filters, security, concurrency & legacy unitPrice compatibility passed');

    console.log('\n================================================');
    console.log('🎉 ALL STEP 8 PAYMENTS & FINANCIAL TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ Financial management test failed:', err);
    process.exitCode = 1;
  } finally {
    if (createdUserIds.length > 0) {
      await Order.deleteMany({ ownerId: { $in: createdUserIds } }).catch(() => {});
      await ProductTemplate.deleteMany({ ownerId: { $in: createdUserIds } }).catch(() => {});
      await Customer.deleteMany({ ownerId: { $in: createdUserIds } }).catch(() => {});
      await User.collection.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {});
    }
    if (server) server.close();
    await mongoose.disconnect().catch(() => {});
    process.exit(process.exitCode || 0);
  }
}

runFinanceTests();
