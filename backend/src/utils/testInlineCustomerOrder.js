import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import { createApp } from '../app.js';
import User from '../models/User.js';
import Customer from '../models/Customer.js';
import ProductTemplate from '../models/ProductTemplate.js';
import Order from '../models/Order.js';
import { UPLOADS_ROOT } from '../storage/localStorageAdapter.js';

dotenv.config();

const PNG_1X1_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

let server;

async function runInlineCustomerOrderTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  const app = createApp();
  server = app.listen(5016);
  const baseUrl = 'http://localhost:5016';
  const createdUserIds = [];

  console.log('\n--- STARTING INLINE CUSTOMER + ORDER & PROGRESS REFINEMENT TESTS ---\n');

  try {
    const ts = Date.now();
    const reg = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Inline Craft Artisan',
        email: `inline_cust_${ts}@example.com`,
        password: 'Password@123',
      }),
    });
    const regJson = await reg.json();
    assert.equal(reg.status, 201);
    const token = regJson.data.token;
    const ownerId = regJson.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(ownerId));

    const tmplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        templateName: 'Handthrown Mug Set',
        category: 'Pottery',
        fields: [{ label: 'Glaze', type: 'text', required: true }],
      }),
    });
    const tmplJson = await tmplRes.json();
    assert.equal(tmplRes.status, 201);
    const templateId = tmplJson.data.template.id;

    // 1. Failed combined order must leave ZERO orphan customers or images
    const failForm = new FormData();
    failForm.append(
      'payload',
      JSON.stringify({
        newCustomer: { name: 'Orphan Check Customer', phone: '+91 9811111111' },
        productTemplateId: templateId,
        fulfilment: { method: 'COURIER' },
        deliveryAddress: {
          addressLine1: '42 Studio Lane',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          country: 'India',
        },
        items: [{ quantity: 2, unitPrice: 500, customizationValues: {} }], // missing required Glaze
      })
    );
    failForm.append('orderImages', new Blob([PNG_1X1_BUFFER], { type: 'image/png' }), 'fail.png');

    const failRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: failForm,
    });
    assert.equal(failRes.status, 400);
    const orphanCount = await Customer.countDocuments({ ownerId });
    assert.equal(orphanCount, 0, 'Failed order creation must create zero orphan customers');
    console.log('1. Zero orphan customer after failed order validation passed');

    // 2. Successful combined inline customer + saved address + reference image + idempotent retry
    const idemKey = `req-${ts}-1`;
    const okForm = new FormData();
    okForm.append(
      'payload',
      JSON.stringify({
        newCustomer: {
          name: 'Sana Kapoor',
          phone: '+91 9822222222',
          email: 'sana@example.com',
          instagramUsername: 'sana.crafts',
        },
        productTemplateId: templateId,
        fulfilment: { method: 'COURIER' },
        deliveryAddress: {
          label: 'Home',
          addressLine1: '19 Indiranagar 100ft Rd',
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560038',
          country: 'India',
        },
        saveAddressToCustomer: true,
        items: [
          { quantity: 2, unitPrice: 600, customizationValues: { Glaze: 'Celadon' } },
          { quantity: 3, unitPrice: 650, customizationValues: { Glaze: 'Cobalt' } },
        ],
      })
    );
    okForm.append('orderImages', new Blob([PNG_1X1_BUFFER], { type: 'image/png' }), 'mood.png');

    const createRes1 = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Idempotency-Key': idemKey },
      body: okForm,
    });
    const createBody1 = await createRes1.json();
    assert.equal(createRes1.status, 201);
    const order1 = createBody1.data.order;
    assert.equal(order1.customerSnapshot.name, 'Sana Kapoor');
    assert.equal(order1.referenceImages.length, 1);

    // Retry exact Idempotency-Key -> same order ID, strictly 1 customer & 1 order
    const retryRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idemKey,
      },
      body: JSON.stringify({
        newCustomer: { name: 'Sana Kapoor', phone: '+91 9822222222' },
        productTemplateId: templateId,
        fulfilment: { method: 'CUSTOMER_PICKUP' },
        items: [{ quantity: 1, customizationValues: { Glaze: 'Celadon' } }],
      }),
    });
    const retryBody = await retryRes.json();
    assert.equal(retryRes.status, 201);
    assert.equal(retryBody.data.order.id, order1.id);
    assert.equal(await Customer.countDocuments({ ownerId }), 1);
    assert.equal(await Order.countDocuments({ ownerId }), 1);

    // Confirm saved address persisted onto new customer profile
    const savedCust = await Customer.findOne({ _id: order1.customerId, ownerId });
    assert.equal(savedCust.addresses.length, 1);
    assert.equal(savedCust.addresses[0].isDefault, true);
    console.log('2. Combined inline customer + address + image + idempotency retry passed');

    // 3. Second distinct customer with identical name + Customer Pickup without address
    const dupNamePickupRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        newCustomer: { name: 'Sana Kapoor', phone: '+91 9833333333' },
        productTemplateId: templateId,
        fulfilment: { method: 'CUSTOMER_PICKUP' },
        items: [{ quantity: 1, unitPrice: 700, customizationValues: { Glaze: 'Ash' } }],
      }),
    });
    assert.equal(dupNamePickupRes.status, 201);
    assert.equal(await Customer.countDocuments({ ownerId }), 2);
    console.log('3. Identical-name new customer + Customer Pickup without address passed');

    // 4. Approval -> Confirm -> Start Production -> Partial & Full Item Progress -> Ready -> Dispatch -> Delivered -> Completed
    const approveRes = await fetch(`${baseUrl}/api/orders/${order1.id}/approval`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: 1,
        approvalNotes: 'Approved palette',
      }),
    });
    assert.equal(approveRes.status, 200);

    const confirmRes = await fetch(`${baseUrl}/api/orders/${order1.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    assert.equal(confirmRes.status, 200);

    const startRes = await fetch(`${baseUrl}/api/orders/${order1.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(startRes.status, 200);

    // Invalid > ordered quantity rejected (400)
    const badQtyRes = await fetch(
      `${baseUrl}/api/orders/${order1.id}/items/${order1.items[0].id}/production`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ completedQuantity: 99 }),
      }
    );
    assert.equal(badQtyRes.status, 400);

    // Partial update on Item 1 (1/2)
    const partRes = await fetch(
      `${baseUrl}/api/orders/${order1.id}/items/${order1.items[0].id}/production`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ completedQuantity: 1, productionNotes: 'Bisque fired' }),
      }
    );
    const partBody = await partRes.json();
    assert.equal(partRes.status, 200);
    assert.equal(partBody.data.order.productionSummary.productionProgressPercentage, 20);

    // Premature Ready for Delivery rejected (409)
    const prematureReady = await fetch(`${baseUrl}/api/orders/${order1.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
    });
    assert.equal(prematureReady.status, 409);

    // Complete Item 1 (2/2) & Item 2 (3/3)
    await fetch(
      `${baseUrl}/api/orders/${order1.id}/items/${order1.items[0].id}/production`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ completedQuantity: 2 }),
      }
    );
    const doneItem2 = await fetch(
      `${baseUrl}/api/orders/${order1.id}/items/${order1.items[1].id}/production`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ completedQuantity: 3 }),
      }
    );
    const doneItem2Body = await doneItem2.json();
    assert.equal(doneItem2Body.data.order.productionSummary.productionProgressPercentage, 100);

    const readyRes = await fetch(`${baseUrl}/api/orders/${order1.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
    });
    assert.equal(readyRes.status, 200);

    console.log('4. Approval, production tracking, quantity bounds & Ready transition passed');
    console.log('\nALL INLINE CUSTOMER + PROGRESS REFINEMENT TESTS PASSED!\n');
  } finally {
    if (createdUserIds.length > 0) {
      for (const uid of createdUserIds) {
        await fs.rm(path.join(UPLOADS_ROOT, 'reference-images', String(uid)), {
          recursive: true,
          force: true,
        });
      }
      await Order.deleteMany({ ownerId: { $in: createdUserIds } });
      await ProductTemplate.deleteMany({ ownerId: { $in: createdUserIds } });
      await Customer.deleteMany({ ownerId: { $in: createdUserIds } });
      await User.deleteMany({ _id: { $in: createdUserIds } });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await mongoose.disconnect();
  }
}

runInlineCustomerOrderTests().catch((err) => {
  console.error('Inline customer + progress tests failed:', err);
  process.exit(1);
});
