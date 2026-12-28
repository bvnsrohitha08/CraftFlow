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

async function runModificationTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5006);
  const baseUrl = 'http://localhost:5006';
  const createdUserIds = [];

  console.log('\n--- STARTING STEP 5: ORDER MODIFICATION & MANUAL APPROVAL TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';

    // Register two separate OWNER accounts
    const owner1Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Mod Artisan One',
        email: `mod_owner1_${timestamp}@example.com`,
        password,
      }),
    });
    const owner1Data = await owner1Res.json();
    assert.equal(owner1Res.status, 201, 'Owner 1 registration failed');
    const owner1Token = owner1Data.data.token;
    const owner1Id = owner1Data.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(owner1Id));

    const owner2Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Mod Artisan Two',
        email: `mod_owner2_${timestamp}@example.com`,
        password,
      }),
    });
    const owner2Data = await owner2Res.json();
    assert.equal(owner2Res.status, 201, 'Owner 2 registration failed');
    const owner2Token = owner2Data.data.token;
    createdUserIds.push(new mongoose.Types.ObjectId(owner2Id(owner2Data)));

    // 6. Create new customer with an initial delivery address -> first address becomes default
    const custRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        name: 'Divya Nair',
        phone: '+919800011122',
        email: 'divya@example.com',
        addresses: [
          {
            label: 'Home',
            recipientName: 'Divya Nair',
            phone: '+919800011122',
            addressLine1: '14 Palm Avenue',
            city: 'Kochi',
            state: 'Kerala',
            postalCode: '682001',
            country: 'India',
          },
        ],
      }),
    });
    const custData = await custRes.json();
    assert.equal(custRes.status, 201, '6. Customer creation with initial address failed');
    assert.equal(custData.data.customer.addresses.length, 1, '6. Should have 1 address');
    assert.equal(
      custData.data.customer.addresses[0].isDefault,
      true,
      '6. First saved address for a new customer must become default'
    );
    const customerId = custData.data.customer.id;
    const homeAddrId = custData.data.customer.addresses[0].id;
    console.log('✅ 6. First saved address for new customer automatically marked default');

    // 3. Existing customers can be searched by name
    const searchRes = await fetch(
      `${baseUrl}/api/customers?search=${encodeURIComponent('divya')}`,
      { headers: { Authorization: `Bearer ${owner1Token}` } }
    );
    const searchData = await searchRes.json();
    assert.equal(searchRes.status, 200, '3. Customer search failed');
    assert.equal(searchData.data.customers.length, 1, '3. Should find 1 customer');
    assert.equal(searchData.data.customers[0].id, customerId, '3. Matched customer ID mismatch');
    console.log('✅ 3. Existing customer searched by name passed');

    // Create a product template
    const tplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Custom Bridal Bangles',
        category: 'Bangles',
        fields: [
          { label: 'Bangle Size', type: 'number', required: true, unit: 'inches', position: 1 },
          {
            label: 'Finish',
            type: 'select',
            required: true,
            options: ['Matte Gold', 'Glossy Silver', 'Antique Bronze'],
            position: 2,
          },
          { label: 'Engraving', type: 'text', required: false, position: 3 },
        ],
      }),
    });
    const tplData = await tplRes.json();
    assert.equal(tplRes.status, 201, 'Template creation failed');
    const templateId = tplData.data.template.id;

    // 1, 2 & 4. Create first order selecting saved address
    const order1Res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: homeAddrId,
        expectedDeliveryDate: '2026-12-20',
        notes: 'Initial order notes',
        items: [
          {
            customizationValues: { 'Bangle Size': 2.4, Finish: 'Matte Gold', Engraving: 'DN' },
            quantity: 2,
            unitPrice: 600,
          },
        ],
      }),
    });
    const order1Data = await order1Res.json();
    assert.equal(order1Res.status, 201, '1a. First order creation failed');
    const order1 = order1Data.data.order;
    assert.equal(order1.revisionNumber, 1, '1a. Initial revisionNumber should be 1');
    assert.equal(order1.approvalStatus, 'PENDING', '1a. Initial approvalStatus should be PENDING');
    assert.equal(order1.deliveryAddress.addressLine1, '14 Palm Avenue', '4. Saved address snapshot mismatch');

    // 1, 2 & 5. Create second order for SAME customer with a NEW address saved to customer (preserving original default!)
    const order2Res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        saveAddressToCustomer: true,
        deliveryAddress: {
          label: 'Studio Pickup',
          recipientName: 'Divya Office',
          phone: '+919877788899',
          addressLine1: '88 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          country: 'India',
        },
        items: [
          {
            customizationValues: { 'Bangle Size': 2.6, Finish: 'Glossy Silver' },
            quantity: 1,
            unitPrice: 550,
          },
        ],
      }),
    });
    const order2Data = await order2Res.json();
    assert.equal(order2Res.status, 201, '1b. Second order creation for same customer failed');
    const order2 = order2Data.data.order;
    assert.notEqual(order1.id, order2.id, '1. Separate Order documents must be created');
    assert.notEqual(order1.orderNumber, order2.orderNumber, '2. Every order must have a unique orderNumber');

    // Verify new address was saved to customer and original Home address remains default
    const custAfterAddrRes = await fetch(`${baseUrl}/api/customers/${customerId}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const custAfterAddrData = await custAfterAddrRes.json();
    assert.equal(custAfterAddrData.data.customer.addresses.length, 2, '5. New address should be saved to customer');
    const defaultAddr = custAfterAddrData.data.customer.addresses.find((a) => a.isDefault);
    assert.equal(defaultAddr.id, homeAddrId, '5. Existing default address must remain preserved');
    console.log('✅ 1, 2, 4 & 5. Separate orders, unique orderNumbers, saved address selection & new address saving passed');

    // 7. Updating customer phone/name/address does not affect previous orders
    await fetch(`${baseUrl}/api/customers/${customerId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ name: 'Divya Updated', phone: '+919911122233' }),
    });
    const order1CheckAfterCustRes = await fetch(`${baseUrl}/api/orders/${order1.id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const order1CheckAfterCust = (await order1CheckAfterCustRes.json()).data.order;
    assert.equal(order1CheckAfterCust.customerSnapshot.name, 'Divya Nair', '7. Customer name snapshot must not change');
    assert.equal(order1CheckAfterCust.customerSnapshot.phone, '+919800011122', '7. Customer phone snapshot must not change');
    console.log('✅ 7. Updating customer details does not affect previous orders passed');

    // 10. Invalid customization updates are rejected
    const badModRes = await fetch(`${baseUrl}/api/orders/${order1.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        items: [
          {
            customizationValues: { 'Bangle Size': 2.4, Finish: 'Invalid Finish' },
            quantity: 2,
          },
        ],
      }),
    });
    assert.equal(badModRes.status, 400, '10. Invalid customization update must return 400');
    console.log('✅ 10. Invalid customization updates rejected (400) passed');

    // 9 & 8. Unchanged update creates NO history; meaningful modification increments revisionNumber & leaves order2 unaffected
    const noopRes = await fetch(`${baseUrl}/api/orders/${order1.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ notes: 'Initial order notes' }),
    });
    const noopData = await noopRes.json();
    assert.equal(noopRes.status, 200, '9a. No-op PATCH should return 200');
    assert.equal(noopData.data.order.revisionNumber, 1, '9a. Unchanged update must not increment revisionNumber');
    assert.equal(noopData.data.order.modificationHistory.length, 0, '9a. Unchanged update must not create history');

    const mod1Res = await fetch(`${baseUrl}/api/orders/${order1.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        reason: 'Customer requested size 2.6 and 3 units',
        items: [
          {
            id: order1.items[0].id,
            customizationValues: { 'Bangle Size': 2.6, Finish: 'Matte Gold', Engraving: 'DN' },
            quantity: 3,
            unitPrice: 620,
          },
        ],
      }),
    });
    const mod1Data = await mod1Res.json();
    assert.equal(mod1Res.status, 200, '9b. Order modification failed');
    assert.equal(mod1Data.data.order.revisionNumber, 2, '9b. revisionNumber should increment to 2');

    const historyRes = await fetch(`${baseUrl}/api/orders/${order1.id}/history`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const historyData = await historyRes.json();
    assert.equal(historyRes.status, 200, '9c. GET /api/orders/:id/history failed');
    assert.equal(historyData.data.modificationHistory.length, 1, '9c. Should have 1 modification record');
    assert.equal(historyData.data.modificationHistory[0].revisionNumber, 2, '9c. Record revision mismatch');
    assert.deepEqual(historyData.data.modificationHistory[0].changedFields, ['items'], '9c. changedFields mismatch');
    assert.equal(historyData.data.modificationHistory[0].modifiedBy, owner1Id, '9c. modifiedBy mismatch');

    const order2UnchangedRes = await fetch(`${baseUrl}/api/orders/${order2.id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const order2Unchanged = (await order2UnchangedRes.json()).data.order;
    assert.equal(order2Unchanged.revisionNumber, 1, '8. Modifying order1 must not affect order2');
    assert.equal(order2Unchanged.modificationHistory.length, 0, '8. order2 must remain unmodified');
    console.log('✅ 8 & 9. Modification history inside order, no-op ignored, and other orders unaffected passed');

    // 11 & 14. Manual rejection, outdated revision rejection, and manual approval
    const rejectRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'REJECTED',
        approvalChannel: 'INSTAGRAM',
        customerRevisionNumber: 2,
        approvalNotes: 'Customer asked for Antique Bronze instead',
      }),
    });
    const rejectData = await rejectRes.json();
    assert.equal(rejectRes.status, 200, '11a. Manual rejection failed');
    assert.equal(rejectData.data.order.approvalStatus, 'REJECTED', '11a. approvalStatus should be REJECTED');

    // Outdated revision approval rejected (revision 1 when current customer-facing revision is 2)
    const outdatedApprovalRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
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
    assert.equal(outdatedApprovalRes.status, 409, '14. Outdated revision approval must be rejected (409)');

    // Approve current revision 2
    const approveRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: 2,
        approvalNotes: 'Approved on WhatsApp',
      }),
    });
    const approveData = await approveRes.json();
    assert.equal(approveRes.status, 200, '11b. Manual approval failed');
    assert.equal(approveData.data.order.approvalStatus, 'APPROVED', '11b. approvalStatus should be APPROVED');
    assert.equal(approveData.data.order.approvedRevisionNumber, 2, '11b. approvedRevisionNumber should be 2');

    const getApprovalRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const getApprovalData = await getApprovalRes.json();
    assert.equal(getApprovalRes.status, 200, '11c. GET /api/orders/:id/approval failed');
    assert.equal(getApprovalData.data.approvalHistory.length, 2, '11c. Should preserve REJECTED + APPROVED events');
    console.log('✅ 11 & 14. Manual approval/rejection, approval history & outdated revision rejection passed');

    // 13. Internal notes alone do NOT reset approval and do NOT make valid approval appear outdated
    const notesOnlyRes = await fetch(`${baseUrl}/api/orders/${order1.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        notes: 'Internal workbench note: use box #4',
        reason: 'Internal workshop note',
      }),
    });
    const notesOnlyData = await notesOnlyRes.json();
    assert.equal(notesOnlyRes.status, 200, '13a. Internal notes update failed');
    assert.equal(notesOnlyData.data.order.approvalStatus, 'APPROVED', '13a. Internal notes must not reset approval');
    assert.equal(notesOnlyData.data.order.revisionNumber, 3, '13a. revisionNumber incremented for history');

    // Confirm order after internal notes update — must succeed because customer-facing approval is still valid!
    const confirmAfterNotesRes = await fetch(`${baseUrl}/api/orders/${order1.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    assert.equal(
      confirmAfterNotesRes.status,
      200,
      '13b. Internal-note update must not make valid approval appear outdated during CONFIRMED transition'
    );
    console.log('✅ 13. Internal notes do not invalidate or outdate valid approval passed');

    // 12 & 15. Customer-facing change while CONFIRMED resets approval to PENDING and returns status to NEW
    const resetConfirmRes = await fetch(`${baseUrl}/api/orders/${order1.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(resetConfirmRes.status, 200, '15a. CONFIRMED -> IN_PROGRESS should succeed when approved');

    // Wait — let's test BOTH:
    // A) Customer-facing change while CONFIRMED -> returns to NEW (use order2 for CONFIRMED->NEW test!)
    // B) Customer-facing change while IN_PROGRESS -> stays IN_PROGRESS, blocks COMPLETED until re-approved (use order1!)
    const order2ApproveRes = await fetch(`${baseUrl}/api/orders/${order2.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'PHONE',
        customerRevisionNumber: 1,
      }),
    });
    assert.equal(order2ApproveRes.status, 200, '12a. Approve order2 failed');

    const order2ConfirmRes = await fetch(`${baseUrl}/api/orders/${order2.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    assert.equal(order2ConfirmRes.status, 200, '12b. Confirm order2 failed');

    const order2FacingEditRes = await fetch(`${baseUrl}/api/orders/${order2.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ expectedDeliveryDate: '2026-12-28' }),
    });
    const order2FacingEdit = (await order2FacingEditRes.json()).data.order;
    assert.equal(order2FacingEdit.approvalStatus, 'PENDING', '12c. Customer-facing change must reset approvalStatus to PENDING');
    assert.equal(order2FacingEdit.status, 'NEW', '12c. Customer-facing change while CONFIRMED must return status to NEW');
    assert.equal(order2FacingEdit.approvalHistory.length, 1, '12c. Historical approval events must be preserved');

    // Cannot re-confirm order2 without renewed approval
    const reconfirmBlockedRes = await fetch(`${baseUrl}/api/orders/${order2.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    assert.equal(reconfirmBlockedRes.status, 409, '15b. Cannot confirm unapproved order (409)');

    // Now test customer-facing change on order1 while IN_PROGRESS
    const order1ItemId = order1.items[0].id;
    const order1InProgEditRes = await fetch(`${baseUrl}/api/orders/${order1.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        items: [
          {
            id: order1ItemId,
            customizationValues: { 'Bangle Size': 2.6, Finish: 'Antique Bronze', Engraving: 'DN' },
            quantity: 3,
            unitPrice: 650,
          },
        ],
      }),
    });
    const order1InProgEdit = (await order1InProgEditRes.json()).data.order;
    assert.equal(order1InProgEdit.status, 'IN_PROGRESS', '12d. IN_PROGRESS order retains IN_PROGRESS on modification');
    assert.equal(order1InProgEdit.approvalStatus, 'PENDING', '12d. Approval resets to PENDING');

    // Produce items and verify READY_FOR_DELIVERY requires renewed approval first
    const prodBlockedRes = await fetch(
      `${baseUrl}/api/orders/${order1.id}/items/${order1ItemId}/production`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({ completedQuantity: 3 }),
      }
    );
    assert.equal(prodBlockedRes.status, 409, '15c. Production update blocked without renewed approval');

    // Cannot skip from NEW directly to COMPLETED on order2
    const invalidTransitionRes = await fetch(`${baseUrl}/api/orders/${order2.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    assert.equal(invalidTransitionRes.status, 400, '15d. Invalid status transition NEW -> COMPLETED must return 400');

    // Re-approve order1 at current customerRevisionNumber, produce all 3 units, and mark READY_FOR_DELIVERY
    const reapproveOrder1Res = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'IN_PERSON',
        customerRevisionNumber: order1InProgEdit.customerRevisionNumber,
      }),
    });
    assert.equal(reapproveOrder1Res.status, 200, '15e. Re-approval of order1 failed');

    const prodOrder1Res = await fetch(
      `${baseUrl}/api/orders/${order1.id}/items/${order1ItemId}/production`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({ completedQuantity: 3 }),
      }
    );
    assert.equal(prodOrder1Res.status, 200, '15f. Item production completion failed');

    const readyOrder1Res = await fetch(`${baseUrl}/api/orders/${order1.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
    });
    assert.equal(readyOrder1Res.status, 200, '15g. IN_PROGRESS -> READY_FOR_DELIVERY succeeded after renewed approval and 100% production');
    console.log('✅ 12 & 15. Approval invalidation and lifecycle status transitions enforced passed');

    // Simulate historical COMPLETED record on order1 to verify terminal protection
    await Order.updateOne({ _id: order1.id }, { $set: { status: 'COMPLETED' } });

    // 16. Completed and cancelled orders are protected
    const modCompletedRes = await fetch(`${baseUrl}/api/orders/${order1.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ notes: 'Post-completion edit' }),
    });
    assert.equal(modCompletedRes.status, 409, '16a. Modifying COMPLETED order must be rejected');

    const approveCompletedRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'OTHER',
        customerRevisionNumber: order1InProgEdit.customerRevisionNumber,
      }),
    });
    assert.equal(approveCompletedRes.status, 409, '16b. Approving COMPLETED order must be rejected');

    const statusCompletedRes = await fetch(`${baseUrl}/api/orders/${order1.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    assert.equal(statusCompletedRes.status, 400, '16c. COMPLETED is terminal');

    const deleteCompletedRes = await fetch(`${baseUrl}/api/orders/${order1.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(deleteCompletedRes.status, 409, '16d. Deleting COMPLETED order must be rejected');

    // Also cannot permanently delete order2 even though status is NEW because it has modification + approval history
    const deleteModifiedNewRes = await fetch(`${baseUrl}/api/orders/${order2.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(deleteModifiedNewRes.status, 409, '16e. Deleting NEW order with history must be rejected (use cancel)');

    // Cancel order2 and verify CANCELLED is also protected
    const cancelOrder2Res = await fetch(`${baseUrl}/api/orders/${order2.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    assert.equal(cancelOrder2Res.status, 200, '16f. Cancelling order2 failed');

    const modCancelledRes = await fetch(`${baseUrl}/api/orders/${order2.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ notes: 'Post-cancel edit' }),
    });
    assert.equal(modCancelledRes.status, 409, '16g. Modifying CANCELLED order must be rejected');
    console.log('✅ 16. Completed, cancelled, and historical orders protected passed');

    // 17. Cross-artisan access is rejected (404)
    const crossHistRes = await fetch(`${baseUrl}/api/orders/${order1.id}/history`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossHistRes.status, 404, '17a. Cross-artisan GET history must return 404');

    const crossGetApprovalRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossGetApprovalRes.status, 404, '17b. Cross-artisan GET approval must return 404');

    const crossPatchApprovalRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner2Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: 1,
      }),
    });
    assert.equal(crossPatchApprovalRes.status, 404, '17c. Cross-artisan PATCH approval must return 404');
    console.log('✅ 17. Cross-artisan access rejected (404) passed');

    // 18. Unauthenticated requests are rejected (401)
    const noAuthHistoryRes = await fetch(`${baseUrl}/api/orders/${order1.id}/history`);
    assert.equal(noAuthHistoryRes.status, 401, '18a. Unauthenticated GET history must return 401');
    const noAuthApprovalRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: 1,
      }),
    });
    assert.equal(noAuthApprovalRes.status, 401, '18b. Unauthenticated PATCH approval must return 401');
    console.log('✅ 18. Unauthenticated requests rejected (401) passed');

    // 19. Customer deletion is blocked when associated orders exist
    const delCustWithOrdersRes = await fetch(`${baseUrl}/api/customers/${customerId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(delCustWithOrdersRes.status, 409, '19. Deleting customer with orders must return 409');
    console.log('✅ 19. Customer deletion blocked when associated orders exist (409) passed');

    // 20. Concurrent updates cannot silently overwrite modification or approval history
    const concOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: homeAddrId,
        notes: 'Concurrency baseline',
        items: [
          {
            customizationValues: { 'Bangle Size': 2.2, Finish: 'Matte Gold' },
            quantity: 1,
          },
        ],
      }),
    });
    const concOrderId = (await concOrderRes.json()).data.order.id;

    // Fire two simultaneous PATCH updates targeting revision 1
    const [concPatch1, concPatch2] = await Promise.all([
      fetch(`${baseUrl}/api/orders/${concOrderId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({ expectedRevisionNumber: 1, notes: 'Concurrent edit A' }),
      }),
      fetch(`${baseUrl}/api/orders/${concOrderId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({ expectedRevisionNumber: 1, notes: 'Concurrent edit B' }),
      }),
    ]);

    const patchStatuses = [concPatch1.status, concPatch2.status].sort();
    assert.deepEqual(
      patchStatuses,
      [200, 409],
      '20a. One concurrent modification should succeed (200) and the conflicting one must fail (409)'
    );

    const concAfterRes = await fetch(`${baseUrl}/api/orders/${concOrderId}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const concAfter = (await concAfterRes.json()).data.order;
    assert.equal(concAfter.modificationHistory.length, 1, '20b. Exactly 1 winning modification should be recorded without silent overwrite');

    // Also verify Mongoose optimisticConcurrency (VersionError) blocks stale concurrent saves
    const docA = await Order.findById(concOrderId);
    const docB = await Order.findById(concOrderId);
    docA.notes = 'Saved by writer A';
    await docA.save();
    docB.notes = 'Stale writer B';
    await assert.rejects(() => docB.save(), { name: 'VersionError' });
    console.log('✅ 20. Concurrent updates protected via optimistic concurrency (200 + 409) passed');

    console.log('\n================================================');
    console.log('🎉 ALL 20 STEP 5 ORDER MODIFICATION & APPROVAL TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ Order modification & approval test failed:', err);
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

function owner2Id(owner2Data) {
  return owner2Data.data.user.id;
}

runModificationTests();
