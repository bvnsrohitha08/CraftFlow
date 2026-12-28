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
import { notFoundHandler, errorHandler } from '../middleware/errorHandler.js';
import User from '../models/User.js';
import Customer from '../models/Customer.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/artisan-profile', artisanProfileRoutes);
app.use('/api/customers', customerRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

let server;

async function runCustomerTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5003);
  const baseUrl = 'http://localhost:5003';
  const createdUserIds = [];

  console.log('\n--- STARTING CUSTOMER MANAGEMENT TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';

    // Register two separate OWNER accounts
    const owner1Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Artisan One',
        email: `cust_owner1_${timestamp}@example.com`,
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
        name: 'Artisan Two',
        email: `cust_owner2_${timestamp}@example.com`,
        password,
      }),
    });
    const owner2Data = await owner2Res.json();
    assert.equal(owner2Res.status, 201, 'Owner 2 registration failed');
    const owner2Token = owner2Data.data.token;
    const owner2Id = owner2Data.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(owner2Id));

    // 1. Customer creation
    const createRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        name: 'Ananya Sharma',
        phone: '+919876543210',
        email: 'ananya@example.com',
        instagramUsername: 'ananya.crafts',
        whatsappNumber: '+919876543210',
        notes: 'Prefers silver clasp',
      }),
    });
    const createData = await createRes.json();
    assert.equal(createRes.status, 201, '1. Customer creation should return 201');
    assert.equal(createData.success, true, '1. Customer creation success should be true');
    assert.equal(createData.data.customer.ownerId, owner1Id, '1. ownerId should match Owner 1');
    assert.equal(createData.data.customer.name, 'Ananya Sharma', '1. Name mismatch');
    const customer1Id = createData.data.customer.id;
    console.log('✅ 1. Customer creation POST /api/customers passed');

    // 2. Missing required fields
    const missingNameRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ phone: '+919876543210' }),
    });
    assert.equal(missingNameRes.status, 400, '2a. Missing name should return 400');

    const missingPhoneRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ name: 'No Phone Customer' }),
    });
    assert.equal(missingPhoneRes.status, 400, '2b. Missing phone should return 400');
    console.log('✅ 2. Missing required fields validation (400) passed');

    // 3. Getting all customers
    const listRes = await fetch(`${baseUrl}/api/customers`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const listData = await listRes.json();
    assert.equal(listRes.status, 200, '3. Get all customers should return 200');
    assert.equal(listData.data.customers.length, 1, '3. Expected 1 customer for Owner 1');
    assert.equal(listData.data.customers[0].id, customer1Id, '3. Returned customer ID mismatch');
    console.log('✅ 3. Getting all customers GET /api/customers passed');

    // 4. Getting one customer
    const getOneRes = await fetch(`${baseUrl}/api/customers/${customer1Id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const getOneData = await getOneRes.json();
    assert.equal(getOneRes.status, 200, '4. Get one customer should return 200');
    assert.equal(getOneData.data.customer.id, customer1Id, '4. Customer ID mismatch');
    console.log('✅ 4. Getting one customer GET /api/customers/:id passed');

    // 5. Updating customer details
    const updateRes = await fetch(`${baseUrl}/api/customers/${customer1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        name: 'Ananya S.',
        instagramUsername: 'ananya.studio',
        notes: 'VIP custom jewelry buyer',
      }),
    });
    const updateData = await updateRes.json();
    assert.equal(updateRes.status, 200, '5. Update customer details should return 200');
    assert.equal(updateData.data.customer.name, 'Ananya S.', '5. Updated name mismatch');
    assert.equal(updateData.data.customer.instagramUsername, 'ananya.studio', '5. Updated Instagram mismatch');
    console.log('✅ 5. Updating customer details PATCH /api/customers/:id passed');

    // 6. Updating an existing phone number
    const updatePhoneRes = await fetch(`${baseUrl}/api/customers/${customer1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ phone: '+919900112233' }),
    });
    const updatePhoneData = await updatePhoneRes.json();
    assert.equal(updatePhoneRes.status, 200, '6. Updating phone number should return 200');
    assert.equal(updatePhoneData.data.customer.phone, '+919900112233', '6. Updated phone mismatch');
    console.log('✅ 6. Updating an existing phone number passed');

    // 7. Adding multiple addresses
    const addr1Res = await fetch(`${baseUrl}/api/customers/${customer1Id}/addresses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        label: 'Home',
        recipientName: 'Ananya S.',
        phone: '+919900112233',
        addressLine1: '12 Rose Garden',
        addressLine2: 'Near Main Park',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        country: 'India',
      }),
    });
    const addr1Data = await addr1Res.json();
    assert.equal(addr1Res.status, 201, '7a. Adding first address should return 201');
    assert.equal(addr1Data.data.customer.addresses.length, 1, '7a. Should have 1 address');
    assert.equal(addr1Data.data.address.isDefault, true, '7a. First address should default to isDefault=true');
    const addr1Id = addr1Data.data.address.id;

    const addr2Res = await fetch(`${baseUrl}/api/customers/${customer1Id}/addresses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        label: 'Office',
        addressLine1: '404 Craft Tech Park',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560037',
        country: 'India',
        isDefault: false,
      }),
    });
    const addr2Data = await addr2Res.json();
    assert.equal(addr2Res.status, 201, '7b. Adding second address should return 201');
    assert.equal(addr2Data.data.customer.addresses.length, 2, '7b. Should have 2 addresses');
    assert.equal(
      addr2Data.data.customer.addresses.filter((a) => a.isDefault).length,
      1,
      '7b. Strictly one address should be default'
    );
    const addr2Id = addr2Data.data.address.id;

    const addr3Res = await fetch(`${baseUrl}/api/customers/${customer1Id}/addresses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        label: 'Studio',
        addressLine1: '88 Artisan Lane',
        city: 'Mysuru',
        state: 'Karnataka',
        postalCode: '570001',
        country: 'India',
      }),
    });
    const addr3Data = await addr3Res.json();
    assert.equal(addr3Res.status, 201, '7c. Adding third address should return 201');
    assert.equal(addr3Data.data.customer.addresses.length, 3, '7c. Should have 3 addresses');
    const addr3Id = addr3Data.data.address.id;
    console.log('✅ 7. Adding multiple addresses passed');

    // 8. Editing an address
    const editAddrRes = await fetch(
      `${baseUrl}/api/customers/${customer1Id}/addresses/${addr2Id}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({
          label: 'Work HQ',
          addressLine2: 'Floor 5',
          postalCode: '560038',
        }),
      }
    );
    const editAddrData = await editAddrRes.json();
    assert.equal(editAddrRes.status, 200, '8. Editing address should return 200');
    assert.equal(editAddrData.data.address.label, 'Work HQ', '8. Edited label mismatch');
    assert.equal(editAddrData.data.address.postalCode, '560038', '8. Edited postalCode mismatch');
    console.log('✅ 8. Editing an address passed');

    // 10 (before deleting). Setting a default address
    const setDefaultRes = await fetch(
      `${baseUrl}/api/customers/${customer1Id}/addresses/${addr2Id}/default`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${owner1Token}` },
      }
    );
    const setDefaultData = await setDefaultRes.json();
    assert.equal(setDefaultRes.status, 200, '10. Setting default address should return 200');
    const defaultAddrs = setDefaultData.data.customer.addresses.filter((a) => a.isDefault);
    assert.equal(defaultAddrs.length, 1, '10. Exactly one address must be default');
    assert.equal(defaultAddrs[0].id, addr2Id, '10. Address 2 should now be default');
    console.log('✅ 10. Setting a default address (single default enforced) passed');

    // 9. Deleting an address (delete current default addr2 -> remaining addresses get 1 default promoted)
    const delAddrRes = await fetch(
      `${baseUrl}/api/customers/${customer1Id}/addresses/${addr2Id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${owner1Token}` },
      }
    );
    const delAddrData = await delAddrRes.json();
    assert.equal(delAddrRes.status, 200, '9. Deleting address should return 200');
    assert.equal(delAddrData.data.customer.addresses.length, 2, '9. Should have 2 addresses left');
    assert.equal(
      delAddrData.data.customer.addresses.some((a) => a.id === addr2Id),
      false,
      '9. Deleted address should no longer exist'
    );
    assert.equal(
      delAddrData.data.customer.addresses.filter((a) => a.isDefault).length,
      1,
      '9. One remaining address should be promoted to default'
    );
    // Cleanly delete addr3 as well to verify non-default deletion
    const delAddr3Res = await fetch(
      `${baseUrl}/api/customers/${customer1Id}/addresses/${addr3Id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${owner1Token}` },
      }
    );
    assert.equal(delAddr3Res.status, 200, '9b. Deleting non-default address should return 200');
    console.log('✅ 9. Deleting an address passed');

    // 12. Unauthenticated access rejection
    const noAuthListRes = await fetch(`${baseUrl}/api/customers`);
    assert.equal(noAuthListRes.status, 401, '12a. Unauthenticated GET /api/customers should return 401');
    const noAuthCreateRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Unauth', phone: '+919111222333' }),
    });
    assert.equal(noAuthCreateRes.status, 401, '12b. Unauthenticated POST /api/customers should return 401');
    console.log('✅ 12. Unauthenticated access rejection (401) passed');

    // 13. Preventing one artisan from accessing another artisan's customers (404)
    const crossGetRes = await fetch(`${baseUrl}/api/customers/${customer1Id}`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossGetRes.status, 404, '13a. Cross-artisan GET must return 404');

    const crossPatchRes = await fetch(`${baseUrl}/api/customers/${customer1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner2Token}`,
      },
      body: JSON.stringify({ name: 'Hijacked' }),
    });
    assert.equal(crossPatchRes.status, 404, '13b. Cross-artisan PATCH must return 404');

    const crossAddrRes = await fetch(
      `${baseUrl}/api/customers/${customer1Id}/addresses/${addr1Id}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner2Token}`,
        },
        body: JSON.stringify({ city: 'Tampered' }),
      }
    );
    assert.equal(crossAddrRes.status, 404, '13c. Cross-artisan address PATCH must return 404');

    const crossDeleteRes = await fetch(`${baseUrl}/api/customers/${customer1Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossDeleteRes.status, 404, '13d. Cross-artisan DELETE must return 404');
    console.log('✅ 13. Cross-artisan isolation (404 on view/update/delete) passed');

    // 14. Preventing ownerId tampering on create and update
    const spoofedOwnerId = owner2Id;
    const tamperCreateRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        ownerId: spoofedOwnerId,
        name: 'Tamper Check Customer',
        phone: '+919888777666',
      }),
    });
    const tamperCreateData = await tamperCreateRes.json();
    assert.equal(tamperCreateRes.status, 201, '14a. Customer create with spoofed ownerId failed');
    assert.equal(
      tamperCreateData.data.customer.ownerId,
      owner1Id,
      '14a. Spoofed ownerId must be ignored on create'
    );
    const tamperCustomerId = tamperCreateData.data.customer.id;

    const tamperPatchRes = await fetch(`${baseUrl}/api/customers/${tamperCustomerId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        ownerId: spoofedOwnerId,
        name: 'Tamper Check Updated',
      }),
    });
    const tamperPatchData = await tamperPatchRes.json();
    assert.equal(tamperPatchRes.status, 200, '14b. Customer update with spoofed ownerId failed');
    assert.equal(
      tamperPatchData.data.customer.ownerId,
      owner1Id,
      '14b. Spoofed ownerId must be ignored on update'
    );
    console.log('✅ 14. ownerId tampering prevented on create and update passed');

    // 15. Duplicate phone numbers do not cause automatic customer merging
    const sharedPhone = '+919777666555';
    const dupPhone1Res = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ name: 'Family Member A', phone: sharedPhone }),
    });
    const dupPhone1Data = await dupPhone1Res.json();
    assert.equal(dupPhone1Res.status, 201, '15a. First customer with shared phone failed');

    const dupPhone2Res = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ name: 'Family Member B', phone: sharedPhone }),
    });
    const dupPhone2Data = await dupPhone2Res.json();
    assert.equal(dupPhone2Res.status, 201, '15b. Second customer with same phone must succeed');
    assert.notEqual(
      dupPhone1Data.data.customer.id,
      dupPhone2Data.data.customer.id,
      '15c. Duplicate phone numbers must create separate customer records without merging'
    );

    const allAfterDupRes = await fetch(`${baseUrl}/api/customers`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const allAfterDupData = await allAfterDupRes.json();
    const sharedPhoneRecords = allAfterDupData.data.customers.filter(
      (c) => c.phone === sharedPhone
    );
    assert.equal(sharedPhoneRecords.length, 2, '15d. Both separate customer records should persist');
    console.log('✅ 15. Duplicate phone numbers kept as separate records passed');

    // 11. Deleting a customer
    const deleteRes = await fetch(`${baseUrl}/api/customers/${customer1Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const deleteData = await deleteRes.json();
    assert.equal(deleteRes.status, 200, '11a. Deleting customer should return 200');
    assert.equal(deleteData.data.id, customer1Id, '11a. Deleted customer ID mismatch');

    const afterDeleteRes = await fetch(`${baseUrl}/api/customers/${customer1Id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(afterDeleteRes.status, 404, '11b. Deleted customer should return 404');
    console.log('✅ 11. Deleting a customer DELETE /api/customers/:id passed');

    console.log('\n================================================');
    console.log('🎉 ALL 15 CUSTOMER MANAGEMENT TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ Customer management test failed:', err);
    process.exitCode = 1;
  } finally {
    if (createdUserIds.length > 0) {
      await Customer.deleteMany({ ownerId: { $in: createdUserIds } }).catch(() => {});
      await User.collection.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {});
    }
    if (server) server.close();
    await mongoose.disconnect().catch(() => {});
    process.exit(process.exitCode || 0);
  }
}

runCustomerTests();
