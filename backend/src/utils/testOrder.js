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

async function runOrderTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5005);
  const baseUrl = 'http://localhost:5005';
  const createdUserIds = [];

  console.log('\n--- STARTING CUSTOM ORDER MANAGEMENT TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';

    // Register two separate OWNER accounts
    const owner1Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Order Artisan One',
        email: `order_owner1_${timestamp}@example.com`,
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
        name: 'Order Artisan Two',
        email: `order_owner2_${timestamp}@example.com`,
        password,
      }),
    });
    const owner2Data = await owner2Res.json();
    assert.equal(owner2Res.status, 201, 'Owner 2 registration failed');
    const owner2Token = owner2Data.data.token;
    const owner2Id = owner2Data.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(owner2Id));

    // Seed customers for Owner 1 and Owner 2 via API
    const cust1Res = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        name: 'Meera Krishnan',
        phone: '+919811122233',
        email: 'meera@example.com',
        addresses: [
          {
            label: 'Home',
            recipientName: 'Meera K',
            phone: '+919811122244',
            addressLine1: '10 Lotus Street',
            city: 'Chennai',
            state: 'Tamil Nadu',
            postalCode: '600001',
            country: 'India',
            isDefault: true,
          },
        ],
      }),
    });
    const cust1Data = await cust1Res.json();
    assert.equal(cust1Res.status, 201, 'Customer 1 creation failed');
    const cust1Id = cust1Data.data.customer.id;
    const cust1AddrId = cust1Data.data.customer.addresses[0].id;

    const cust1SecondRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        name: 'Aarav Patel',
        phone: '+919822233344',
      }),
    });
    const cust1SecondData = await cust1SecondRes.json();
    assert.equal(cust1SecondRes.status, 201, 'Second customer creation failed');
    const cust1SecondId = cust1SecondData.data.customer.id;

    const owner2CustRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner2Token}`,
      },
      body: JSON.stringify({
        name: 'Meera Other Owner',
        phone: '+919833344455',
      }),
    });
    const owner2CustData = await owner2CustRes.json();
    assert.equal(owner2CustRes.status, 201, 'Owner 2 customer creation failed');
    const owner2CustId = owner2CustData.data.customer.id;

    // 24. Search customers by name while preserving owner isolation
    const searchRes = await fetch(
      `${baseUrl}/api/customers?search=${encodeURIComponent('meera')}`,
      { headers: { Authorization: `Bearer ${owner1Token}` } }
    );
    const searchData = await searchRes.json();
    assert.equal(searchRes.status, 200, '24a. Customer search should return 200');
    assert.equal(searchData.data.customers.length, 1, '24a. Owner 1 should only see 1 matching Meera');
    assert.equal(searchData.data.customers[0].id, cust1Id, '24a. Matched customer ID mismatch');

    const allCustRes = await fetch(`${baseUrl}/api/customers`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const allCustData = await allCustRes.json();
    assert.equal(allCustData.data.customers.length, 2, '24b. Unfiltered customer list preserved');
    console.log('✅ 24. Customer search by name with owner isolation passed');

    // Create templates for Owner 1 (active primary, active secondary, inactive) and Owner 2
    const bangleTplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Silk Thread Bangle Set',
        category: 'Bangles',
        description: 'Custom hand-wrapped bangles',
        fields: [
          { label: 'Bangle Size', type: 'number', required: true, unit: 'inches', position: 1 },
          {
            label: 'Thread Color',
            type: 'select',
            required: true,
            options: ['Crimson', 'Gold', 'Peacock Blue'],
            position: 2,
          },
          { label: 'Engraving Text', type: 'text', required: false, position: 3 },
          { label: 'Special Pattern Notes', type: 'textarea', required: false, position: 4 },
          { label: 'Gift Box', type: 'checkbox', required: false, position: 5 },
          { label: 'Occasion Date', type: 'date', required: false, position: 6 },
        ],
      }),
    });
    const bangleTplData = await bangleTplRes.json();
    assert.equal(bangleTplRes.status, 201, 'Bangle template creation failed');
    const bangleTplId = bangleTplData.data.template.id;

    const bouquetTplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Ribbon Flower Bouquet',
        category: 'Bouquets',
        fields: [
          {
            label: 'Flower Type',
            type: 'select',
            required: true,
            options: ['Roses', 'Lilies'],
            position: 1,
          },
          { label: 'Stem Count', type: 'number', required: true, position: 2 },
        ],
      }),
    });
    const bouquetTplData = await bouquetTplRes.json();
    assert.equal(bouquetTplRes.status, 201, 'Bouquet template creation failed');
    const bouquetTplId = bouquetTplData.data.template.id;

    const inactiveTplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Archived Clay Vase',
        category: 'Pottery',
        isActive: false,
        fields: [{ label: 'Height', type: 'number', required: true }],
      }),
    });
    const inactiveTplData = await inactiveTplRes.json();
    assert.equal(inactiveTplRes.status, 201, 'Inactive template creation failed');
    const inactiveTplId = inactiveTplData.data.template.id;

    const owner2TplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner2Token}`,
      },
      body: JSON.stringify({
        templateName: 'Owner 2 Exclusive Craft',
        category: 'Crafts',
        fields: [{ label: 'Size', type: 'text', required: true }],
      }),
    });
    const owner2TplData = await owner2TplRes.json();
    assert.equal(owner2TplRes.status, 201, 'Owner 2 template creation failed');
    const owner2TplId = owner2TplData.data.template.id;

    // 1 & 2 & 10 & 11. Create order for existing customer with multiple customized items, saved address snapshot, and template snapshot
    const order1Res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: bangleTplId,
        deliveryAddressId: cust1AddrId,
        expectedDeliveryDate: '2026-12-20',
        notes: 'Wedding order - pack separately',
        items: [
          {
            customizationValues: {
              'Bangle Size': 2.4,
              'Thread Color': 'Crimson',
              'Engraving Text': 'MK',
              'Gift Box': true,
              'Occasion Date': '2026-12-25',
            },
            quantity: 2,
            unitPrice: 450,
            itemNotes: 'Matte finish stones',
          },
          {
            customizationValues: {
              'Bangle Size': 2.6,
              'Thread Color': 'Gold',
              'Special Pattern Notes': 'Heavy zari border',
              'Gift Box': false,
            },
            quantity: 4,
            unitPrice: 500,
          },
        ],
      }),
    });
    const order1Data = await order1Res.json();
    assert.equal(order1Res.status, 201, '1 & 2. Order creation should return 201');
    assert.equal(order1Data.success, true, '1. Order creation success should be true');
    const order1 = order1Data.data.order;
    assert.ok(order1.orderNumber, '1. orderNumber should be generated');
    assert.equal(order1.status, 'NEW', '1. Initial order status should be NEW');
    assert.equal(order1.items.length, 2, '2. Should have 2 customized items');
    assert.equal(order1.items[0].itemNumber, 1, '2. First itemNumber should be 1');
    assert.equal(order1.items[1].itemNumber, 2, '2. Second itemNumber should be 2');
    assert.equal(order1.customerSnapshot.name, 'Meera Krishnan', '10. Customer name snapshot mismatch');
    assert.equal(order1.customerSnapshot.phone, '+919811122233', '10. Customer phone snapshot mismatch');
    assert.equal(order1.deliveryAddress.addressLine1, '10 Lotus Street', '10. Delivery address snapshot mismatch');
    assert.equal(order1.deliveryAddress.phone, '+919811122244', '10. Delivery phone snapshot mismatch');
    assert.equal(order1.templateSnapshot.templateName, 'Silk Thread Bangle Set', '11. Template name snapshot mismatch');
    assert.equal(order1.templateSnapshot.category, 'Bangles', '11. Template category snapshot mismatch');
    assert.equal(order1.templateSnapshot.fields.length, 6, '11. Template fields snapshot mismatch');
    const order1Id = order1.id;
    console.log('✅ 1, 2, 10 & 11. Order creation with multi-item customization & snapshots passed');

    // 3. Rejecting items from unrelated templates
    const unrelatedItemIdRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: bangleTplId,
        deliveryAddressId: cust1AddrId,
        items: [
          {
            productTemplateId: bouquetTplId,
            customizationValues: { 'Bangle Size': 2.4, 'Thread Color': 'Crimson' },
            quantity: 1,
          },
        ],
      }),
    });
    assert.equal(unrelatedItemIdRes.status, 400, '3a. Item referencing another template ID must return 400');

    const unrelatedFieldsRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: bangleTplId,
        deliveryAddressId: cust1AddrId,
        items: [
          {
            customizationValues: {
              'Bangle Size': 2.4,
              'Thread Color': 'Crimson',
              'Flower Type': 'Roses',
            },
            quantity: 1,
          },
        ],
      }),
    });
    assert.equal(unrelatedFieldsRes.status, 400, '3b. Item with fields from unrelated template must return 400');
    console.log('✅ 3. Unrelated template items rejected (400) passed');

    // 4. Rejecting a customer belonging to another artisan
    const foreignCustOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: owner2CustId,
        productTemplateId: bangleTplId,
        deliveryAddress: {
          addressLine1: '1 Main Rd',
          city: 'Delhi',
          state: 'Delhi',
          postalCode: '110001',
          country: 'India',
        },
        items: [
          {
            customizationValues: { 'Bangle Size': 2.4, 'Thread Color': 'Gold' },
            quantity: 1,
          },
        ],
      }),
    });
    assert.equal(foreignCustOrderRes.status, 404, '4. Foreign customer must return 404');
    console.log('✅ 4. Foreign customer rejected (404) passed');

    // 5. Rejecting a template belonging to another artisan
    const foreignTplOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: owner2TplId,
        deliveryAddressId: cust1AddrId,
        items: [
          {
            customizationValues: { Size: 'Medium' },
            quantity: 1,
          },
        ],
      }),
    });
    assert.equal(foreignTplOrderRes.status, 404, '5. Foreign template must return 404');
    console.log('✅ 5. Foreign template rejected (404) passed');

    // 6. Rejecting inactive templates
    const inactiveTplOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: inactiveTplId,
        deliveryAddressId: cust1AddrId,
        items: [{ customizationValues: { Height: 12 }, quantity: 1 }],
      }),
    });
    assert.equal(inactiveTplOrderRes.status, 400, '6. Inactive template must return 400');
    console.log('✅ 6. Inactive template rejected (400) passed');

    // 7. Validating required customization fields
    const missingReqFieldRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: bangleTplId,
        deliveryAddressId: cust1AddrId,
        items: [{ customizationValues: { 'Thread Color': 'Crimson' }, quantity: 1 }],
      }),
    });
    assert.equal(missingReqFieldRes.status, 400, '7. Missing required customization field must return 400');
    console.log('✅ 7. Required customization fields validated (400) passed');

    // 8. Validating dropdown options
    const badDropdownRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: bangleTplId,
        deliveryAddressId: cust1AddrId,
        items: [
          {
            customizationValues: { 'Bangle Size': 2.4, 'Thread Color': 'Neon Pink' },
            quantity: 1,
          },
        ],
      }),
    });
    assert.equal(badDropdownRes.status, 400, '8. Invalid dropdown option must return 400');
    console.log('✅ 8. Dropdown option validation (400) passed');

    // 9. Validating quantities and prices
    const badQtyRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: bangleTplId,
        deliveryAddressId: cust1AddrId,
        items: [
          {
            customizationValues: { 'Bangle Size': 2.4, 'Thread Color': 'Crimson' },
            quantity: 0,
          },
        ],
      }),
    });
    assert.equal(badQtyRes.status, 400, '9a. Zero quantity must return 400');

    const badPriceRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1Id,
        productTemplateId: bangleTplId,
        deliveryAddressId: cust1AddrId,
        items: [
          {
            customizationValues: { 'Bangle Size': 2.4, 'Thread Color': 'Crimson' },
            quantity: 1,
            unitPrice: -50,
          },
        ],
      }),
    });
    assert.equal(badPriceRes.status, 400, '9b. Negative unitPrice must return 400');
    console.log('✅ 9. Quantity and unitPrice validation (400) passed');

    // 12 & 13. Modify customer & template (and even delete template) and verify historical order snapshots remain intact
    await fetch(`${baseUrl}/api/customers/${cust1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        name: 'Meera Updated Name',
        phone: '+919999900000',
      }),
    });
    await fetch(`${baseUrl}/api/customers/${cust1Id}/addresses/${cust1AddrId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        addressLine1: '999 Changed Boulevard',
        phone: '+919999911111',
      }),
    });
    await fetch(`${baseUrl}/api/product-templates/${bangleTplId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Renamed Bangle Template',
        category: 'New Category',
        fields: [{ label: 'New Field', type: 'text', required: true }],
      }),
    });

    const snapshotCheckRes = await fetch(`${baseUrl}/api/orders/${order1Id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const snapshotCheckData = await snapshotCheckRes.json();
    const orderAfterEdits = snapshotCheckData.data.order;
    assert.equal(orderAfterEdits.customerSnapshot.name, 'Meera Krishnan', '12. Customer name snapshot mutated');
    assert.equal(orderAfterEdits.customerSnapshot.phone, '+919811122233', '12. Customer phone snapshot mutated');
    assert.equal(orderAfterEdits.deliveryAddress.addressLine1, '10 Lotus Street', '12. Delivery address snapshot mutated');
    assert.equal(orderAfterEdits.deliveryAddress.phone, '+919811122244', '12. Delivery phone snapshot mutated');
    assert.equal(orderAfterEdits.templateSnapshot.templateName, 'Silk Thread Bangle Set', '13. Template name snapshot mutated');
    assert.equal(orderAfterEdits.templateSnapshot.fields.length, 6, '13. Template fields snapshot mutated');
    console.log('✅ 12 & 13. Customer and template snapshots isolated from future changes passed');

    // Create a second order with new inline deliveryAddress (different customer & template) for filter/status/delete tests
    const order2Res = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1SecondId,
        productTemplateId: bouquetTplId,
        deliveryAddress: {
          label: 'Event Venue',
          recipientName: 'Aarav Event Desk',
          phone: '+919855566677',
          addressLine1: '55 Celebration Hall',
          city: 'Ahmedabad',
          state: 'Gujarat',
          postalCode: '380001',
          country: 'India',
        },
        items: [
          {
            customizationValues: { 'Flower Type': 'Roses', 'Stem Count': 24 },
            quantity: 2,
            unitPrice: 800,
          },
        ],
      }),
    });
    const order2Data = await order2Res.json();
    assert.equal(order2Res.status, 201, 'Order 2 creation failed');
    const order2Id = order2Data.data.order.id;
    const order2Number = order2Data.data.order.orderNumber;

    // 14. Listing orders
    const listRes = await fetch(`${baseUrl}/api/orders`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const listData = await listRes.json();
    assert.equal(listRes.status, 200, '14. List orders should return 200');
    assert.equal(listData.data.orders.length, 2, '14. Owner 1 should have 2 orders');
    console.log('✅ 14. Listing orders GET /api/orders passed');

    // 16. Retrieving a single order
    const getOneRes = await fetch(`${baseUrl}/api/orders/${order1Id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const getOneData = await getOneRes.json();
    assert.equal(getOneRes.status, 200, '16. Get single order should return 200');
    assert.equal(getOneData.data.order.id, order1Id, '16. Order ID mismatch');
    console.log('✅ 16. Retrieving single order GET /api/orders/:id passed');

    // 17. Updating permitted order details (notes, expectedDeliveryDate, items validated against snapshot)
    const patchOrderRes = await fetch(`${baseUrl}/api/orders/${order1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        notes: 'Updated wedding packaging notes',
        expectedDeliveryDate: '2026-12-22',
        items: [
          {
            customizationValues: {
              'Bangle Size': 2.5,
              'Thread Color': 'Peacock Blue',
            },
            quantity: 3,
            unitPrice: 480,
          },
        ],
      }),
    });
    const patchOrderData = await patchOrderRes.json();
    assert.equal(patchOrderRes.status, 200, '17. Permitted order update should return 200');
    assert.equal(patchOrderData.data.order.notes, 'Updated wedding packaging notes', '17. Notes mismatch');
    assert.equal(patchOrderData.data.order.items.length, 1, '17. Updated items length mismatch');
    assert.equal(patchOrderData.data.order.items[0].quantity, 3, '17. Updated item quantity mismatch');
    console.log('✅ 17. Updating permitted order details passed');

    // 18 & 19. Updating order status (after approving current revision & completing production) and rejecting invalid statuses
    const approveRes = await fetch(`${baseUrl}/api/orders/${order1Id}/approval`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'WHATSAPP',
        customerRevisionNumber: patchOrderData.data.order.customerRevisionNumber,
        approvalNotes: 'Customer approved updated revision',
      }),
    });
    assert.equal(approveRes.status, 200, '18. Approving order1 before confirmation failed');

    const confirmRes = await fetch(`${baseUrl}/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    const confirmData = await confirmRes.json();
    assert.equal(confirmRes.status, 200, '18a. Status CONFIRMED should return 200');
    assert.equal(confirmData.data.order.status, 'CONFIRMED', '18a. Status should be CONFIRMED');

    const inProgRes = await fetch(`${baseUrl}/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'IN_PROGRESS' }),
    });
    assert.equal(inProgRes.status, 200, '18b. Status IN_PROGRESS should return 200');

    // Complete item production before marking READY_FOR_DELIVERY
    const order1ItemId = patchOrderData.data.order.items[0].id;
    const prodDoneRes = await fetch(
      `${baseUrl}/api/orders/${order1Id}/items/${order1ItemId}/production`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({ completedQuantity: 3 }),
      }
    );
    assert.equal(prodDoneRes.status, 200, '18b2. Item production update failed');

    const readyRes = await fetch(`${baseUrl}/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
    });
    const readyData = await readyRes.json();
    assert.equal(readyRes.status, 200, '18c. Status READY_FOR_DELIVERY should return 200');
    assert.equal(readyData.data.order.status, 'READY_FOR_DELIVERY', '18c. Status should be READY_FOR_DELIVERY');

    // Simulate a legacy COMPLETED historical order to preserve terminal & filter regression checks
    await Order.updateOne({ _id: order1Id }, { $set: { status: 'COMPLETED' } });

    const badStatusRes = await fetch(`${baseUrl}/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'SHIPPED' }),
    });
    assert.equal(badStatusRes.status, 400, '19. Invalid status must return 400');
    console.log('✅ 18 & 19. Order status updates and invalid status rejection passed');

    // 15. Filtering orders by status, customer, template, and order number
    const fStatusRes = await fetch(`${baseUrl}/api/orders?status=COMPLETED`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const fStatusData = await fStatusRes.json();
    assert.equal(fStatusData.data.orders.length, 1, '15a. Status filter count mismatch');
    assert.equal(fStatusData.data.orders[0].id, order1Id, '15a. Status filter ID mismatch');

    const fCustRes = await fetch(`${baseUrl}/api/orders?customerId=${cust1SecondId}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const fCustData = await fCustRes.json();
    assert.equal(fCustData.data.orders.length, 1, '15b. Customer filter count mismatch');
    assert.equal(fCustData.data.orders[0].id, order2Id, '15b. Customer filter ID mismatch');

    const fTplRes = await fetch(`${baseUrl}/api/orders?productTemplateId=${bouquetTplId}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const fTplData = await fTplRes.json();
    assert.equal(fTplData.data.orders.length, 1, '15c. Template filter count mismatch');
    assert.equal(fTplData.data.orders[0].id, order2Id, '15c. Template filter ID mismatch');

    const fNumRes = await fetch(
      `${baseUrl}/api/orders?orderNumber=${encodeURIComponent(order2Number)}`,
      { headers: { Authorization: `Bearer ${owner1Token}` } }
    );
    const fNumData = await fNumRes.json();
    assert.equal(fNumData.data.orders.length, 1, '15d. Order number filter count mismatch');
    assert.equal(fNumData.data.orders[0].id, order2Id, '15d. Order number filter ID mismatch');
    console.log('✅ 15. Filtering orders by status, customer, template, and orderNumber passed');

    // 20. Enforcing order ownership (404 for Owner 2)
    const crossGetRes = await fetch(`${baseUrl}/api/orders/${order1Id}`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossGetRes.status, 404, '20a. Cross-artisan GET must return 404');

    const crossPatchRes = await fetch(`${baseUrl}/api/orders/${order1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner2Token}`,
      },
      body: JSON.stringify({ notes: 'Tampered' }),
    });
    assert.equal(crossPatchRes.status, 404, '20b. Cross-artisan PATCH must return 404');

    const crossStatusRes = await fetch(`${baseUrl}/api/orders/${order1Id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner2Token}`,
      },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    assert.equal(crossStatusRes.status, 404, '20c. Cross-artisan status PATCH must return 404');

    const crossDeleteRes = await fetch(`${baseUrl}/api/orders/${order2Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossDeleteRes.status, 404, '20d. Cross-artisan DELETE must return 404');
    console.log('✅ 20. Order ownership isolation (404) passed');

    // 21. Rejecting unauthenticated requests
    const noAuthListRes = await fetch(`${baseUrl}/api/orders`);
    assert.equal(noAuthListRes.status, 401, '21a. Unauthenticated GET /api/orders must return 401');
    const noAuthPostRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(noAuthPostRes.status, 401, '21b. Unauthenticated POST /api/orders must return 401');
    console.log('✅ 21. Unauthenticated requests rejected (401) passed');

    // 22. Preventing ownerId tampering
    const tamperCreateRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        ownerId: owner2Id,
        customerId: cust1SecondId,
        productTemplateId: bouquetTplId,
        deliveryAddress: {
          addressLine1: '10 Craft Ave',
          city: 'Surat',
          state: 'Gujarat',
          postalCode: '395001',
          country: 'India',
        },
        items: [
          { customizationValues: { 'Flower Type': 'Lilies', 'Stem Count': 12 }, quantity: 1 },
        ],
      }),
    });
    const tamperCreateData = await tamperCreateRes.json();
    assert.equal(tamperCreateRes.status, 201, '22a. Order create with spoofed ownerId failed');
    assert.equal(tamperCreateData.data.order.ownerId, owner1Id, '22a. Spoofed ownerId must be ignored');
    const order3Id = tamperCreateData.data.order.id;

    const tamperPatchRes = await fetch(`${baseUrl}/api/orders/${order3Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        ownerId: owner2Id,
        notes: 'Checked ownerId protection',
      }),
    });
    const tamperPatchData = await tamperPatchRes.json();
    assert.equal(tamperPatchRes.status, 200, '22b. Order update with spoofed ownerId failed');
    assert.equal(tamperPatchData.data.order.ownerId, owner1Id, '22b. Spoofed ownerId must be ignored on update');
    console.log('✅ 22. ownerId tampering prevented on create and update passed');

    // 23. Preventing unauthorized deletion of historical orders (COMPLETED & CANCELLED blocked; NEW allowed)
    const delCompletedRes = await fetch(`${baseUrl}/api/orders/${order1Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(delCompletedRes.status, 409, '23a. Deleting COMPLETED order must be rejected (409)');

    // Mark order2 as CANCELLED and verify deletion is blocked
    await fetch(`${baseUrl}/api/orders/${order2Id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    const delCancelledRes = await fetch(`${baseUrl}/api/orders/${order2Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(delCancelledRes.status, 409, '23b. Deleting CANCELLED order must be rejected (409)');

    // Create a clean unmodified NEW order (order4) and verify permanent deletion succeeds
    const cleanNewOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId: cust1SecondId,
        productTemplateId: bouquetTplId,
        deliveryAddress: {
          addressLine1: '10 Craft Ave',
          city: 'Surat',
          state: 'Gujarat',
          postalCode: '395001',
          country: 'India',
        },
        items: [
          { customizationValues: { 'Flower Type': 'Lilies', 'Stem Count': 12 }, quantity: 1 },
        ],
      }),
    });
    const cleanNewOrderData = await cleanNewOrderRes.json();
    assert.equal(cleanNewOrderRes.status, 201, '23c. Clean NEW order creation failed');
    const cleanNewOrderId = cleanNewOrderData.data.order.id;

    // Delete unmodified NEW order
    const delNewRes = await fetch(`${baseUrl}/api/orders/${cleanNewOrderId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(delNewRes.status, 200, '23d. Deleting unmodified NEW order should succeed (200)');
    console.log('✅ 23. Historical COMPLETED/CANCELLED order deletion blocked & unmodified NEW deletion allowed passed');

    console.log('\n================================================');
    console.log('🎉 ALL 24 CUSTOM ORDER MANAGEMENT TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ Order management test failed:', err);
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

runOrderTests();
