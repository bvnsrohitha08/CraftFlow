import assert from 'node:assert/strict';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import healthRoutes from '../routes/healthRoutes.js';
import authRoutes from '../routes/authRoutes.js';
import artisanProfileRoutes from '../routes/artisanProfileRoutes.js';
import { notFoundHandler, errorHandler } from '../middleware/errorHandler.js';
import ArtisanProfile from '../models/ArtisanProfile.js';
import User from '../models/User.js';
import { hashPassword } from './password.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/artisan-profile', artisanProfileRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

let server;

async function runProfileTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5002);
  const baseUrl = 'http://localhost:5002';
  const createdUserIds = [];

  console.log('\n--- STARTING ARTISAN PROFILE REGRESSION TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';

    // 0. Register a primary OWNER via OWNER-only registration
    const owner1Email = `profile_owner1_${timestamp}@example.com`;
    const owner1RegRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Primary Artisan', email: owner1Email, password }),
    });
    const owner1RegData = await owner1RegRes.json();
    assert.equal(owner1RegRes.status, 201, '0a. Primary owner registration failed');
    assert.equal(owner1RegData.data?.user?.role, 'OWNER', '0a. Registered user must be OWNER');
    const ownerToken = owner1RegData.data.token;
    const ownerId = owner1RegData.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(ownerId));

    // Register a second OWNER to verify profile isolation
    const owner2Email = `profile_owner2_${timestamp}@example.com`;
    const owner2RegRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Secondary Artisan', email: owner2Email, password }),
    });
    const owner2RegData = await owner2RegRes.json();
    assert.equal(owner2RegRes.status, 201, '0b. Secondary owner registration failed');
    const owner2Token = owner2RegData.data.token;
    const owner2Id = owner2RegData.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(owner2Id));

    // Insert a temporary legacy non-owner user in DB to verify protected route rejection
    const legacyHash = await hashPassword(password);
    const legacyInsert = await User.collection.insertOne({
      name: 'Legacy Non-Owner',
      email: `profile_legacy_${timestamp}@example.com`,
      password: legacyHash,
      role: 'CUSTOMER',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    createdUserIds.push(legacyInsert.insertedId);
    const legacyToken = jwt.sign(
      { id: legacyInsert.insertedId.toString(), role: 'CUSTOMER' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    // Test 1: Health endpoint check
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthData = await healthRes.json();
    assert.equal(healthRes.status, 200, '01. Health check failed');
    assert.equal(healthData.success, true, '01. Health check success failed');
    console.log('✅ 1. Health endpoint GET /api/health passed');

    // Test 2: OWNER creates profile -> 201 Created
    const createRes = await fetch(`${baseUrl}/api/artisan-profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        businessName: 'Rohitha Creations',
        businessDescription: 'Custom handmade products',
        craftCategory: 'Handmade Accessories',
        contactEmail: 'business@example.com',
        contactPhone: '9876543210',
        city: 'Guntur',
        state: 'Andhra Pradesh',
        country: 'India',
        postalCode: '522001',
        socialLinks: {
          instagram: 'https://instagram.com/rohitha_creations',
          whatsapp: '+919876543210',
        },
      }),
    });
    const createData = await createRes.json();
    assert.equal(createRes.status, 201, '02. Profile creation failed');
    assert.equal(createData.success, true, '02. Profile creation success failed');
    assert.equal(createData.data.profile.businessName, 'Rohitha Creations', '02. Business name mismatch');
    assert.equal(createData.data.profile.ownerId, ownerId, '02. Owner ID mismatch');
    console.log('✅ 2. OWNER creates profile (201 Created) passed');

    // Test 3: OWNER retrieves own profile -> 200 OK
    const getRes = await fetch(`${baseUrl}/api/artisan-profile/me`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const getData = await getRes.json();
    assert.equal(getRes.status, 200, '03. Profile retrieval failed');
    assert.equal(getData.success, true, '03. Profile retrieval success failed');
    assert.equal(getData.data.profile.businessName, 'Rohitha Creations', '03. Profile businessName mismatch');
    console.log('✅ 3. OWNER retrieves own profile GET /api/artisan-profile/me passed');

    // Test 4: OWNER updates own profile -> 200 OK
    const updateRes = await fetch(`${baseUrl}/api/artisan-profile/me`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        businessDescription: 'Updated artisan handmade jewelry and crafts',
        city: 'Vijayawada',
      }),
    });
    const updateData = await updateRes.json();
    assert.equal(updateRes.status, 200, '04. Profile update failed');
    assert.equal(updateData.success, true, '04. Profile update success failed');
    assert.equal(updateData.data.profile.city, 'Vijayawada', '04. Updated city mismatch');
    console.log('✅ 4. OWNER updates own profile PATCH /api/artisan-profile/me passed');

    // Test 5: OWNER attempts to create a second profile -> 409 Conflict
    const dupRes = await fetch(`${baseUrl}/api/artisan-profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        businessName: 'Second Business',
        craftCategory: 'Woodworking',
      }),
    });
    const dupData = await dupRes.json();
    assert.equal(dupRes.status, 409, '05. Second profile creation should fail with 409');
    assert.equal(dupData.success, false, '05. Second profile creation success should be false');
    console.log('✅ 5. Duplicate profile creation attempt rejected (409 Conflict) passed');

    // Test 6: Legacy non-owner token rejected from creating profile -> 401/403
    const legacyCreateRes = await fetch(`${baseUrl}/api/artisan-profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${legacyToken}`,
      },
      body: JSON.stringify({
        businessName: 'Legacy Studio',
        craftCategory: 'Jewelry',
      }),
    });
    assert.ok(
      legacyCreateRes.status === 401 || legacyCreateRes.status === 403,
      '06. Legacy non-owner should be rejected from creating profile'
    );
    console.log('✅ 6. Legacy non-owner profile creation denied passed');

    // Test 7: Legacy non-owner token rejected from retrieving profile -> 401/403
    const legacyGetRes = await fetch(`${baseUrl}/api/artisan-profile/me`, {
      headers: { Authorization: `Bearer ${legacyToken}` },
    });
    assert.ok(
      legacyGetRes.status === 401 || legacyGetRes.status === 403,
      '07. Legacy non-owner should be rejected from retrieving profile'
    );
    console.log('✅ 7. Legacy non-owner profile retrieval denied passed');

    // Test 8: Another OWNER cannot access first owner's profile -> 404 Not Found
    const owner2GetRes = await fetch(`${baseUrl}/api/artisan-profile/me`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    const owner2GetData = await owner2GetRes.json();
    assert.equal(owner2GetRes.status, 404, '08. Second OWNER without profile should receive 404');
    assert.equal(owner2GetData.success, false, '08. Second OWNER get me success should be false');
    console.log('✅ 8. Owner profile isolation verified (404 for second OWNER without profile) passed');

    // Test 9: Request without JWT -> 401 Unauthorized
    const noAuthRes = await fetch(`${baseUrl}/api/artisan-profile/me`);
    const noAuthData = await noAuthRes.json();
    assert.equal(noAuthRes.status, 401, '09. Unauthenticated request should return 401');
    assert.equal(noAuthData.success, false, '09. Unauthenticated request success should be false');
    console.log('✅ 9. Unauthenticated request rejected (401 Unauthorized) passed');

    // Test 10: Missing businessName validation
    await ArtisanProfile.deleteOne({ ownerId });
    const noNameRes = await fetch(`${baseUrl}/api/artisan-profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        craftCategory: 'Jewelry',
      }),
    });
    const noNameData = await noNameRes.json();
    assert.equal(noNameRes.status, 400, '10. Missing businessName should return 400');
    assert.equal(noNameData.success, false, '10. Missing businessName success should be false');
    console.log('✅ 10. Missing businessName validation (400 Bad Request) passed');

    // Test 11: Invalid email validation
    const badEmailRes = await fetch(`${baseUrl}/api/artisan-profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        businessName: 'Valid Name',
        craftCategory: 'Jewelry',
        contactEmail: 'not-an-email',
      }),
    });
    const badEmailData = await badEmailRes.json();
    assert.equal(badEmailRes.status, 400, '11. Invalid email should return 400');
    assert.equal(badEmailData.success, false, '11. Invalid email success should be false');
    console.log('✅ 11. Invalid contactEmail validation (400 Bad Request) passed');

    // Test 12: Client attempting to supply a fake ownerId -> ignored/rejected and ownerId remains req.user.id
    const fakeOwnerId = '666666666666666666666666';
    const fakeOwnerRes = await fetch(`${baseUrl}/api/artisan-profile`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        ownerId: fakeOwnerId,
        businessName: 'Tamper Test Studio',
        craftCategory: 'Custom Gifts',
      }),
    });
    const fakeOwnerData = await fakeOwnerRes.json();
    assert.equal(fakeOwnerRes.status, 201, '12. Profile creation failed');
    assert.equal(fakeOwnerData.success, true, '12. Profile creation success failed');
    assert.equal(fakeOwnerData.data.profile.ownerId, ownerId, '12. ownerId should be req.user.id, not spoofed ID');
    console.log('✅ 12. Client-supplied ownerId tampering ignored/overridden passed');

    console.log('\n================================================');
    console.log('🎉 ALL ARTISAN PROFILE REGRESSION TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ ArtisanProfile regression test failed:', err);
    process.exitCode = 1;
  } finally {
    if (createdUserIds.length > 0) {
      await ArtisanProfile.deleteMany({ ownerId: { $in: createdUserIds } }).catch(() => {});
      await User.collection.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {});
    }
    if (server) server.close();
    await mongoose.disconnect().catch(() => {});
    process.exit(process.exitCode || 0);
  }
}

runProfileTests();
