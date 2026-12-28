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
import { calculateDeadlineSummary } from './deadline.js';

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

/**
 * Compute an ISO date string shifted by N calendar days relative to Asia/Kolkata today.
 */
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
  // Noon IST (06:30 UTC) avoids any midnight boundary ambiguity
  return new Date(Date.UTC(y, m - 1, d + daysOffset, 6, 30, 0)).toISOString();
};

async function runProductionTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5007);
  const baseUrl = 'http://localhost:5007';
  const createdUserIds = [];

  console.log('\n--- STARTING STEP 6: PRODUCTION TRACKING & DEADLINE READINESS TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';

    // Register two separate OWNER accounts
    const owner1Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Prod Artisan One',
        email: `prod_owner1_${timestamp}@example.com`,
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
        name: 'Prod Artisan Two',
        email: `prod_owner2_${timestamp}@example.com`,
        password,
      }),
    });
    const owner2Data = await owner2Res.json();
    assert.equal(owner2Res.status, 201);
    const owner2Token = owner2Data.data.token;
    createdUserIds.push(new mongoose.Types.ObjectId(owner2Data.data.user.id));

    // Create customer & product template
    const custRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        name: 'Kavya Menon',
        phone: '+919844455566',
        addresses: [
          {
            label: 'Home',
            addressLine1: '21 Lake View',
            city: 'Pune',
            state: 'Maharashtra',
            postalCode: '411001',
            country: 'India',
          },
        ],
      }),
    });
    const custData = await custRes.json();
    assert.equal(custRes.status, 201);
    const customerId = custData.data.customer.id;
    const addressId = custData.data.customer.addresses[0].id;

    const tplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Hand-Painted Ceramic Mug',
        category: 'Pottery',
        fields: [
          { label: 'Glaze Color', type: 'select', required: true, options: ['Cobalt', 'Sage', 'Terracotta'] },
          { label: 'Initials', type: 'text', required: false },
        ],
      }),
    });
    const tplData = await tplRes.json();
    assert.equal(tplRes.status, 201);
    const templateId = tplData.data.template.id;

    // ------------------------------------------------------------------
    // A. ITEM MANAGEMENT & DEFAULTS
    // ------------------------------------------------------------------
    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        expectedDeliveryDate: istDateOffset(2), // DUE_SOON
        items: [
          { customizationValues: { 'Glaze Color': 'Cobalt', Initials: 'KM' }, quantity: 4, unitPrice: 300 },
          { customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2, unitPrice: 300 },
        ],
      }),
    });
    const orderData = await orderRes.json();
    assert.equal(orderRes.status, 201);
    const order = orderData.data.order;
    const itemAId = order.items[0].id;
    const itemBId = order.items[1].id;
    assert.ok(itemAId && itemBId && itemAId !== itemBId, 'Stable item identifiers generated');
    assert.equal(order.items[0].completedQuantity, 0, 'New items default to 0 completedQuantity');
    assert.equal(order.items[0].productionStatus, 'NOT_STARTED', 'New items default to NOT_STARTED');
    assert.equal(order.productionSummary.totalOrderedQuantity, 6);
    assert.equal(order.productionSummary.totalCompletedQuantity, 0);
    assert.equal(order.productionSummary.productionProgressPercentage, 0);
    assert.equal(order.deadlineSummary.deadlineStatus, 'DUE_SOON');

    // Reject duplicate item IDs on PATCH
    const dupItemIdRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        items: [
          { id: itemAId, customizationValues: { 'Glaze Color': 'Cobalt', Initials: 'KM' }, quantity: 4 },
          { id: itemAId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2 },
        ],
      }),
    });
    assert.equal(dupItemIdRes.status, 400, 'Duplicate item IDs must be rejected');

    // Reject unknown item ID on PATCH
    const unknownItemIdRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        items: [
          { id: new mongoose.Types.ObjectId().toString(), customizationValues: { 'Glaze Color': 'Cobalt' }, quantity: 4 },
        ],
      }),
    });
    assert.equal(unknownItemIdRes.status, 400, 'Unknown item ID must be rejected');

    // Reorder items + add third item -> preserve IDs of A and B
    const reorderRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        items: [
          { id: itemBId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2, unitPrice: 300 },
          { id: itemAId, customizationValues: { 'Glaze Color': 'Cobalt', Initials: 'KM' }, quantity: 4, unitPrice: 300 },
          { customizationValues: { 'Glaze Color': 'Terracotta' }, quantity: 1, unitPrice: 350 },
        ],
      }),
    });
    const reorderData = await reorderRes.json();
    assert.equal(reorderRes.status, 200);
    assert.equal(reorderData.data.order.items[0].id, itemBId, 'Item B ID preserved after reorder');
    assert.equal(reorderData.data.order.items[0].itemNumber, 1, 'itemNumber reflects display order');
    assert.equal(reorderData.data.order.items[1].id, itemAId, 'Item A ID preserved after reorder');
    const itemCId = reorderData.data.order.items[2].id;

    // Remove newly added itemC (0 completed) -> A and B IDs remain unchanged
    const removeCRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        items: [
          { id: itemAId, customizationValues: { 'Glaze Color': 'Cobalt', Initials: 'KM' }, quantity: 4, unitPrice: 300 },
          { id: itemBId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2, unitPrice: 300 },
        ],
      }),
    });
    assert.equal(removeCRes.status, 200);
    const afterRemoveC = (await removeCRes.json()).data.order;
    assert.equal(afterRemoveC.items.length, 2);
    assert.equal(afterRemoveC.items[0].id, itemAId);
    assert.equal(afterRemoveC.items[1].id, itemBId);
    assert.notEqual(itemCId, itemAId);
    console.log('✅ Item management: stable IDs, add/remove/reorder, duplicate & unknown ID rejection passed');

    // ------------------------------------------------------------------
    // B. APPROVAL SAFETY & LIFECYCLE GATES BEFORE PRODUCTION
    // ------------------------------------------------------------------
    // Missing customerRevisionNumber rejected (400)
    const missingRevApprovalRes = await fetch(`${baseUrl}/api/orders/${order.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ approvalStatus: 'APPROVED', approvalChannel: 'WHATSAPP' }),
    });
    assert.equal(missingRevApprovalRes.status, 400, 'Missing customerRevisionNumber must be rejected (400)');

    // Outdated customerRevisionNumber rejected (409)
    const outdatedRevApprovalRes = await fetch(`${baseUrl}/api/orders/${order.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: 1,
      }),
    });
    assert.equal(outdatedRevApprovalRes.status, 409, 'Outdated customerRevisionNumber must be rejected (409)');

    // Production update rejected while status is NEW (409)
    const prodOnNewRes = await fetch(
      `${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({ completedQuantity: 1 }),
      }
    );
    assert.equal(prodOnNewRes.status, 409, 'Production update rejected outside IN_PROGRESS');

    // Approve current customerRevisionNumber, confirm, and start production
    const approveRes = await fetch(`${baseUrl}/api/orders/${order.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: afterRemoveC.customerRevisionNumber,
      }),
    });
    assert.equal(approveRes.status, 200);

    const confirmRes = await fetch(`${baseUrl}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    assert.equal(confirmRes.status, 200);

    // Production update rejected while CONFIRMED (not yet IN_PROGRESS)
    const prodOnConfirmedRes = await fetch(
      `${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({ completedQuantity: 1 }),
      }
    );
    assert.equal(prodOnConfirmedRes.status, 409);

    const startProdRes = await fetch(`${baseUrl}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(startProdRes.status, 200);
    console.log('✅ Approval safety (explicit customerRevisionNumber) and pre-IN_PROGRESS gates passed');

    // ------------------------------------------------------------------
    // C. ITEM PRODUCTION UPDATES, SUMMARY, HISTORY & CORRECTIONS
    // ------------------------------------------------------------------
    // Reject negative, fractional, excessive, and direct productionStatus override
    const negRes = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: -1 }),
    });
    assert.equal(negRes.status, 400, 'Negative completedQuantity rejected');

    const fracRes = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 1.5 }),
    });
    assert.equal(fracRes.status, 400, 'Fractional completedQuantity rejected');

    const excessRes = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 5 }),
    });
    assert.equal(excessRes.status, 400, 'Excessive completedQuantity rejected');

    const overrideStatusRes = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 2, productionStatus: 'COMPLETED' }),
    });
    assert.equal(overrideStatusRes.status, 400, 'Direct productionStatus override rejected');

    // Update itemA to 2/4 (IN_PROGRESS)
    const p1Res = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 2, productionNotes: 'Glazed first 2 mugs' }),
    });
    assert.equal(p1Res.status, 200);
    const p1Order = (await p1Res.json()).data.order;
    assert.equal(p1Order.items[0].productionStatus, 'IN_PROGRESS');
    assert.ok(p1Order.items[0].productionStartedAt, 'productionStartedAt set');
    assert.equal(p1Order.items[0].productionCompletedAt, null, 'productionCompletedAt stays null');
    assert.equal(p1Order.approvalStatus, 'APPROVED', 'Production update must preserve approval');
    assert.equal(p1Order.customerRevisionNumber, afterRemoveC.customerRevisionNumber, 'Production update must not increment customerRevisionNumber');
    assert.equal(p1Order.productionSummary.totalCompletedQuantity, 2);
    assert.equal(p1Order.productionSummary.remainingQuantity, 4);
    assert.equal(p1Order.productionSummary.productionProgressPercentage, 33.33);
    assert.equal(p1Order.productionSummary.productionStatus, 'IN_PROGRESS');

    // Unchanged production call -> does not add duplicate history entry
    const pNoopRes = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 2, productionNotes: 'Glazed first 2 mugs' }),
    });
    assert.equal(pNoopRes.status, 200);
    assert.equal((await pNoopRes.json()).data.order.productionHistory.length, 1, 'Unchanged production update should not add history');

    // Complete itemA (4/4) -> sets productionCompletedAt, then correct back to 3/4 -> clears productionCompletedAt
    const pCompleteARes = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 4 }),
    });
    const pCompleteA = (await pCompleteARes.json()).data.order;
    assert.equal(pCompleteA.items[0].productionStatus, 'COMPLETED');
    assert.ok(pCompleteA.items[0].productionCompletedAt, 'productionCompletedAt set at 4/4');
    assert.equal(pCompleteA.productionSummary.completedItems, 1);

    const pCorrectARes = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 3, reason: '1 mug chipped in kiln' }),
    });
    const pCorrectA = (await pCorrectARes.json()).data.order;
    assert.equal(pCorrectA.items[0].productionStatus, 'IN_PROGRESS');
    assert.equal(pCorrectA.items[0].productionCompletedAt, null, 'productionCompletedAt cleared when reduced below quantity');

    // Premature READY_FOR_DELIVERY rejected (409)
    const prematureReadyRes = await fetch(`${baseUrl}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
    });
    assert.equal(prematureReadyRes.status, 409, 'Cannot mark READY_FOR_DELIVERY before 100% production');

    // GET /production and GET /production/history
    const getProdRes = await fetch(`${baseUrl}/api/orders/${order.id}/production`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(getProdRes.status, 200);
    const getProdData = await getProdRes.json();
    assert.equal(getProdData.data.productionSummary.totalCompletedQuantity, 3);

    const getProdHistRes = await fetch(`${baseUrl}/api/orders/${order.id}/production/history`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(getProdHistRes.status, 200);
    assert.equal((await getProdHistRes.json()).data.productionHistory.length, 3);
    console.log('✅ Production updates, timestamps, corrections, summary, and history passed');

    // ------------------------------------------------------------------
    // D. ORDER MODIFICATION + PRODUCTION INTEGRATION
    // ------------------------------------------------------------------
    // Prevent direct production metadata tampering via PATCH /api/orders/:id
    const tamperProdMetaRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        items: [
          {
            id: itemAId,
            customizationValues: { 'Glaze Color': 'Cobalt', Initials: 'KM' },
            quantity: 4,
            completedQuantity: 4,
          },
          { id: itemBId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2 },
        ],
      }),
    });
    assert.equal(tamperProdMetaRes.status, 400, 'Direct completedQuantity tampering via PATCH /orders/:id rejected');

    const tamperHistRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ productionHistory: [] }),
    });
    assert.equal(tamperHistRes.status, 400, 'Direct productionHistory tampering rejected');

    // Reject unsafe quantity reduction below completedQuantity (3 -> 2)
    const unsafeReduceRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        items: [
          { id: itemAId, customizationValues: { 'Glaze Color': 'Cobalt', Initials: 'KM' }, quantity: 2 },
          { id: itemBId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2 },
        ],
      }),
    });
    assert.equal(unsafeReduceRes.status, 409, 'Reducing quantity below completedQuantity rejected (409)');

    // Reject design change on itemA (completedQuantity=3) without resetProduction + reason
    const unsafeDesignRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        items: [
          { id: itemAId, customizationValues: { 'Glaze Color': 'Terracotta', Initials: 'KM' }, quantity: 4 },
          { id: itemBId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2 },
        ],
      }),
    });
    assert.equal(unsafeDesignRes.status, 409, 'Design change after production without resetProduction rejected');

    // Reject removing itemA (completedQuantity=3) without resetProduction + reason
    const unsafeRemoveRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        items: [{ id: itemBId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2 }],
      }),
    });
    assert.equal(unsafeRemoveRes.status, 409, 'Removing item with completed production without reset rejected');

    // Increase ordered quantity on itemA (4 -> 5) preserving completedQuantity=3 -> recalc progress (3/7 = 42.86%)
    const incQtyRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        items: [
          { id: itemAId, customizationValues: { 'Glaze Color': 'Cobalt', Initials: 'KM' }, quantity: 5, unitPrice: 300 },
          { id: itemBId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 2, unitPrice: 300 },
        ],
      }),
    });
    assert.equal(incQtyRes.status, 200);
    const incQtyOrder = (await incQtyRes.json()).data.order;
    assert.equal(incQtyOrder.items[0].completedQuantity, 3, 'completedQuantity preserved on quantity increase');
    assert.equal(incQtyOrder.productionSummary.totalOrderedQuantity, 7);
    assert.equal(incQtyOrder.approvalStatus, 'PENDING', 'Customer-facing edit reset approval');

    // Production update blocked while approvalStatus is PENDING after modification
    const blockedUnapprovedProdRes = await fetch(
      `${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ completedQuantity: 4 }),
      }
    );
    assert.equal(blockedUnapprovedProdRes.status, 409, 'Production update blocked without current approval');

    // Re-approve, then test explicit design reset with resetProduction: true + reason on itemA
    await fetch(`${baseUrl}/api/orders/${order.id}/approval`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'PHONE',
        customerRevisionNumber: incQtyOrder.customerRevisionNumber,
      }),
    });

    const resetDesignRes = await fetch(`${baseUrl}/api/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        resetProduction: true,
        reason: 'Customer switched glaze color to Terracotta',
        items: [
          { id: itemAId, customizationValues: { 'Glaze Color': 'Terracotta', Initials: 'KM' }, quantity: 2, unitPrice: 300 },
          { id: itemBId, customizationValues: { 'Glaze Color': 'Sage' }, quantity: 1, unitPrice: 300 },
        ],
      }),
    });
    assert.equal(resetDesignRes.status, 200);
    const resetDesignOrder = (await resetDesignRes.json()).data.order;
    assert.equal(resetDesignOrder.items[0].completedQuantity, 0, 'Item A completedQuantity reset to 0 on design change');
    assert.equal(resetDesignOrder.productionHistory.length, 4, 'Previous progress preserved in productionHistory');
    console.log('✅ Order modification + production integration (increase, unsafe reduction, reset, tamper block) passed');

    // ------------------------------------------------------------------
    // E. REVISED LIFECYCLE: 100% PRODUCTION -> READY_FOR_DELIVERY & REOPEN
    // ------------------------------------------------------------------
    // Re-approve latest customerRevisionNumber, produce both items to 100%
    await fetch(`${baseUrl}/api/orders/${order.id}/approval`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: resetDesignOrder.customerRevisionNumber,
      }),
    });

    await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 2 }),
    });
    const fullProdRes = await fetch(`${baseUrl}/api/orders/${order.id}/items/${itemBId}/production`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ completedQuantity: 1 }),
    });
    const fullProdOrder = (await fullProdRes.json()).data.order;
    assert.equal(fullProdOrder.productionSummary.productionStatus, 'COMPLETED');
    assert.equal(fullProdOrder.productionSummary.productionProgressPercentage, 100);
    assert.equal(fullProdOrder.status, 'IN_PROGRESS', 'Order status must NOT auto-change when production hits 100%');

    // Direct IN_PROGRESS -> COMPLETED rejected (400)
    const directCompleteRes = await fetch(`${baseUrl}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    assert.equal(directCompleteRes.status, 400, 'Direct IN_PROGRESS -> COMPLETED must be rejected');

    // Explicitly mark READY_FOR_DELIVERY
    const markReadyRes = await fetch(`${baseUrl}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
    });
    assert.equal(markReadyRes.status, 200);
    assert.equal((await markReadyRes.json()).data.order.status, 'READY_FOR_DELIVERY');

    // Controlled reopening of READY_FOR_DELIVERY -> IN_PROGRESS requires reason
    const reopenNoReasonRes = await fetch(`${baseUrl}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(reopenNoReasonRes.status, 400, 'Reopening READY_FOR_DELIVERY without reason must be rejected');

    const reopenOkRes = await fetch(`${baseUrl}/api/orders/${order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'IN_PROGRESS', reason: 'Final glaze touch-up needed' }),
    });
    assert.equal(reopenOkRes.status, 200);
    const reopenedOrder = (await reopenOkRes.json()).data.order;
    assert.equal(reopenedOrder.status, 'IN_PROGRESS');
    assert.ok(reopenedOrder.productionHistory.length >= 4, 'Production history preserved on reopen');
    console.log('✅ Revised lifecycle: no auto-transition, READY_FOR_DELIVERY, no IN_PROGRESS->COMPLETED, controlled reopen passed');

    // ------------------------------------------------------------------
    // F. DEADLINE READINESS, TIMEZONE BOUNDARIES & FILTERING
    // ------------------------------------------------------------------
    const createDeadlineOrder = async (expectedDeliveryDate) => {
      const r = await fetch(`${baseUrl}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({
          customerId,
          productTemplateId: templateId,
          deliveryAddressId: addressId,
          expectedDeliveryDate,
          items: [{ customizationValues: { 'Glaze Color': 'Cobalt' }, quantity: 1 }],
        }),
      });
      assert.equal(r.status, 201);
      return (await r.json()).data.order;
    };

    const noDeadlineOrder = await createDeadlineOrder(null);
    assert.equal(noDeadlineOrder.deadlineSummary.deadlineStatus, 'NO_DEADLINE');
    assert.equal(noDeadlineOrder.deadlineSummary.daysUntilDeadline, null);
    assert.equal(noDeadlineOrder.deadlineSummary.isOverdue, false);

    const upcomingOrder = await createDeadlineOrder(istDateOffset(7));
    assert.equal(upcomingOrder.deadlineSummary.deadlineStatus, 'UPCOMING');
    assert.equal(upcomingOrder.deadlineSummary.daysUntilDeadline, 7);

    const dueTodayOrder = await createDeadlineOrder(istDateOffset(0));
    assert.equal(dueTodayOrder.deadlineSummary.deadlineStatus, 'DUE_TODAY');
    assert.equal(dueTodayOrder.deadlineSummary.daysUntilDeadline, 0);

    const overdueOrder = await createDeadlineOrder(istDateOffset(-2));
    assert.equal(overdueOrder.deadlineSummary.deadlineStatus, 'OVERDUE');
    assert.equal(overdueOrder.deadlineSummary.isOverdue, true);
    assert.equal(overdueOrder.deadlineSummary.daysUntilDeadline, -2);

    // READY_FOR_DELIVERY remains eligible for OVERDUE alert!
    await Order.updateOne({ _id: overdueOrder.id }, { $set: { status: 'READY_FOR_DELIVERY' } });
    const readyOverdueRes = await fetch(`${baseUrl}/api/orders/${overdueOrder.id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const readyOverdue = (await readyOverdueRes.json()).data.order;
    assert.equal(readyOverdue.deadlineSummary.deadlineStatus, 'OVERDUE');
    assert.equal(readyOverdue.deadlineSummary.isOverdue, true);

    // Cancel dueTodayOrder -> becomes CLOSED and not overdue
    await fetch(`${baseUrl}/api/orders/${dueTodayOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    const closedRes = await fetch(`${baseUrl}/api/orders/${dueTodayOrder.id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const closedOrder = (await closedRes.json()).data.order;
    assert.equal(closedOrder.deadlineSummary.deadlineStatus, 'CLOSED');
    assert.equal(closedOrder.deadlineSummary.isOverdue, false);

    // Deadline update reflected immediately
    const changeDeadlineRes = await fetch(`${baseUrl}/api/orders/${noDeadlineOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ expectedDeliveryDate: istDateOffset(1) }),
    });
    assert.equal((await changeDeadlineRes.json()).data.order.deadlineSummary.deadlineStatus, 'DUE_SOON');

    // Filter by deadlineStatus=OVERDUE
    const filterOverdueRes = await fetch(`${baseUrl}/api/orders?deadlineStatus=OVERDUE`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const filterOverdueData = await filterOverdueRes.json();
    assert.equal(filterOverdueRes.status, 200);
    assert.equal(filterOverdueData.data.orders.length, 1);
    assert.equal(filterOverdueData.data.orders[0].id, overdueOrder.id);

    // Asia/Kolkata calendar-date timezone boundary verification:
    // 2026-11-30T18:30:00Z is 2026-12-01 00:00:00 IST (DUE_TODAY for 2026-12-01)
    // 2026-11-30T18:29:59Z is 2026-11-30 23:59:59 IST (DUE_SOON: 1 day before 2026-12-01)
    const tzBoundaryToday = calculateDeadlineSummary(
      { expectedDeliveryDate: '2026-12-01T00:00:00+05:30', status: 'NEW' },
      { now: new Date('2026-11-30T18:30:00Z'), timeZone: 'Asia/Kolkata' }
    );
    assert.equal(tzBoundaryToday.daysUntilDeadline, 0);
    assert.equal(tzBoundaryToday.deadlineStatus, 'DUE_TODAY');

    const tzBoundaryBeforeMidnight = calculateDeadlineSummary(
      { expectedDeliveryDate: '2026-12-01T00:00:00+05:30', status: 'NEW' },
      { now: new Date('2026-11-30T18:29:59Z'), timeZone: 'Asia/Kolkata' }
    );
    assert.equal(tzBoundaryBeforeMidnight.daysUntilDeadline, 1);
    assert.equal(tzBoundaryBeforeMidnight.deadlineStatus, 'DUE_SOON');
    console.log('✅ Deadline calculations, Asia/Kolkata boundary checks, READY_FOR_DELIVERY alerts, CLOSED exclusion & filtering passed');

    // ------------------------------------------------------------------
    // G. SECURITY, CONCURRENCY & BACKWARD COMPATIBILITY
    // ------------------------------------------------------------------
    // Cross-artisan rejection (404)
    const crossProdGetRes = await fetch(`${baseUrl}/api/orders/${order.id}/production`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossProdGetRes.status, 404);

    const crossProdPatchRes = await fetch(
      `${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner2Token}` },
        body: JSON.stringify({ completedQuantity: 1 }),
      }
    );
    assert.equal(crossProdPatchRes.status, 404);

    // Unauthenticated rejection (401)
    const unauthProdRes = await fetch(`${baseUrl}/api/orders/${order.id}/production`);
    assert.equal(unauthProdRes.status, 401);

    // Concurrent production updates never silently overwrite productionHistory
    const beforeConcLen = reopenedOrder.productionHistory.length;
    const [conc1, conc2] = await Promise.all([
      fetch(`${baseUrl}/api/orders/${order.id}/items/${itemAId}/production`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ completedQuantity: 1, notes: 'Concurrent prod 1' }),
      }),
      fetch(`${baseUrl}/api/orders/${order.id}/items/${itemBId}/production`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ completedQuantity: 0, productionNotes: 'Concurrent prod 2' }),
      }),
    ]);
    const concStatuses = [conc1.status, conc2.status].sort();
    assert.ok(
      (concStatuses[0] === 200 && concStatuses[1] === 409) ||
        (concStatuses[0] === 200 && concStatuses[1] === 200),
      'Concurrent production requests must either reject conflict (409) or serialize cleanly'
    );
    const afterConcRes = await fetch(`${baseUrl}/api/orders/${order.id}/production/history`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const afterConcHist = (await afterConcRes.json()).data.productionHistory;
    const expectedAdded = concStatuses[1] === 409 ? 1 : 2;
    assert.equal(
      afterConcHist.length,
      beforeConcLen + expectedAdded,
      'No productionHistory entry may be silently overwritten'
    );

    // Deterministically verify Mongoose optimisticConcurrency (VersionError) on stale production writes
    const prodDocA = await Order.findById(order.id);
    const prodDocB = await Order.findById(order.id);
    prodDocA.productionHistory.push({
      itemId: new mongoose.Types.ObjectId(itemAId),
      previousCompletedQuantity: 1,
      updatedCompletedQuantity: 2,
      notes: 'Writer A',
      updatedBy: new mongoose.Types.ObjectId(owner1Id),
      updatedAt: new Date(),
    });
    await prodDocA.save();
    prodDocB.productionHistory.push({
      itemId: new mongoose.Types.ObjectId(itemBId),
      previousCompletedQuantity: 0,
      updatedCompletedQuantity: 1,
      notes: 'Stale Writer B',
      updatedBy: new mongoose.Types.ObjectId(owner1Id),
      updatedAt: new Date(),
    });
    await assert.rejects(() => prodDocB.save(), { name: 'VersionError' });

    // Backward compatibility: legacy order inserted directly without production fields
    const legacyItemId = new mongoose.Types.ObjectId();
    const legacyInsert = await Order.collection.insertOne({
      ownerId: new mongoose.Types.ObjectId(owner1Id),
      customerId: new mongoose.Types.ObjectId(customerId),
      orderNumber: `CF-LEGACY-${timestamp}`,
      productTemplateId: new mongoose.Types.ObjectId(templateId),
      templateSnapshot: {
        templateId: new mongoose.Types.ObjectId(templateId),
        templateName: 'Legacy Template',
        category: 'Pottery',
        fields: [{ label: 'Glaze Color', type: 'select', required: true, options: ['Cobalt'] }],
      },
      customerSnapshot: { name: 'Kavya Menon', phone: '+919844455566', email: '' },
      deliveryAddress: {
        phone: '+919844455566',
        addressLine1: '21 Lake View',
        city: 'Pune',
        state: 'Maharashtra',
        postalCode: '411001',
        country: 'India',
      },
      items: [
        {
          _id: legacyItemId,
          itemNumber: 1,
          customizationValues: { 'Glaze Color': 'Cobalt' },
          quantity: 3,
          unitPrice: 200,
          itemNotes: '',
        },
      ],
      status: 'COMPLETED',
      notes: '',
      expectedDeliveryDate: new Date(istDateOffset(-5)),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const legacyRes = await fetch(`${baseUrl}/api/orders/${legacyInsert.insertedId.toString()}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(legacyRes.status, 200);
    const legacyOrder = (await legacyRes.json()).data.order;
    assert.equal(legacyOrder.items[0].completedQuantity, 0, 'Legacy order safely defaults completedQuantity to 0');
    assert.equal(legacyOrder.items[0].productionStatus, 'NOT_STARTED');
    assert.equal(legacyOrder.productionSummary.totalOrderedQuantity, 3);
    assert.equal(legacyOrder.deadlineSummary.deadlineStatus, 'CLOSED');
    assert.equal(legacyOrder.deadlineSummary.isOverdue, false);
    console.log('✅ Security, concurrency (200 + 409), and legacy order backward compatibility passed');

    console.log('\n================================================');
    console.log('🎉 ALL STEP 6 PRODUCTION & DEADLINE TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ Production tracking test failed:', err);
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

runProductionTests();
