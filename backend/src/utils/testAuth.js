import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import User from '../models/User.js';
import healthRoutes from '../routes/healthRoutes.js';
import authRoutes from '../routes/authRoutes.js';
import { notFoundHandler, errorHandler } from '../middleware/errorHandler.js';
import { hashPassword } from './password.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

let server;

async function runTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5001);
  const baseUrl = 'http://localhost:5001';
  const createdUserIds = [];

  console.log('\n--- STARTING ARTISAN-ONLY AUTHENTICATION TESTS ---\n');

  try {
    const timestamp = Date.now();
    const ownerEmail = `owner_${timestamp}@example.com`;
    const ownerPassword = 'Password@123';

    // Health check sanity test
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthData = await healthRes.json();
    assert.equal(healthRes.status, 200, 'Health check status should be 200');
    assert.equal(healthData.success, true, 'Health check success should be true');
    console.log('✅ 0. Health endpoint GET /api/health passed');

    // 1 & 2 & 12. Owner registration succeeds with HTTP 201, always creates role OWNER, no password in response
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Artisan Owner',
        email: ownerEmail,
        password: ownerPassword,
      }),
    });
    const regData = await regRes.json();
    assert.equal(regRes.status, 201, '1. Registration should return HTTP 201');
    assert.equal(regData.success, true, '1. Registration success should be true');
    assert.ok(regData.data?.token, '1. Registration should return JWT token');
    assert.equal(regData.data?.user?.role, 'OWNER', '2. Registration should create role OWNER');
    assert.equal(regData.data?.user?.password, undefined, '12. Password must not be returned in register response');
    if (regData.data?.user?.id) {
      createdUserIds.push(new mongoose.Types.ObjectId(regData.data.user.id));
    }
    const ownerToken = regData.data.token;
    console.log('✅ 1 & 2. Owner registration (201) with role OWNER passed');

    // 3. Client-supplied role CUSTOMER is ignored or rejected
    const custRoleEmail = `cust_role_${timestamp}@example.com`;
    const custRoleRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Spoofed Customer',
        email: custRoleEmail,
        password: ownerPassword,
        role: 'CUSTOMER',
      }),
    });
    const custRoleData = await custRoleRes.json();
    if (custRoleRes.status === 201) {
      assert.equal(
        custRoleData.data?.user?.role,
        'OWNER',
        '3. Client-supplied role CUSTOMER must be ignored and role set to OWNER'
      );
      if (custRoleData.data?.user?.id) {
        createdUserIds.push(new mongoose.Types.ObjectId(custRoleData.data.user.id));
      }
    } else {
      assert.equal(custRoleRes.status, 400, '3. If rejected, client-supplied role CUSTOMER must return 400');
    }
    console.log('✅ 3. Client-supplied role CUSTOMER ignored/rejected passed');

    // 4. Client-supplied role STAFF is ignored or rejected
    const staffRoleEmail = `staff_role_${timestamp}@example.com`;
    const staffRoleRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Spoofed Staff',
        email: staffRoleEmail,
        password: ownerPassword,
        role: 'STAFF',
      }),
    });
    const staffRoleData = await staffRoleRes.json();
    if (staffRoleRes.status === 201) {
      assert.equal(
        staffRoleData.data?.user?.role,
        'OWNER',
        '4. Client-supplied role STAFF must be ignored and role set to OWNER'
      );
      if (staffRoleData.data?.user?.id) {
        createdUserIds.push(new mongoose.Types.ObjectId(staffRoleData.data.user.id));
      }
    } else {
      assert.equal(staffRoleRes.status, 400, '4. If rejected, client-supplied role STAFF must return 400');
    }
    console.log('✅ 4. Client-supplied role STAFF ignored/rejected passed');

    // 5. Duplicate email returns 409
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Duplicate Owner',
        email: ownerEmail,
        password: ownerPassword,
      }),
    });
    const dupData = await dupRes.json();
    assert.equal(dupRes.status, 409, '5. Duplicate email should return 409');
    assert.equal(dupData.success, false, '5. Duplicate email success should be false');
    console.log('✅ 5. Duplicate email registration rejected (409) passed');

    // 6. Valid owner login succeeds
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, password: ownerPassword }),
    });
    const loginData = await loginRes.json();
    assert.equal(loginRes.status, 200, '6. Valid owner login should return 200');
    assert.equal(loginData.success, true, '6. Login success should be true');
    assert.equal(loginData.data?.user?.role, 'OWNER', '6. Logged-in user role should be OWNER');
    assert.ok(loginData.data?.token, '6. Login should return JWT token');
    assert.equal(loginData.data?.user?.password, undefined, '12. Password must not be returned in login response');
    console.log('✅ 6. Valid owner login POST /api/auth/login passed');

    // 7. Invalid password returns 401
    const badPassRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: ownerEmail, password: 'WrongPassword@123' }),
    });
    const badPassData = await badPassRes.json();
    assert.equal(badPassRes.status, 401, '7. Invalid password should return 401');
    assert.equal(badPassData.message, 'Invalid credentials', '7. Invalid password should return generic message');
    console.log('✅ 7. Invalid password login failure (401) passed');

    // 8. Inactive account cannot log in
    const inactiveEmail = `inactive_${timestamp}@example.com`;
    const inactiveHash = await hashPassword(ownerPassword);
    const inactiveUser = await User.create({
      name: 'Inactive Owner',
      email: inactiveEmail,
      password: inactiveHash,
      role: 'OWNER',
      isActive: false,
    });
    createdUserIds.push(inactiveUser._id);

    const inactiveRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inactiveEmail, password: ownerPassword }),
    });
    const inactiveData = await inactiveRes.json();
    assert.equal(inactiveRes.status, 401, '8. Inactive account login should return 401');
    assert.equal(inactiveData.success, false, '8. Inactive account login success should be false');
    console.log('✅ 8. Inactive account login rejection (401) passed');

    // 9 & 12. GET /api/auth/me works with a valid token and never returns password
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const meData = await meRes.json();
    assert.equal(meRes.status, 200, '9. GET /api/auth/me should return 200');
    assert.equal(meData.data?.user?.email, ownerEmail, '9. GET /api/auth/me should return owner email');
    assert.equal(meData.data?.user?.role, 'OWNER', '9. GET /api/auth/me should return role OWNER');
    assert.equal(meData.data?.user?.password, undefined, '12. Password must not be returned in /me response');
    console.log('✅ 9 & 12. Protected profile GET /api/auth/me (without password) passed');

    // 10. Missing token returns 401
    const noTokRes = await fetch(`${baseUrl}/api/auth/me`);
    const noTokData = await noTokRes.json();
    assert.equal(noTokRes.status, 401, '10. Missing token should return 401');
    assert.equal(noTokData.success, false, '10. Missing token success should be false');
    console.log('✅ 10. Missing token protection (401) passed');

    // 11. Invalid or expired token returns 401
    const badTokRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(badTokRes.status, 401, '11a. Invalid token should return 401');

    const expiredToken = jwt.sign(
      { id: regData.data.user.id, role: 'OWNER' },
      process.env.JWT_SECRET,
      { expiresIn: '-10s' }
    );
    const expiredTokRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    assert.equal(expiredTokRes.status, 401, '11b. Expired token should return 401');
    console.log('✅ 11. Invalid and expired token rejection (401) passed');

    // 13. Legacy non-owner accounts (STAFF and CUSTOMER) cannot log in and are not deleted
    const legacyHash = await hashPassword(ownerPassword);
    const legacyStaffEmail = `legacy_staff_${timestamp}@example.com`;
    const legacyCustomerEmail = `legacy_customer_${timestamp}@example.com`;

    const legacyStaffInsert = await User.collection.insertOne({
      name: 'Legacy Staff',
      email: legacyStaffEmail,
      password: legacyHash,
      role: 'STAFF',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    createdUserIds.push(legacyStaffInsert.insertedId);

    const legacyCustInsert = await User.collection.insertOne({
      name: 'Legacy Customer',
      email: legacyCustomerEmail,
      password: legacyHash,
      role: 'CUSTOMER',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    createdUserIds.push(legacyCustInsert.insertedId);

    const legacyStaffLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: legacyStaffEmail, password: ownerPassword }),
    });
    const legacyStaffLoginData = await legacyStaffLoginRes.json();
    assert.equal(legacyStaffLoginRes.status, 401, '13a. Legacy STAFF account must not log in (401)');
    assert.equal(legacyStaffLoginData.message, 'Invalid credentials', '13a. Generic error expected');

    const legacyCustLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: legacyCustomerEmail, password: ownerPassword }),
    });
    const legacyCustLoginData = await legacyCustLoginRes.json();
    assert.equal(legacyCustLoginRes.status, 401, '13b. Legacy CUSTOMER account must not log in (401)');
    assert.equal(legacyCustLoginData.message, 'Invalid credentials', '13b. Generic error expected');

    // Verify legacy accounts were not deleted automatically
    const staffStillExists = await User.collection.findOne({ _id: legacyStaffInsert.insertedId });
    const custStillExists = await User.collection.findOne({ _id: legacyCustInsert.insertedId });
    assert.ok(staffStillExists, '13c. Legacy STAFF account should not be automatically deleted');
    assert.ok(custStillExists, '13d. Legacy CUSTOMER account should not be automatically deleted');
    console.log('✅ 13. Legacy non-owner accounts cannot log in and are preserved passed');

    console.log('\n================================================');
    console.log('🎉 ALL ARTISAN-ONLY AUTH TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ Verification test failed:', err);
    process.exitCode = 1;
  } finally {
    if (createdUserIds.length > 0) {
      await User.collection.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {});
    }
    if (server) server.close();
    await mongoose.disconnect().catch(() => {});
    process.exit(process.exitCode || 0);
  }
}

runTests();
