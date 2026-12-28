import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { createApp } from '../app.js';
import { validateEnv } from '../config/env.js';
import User from '../models/User.js';
import ArtisanProfile from '../models/ArtisanProfile.js';
import Customer from '../models/Customer.js';
import ProductTemplate from '../models/ProductTemplate.js';
import Order from '../models/Order.js';
import Notification from '../models/Notification.js';

dotenv.config();

const TEST_MONGO_URI =
  process.env.MONGO_URI_TEST || 'mongodb://localhost:27017/craftflow_step12_security';

const apiRequest = async (
  baseUrl,
  routePath,
  { method = 'GET', token = null, body, rawBody, headers: extraHeaders = {} } = {}
) => {
  const headers = { ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (rawBody !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = rawBody;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${routePath}`, {
    method,
    headers,
    body: payload,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }

  return { status: res.status, headers: res.headers, json };
};

let mainServer;
let rateServer;
let corsServer;

async function runSecurityTests() {
  await mongoose.connect(TEST_MONGO_URI);
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to isolated security test MongoDB');
  }

  const mainApp = createApp({
    bodyLimit: '10kb',
    authRateLimitMax: 100,
  });
  mainServer = mainApp.listen(5014);
  const mainUrl = 'http://localhost:5014';

  const createdUserIds = [];
  const origNodeEnv = process.env.NODE_ENV;
  const origJwtSecret = process.env.JWT_SECRET;
  const origMongoUri = process.env.MONGO_URI;

  console.log('\n--- STARTING STEP 12: SECURITY & HARDENING TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'SecPassword@123';

    // 1. Security HTTP Headers & Disabled X-Powered-By
    console.log('1. Testing Secure HTTP Headers...');
    const healthRes = await apiRequest(mainUrl, '/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthRes.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(healthRes.headers.get('cross-origin-resource-policy'), 'same-site');
    assert.equal(healthRes.headers.get('x-powered-by'), null);

    // 2. Password Hashing, Token Generation & Sensitive Data Exclusion
    console.log('2. Testing Bcrypt Hashing, Role Lock, JWT Expiry & Tampering...');
    const reg1 = await apiRequest(mainUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Security Owner 1',
        email: `sec_owner1_${timestamp}@example.com`,
        password,
        role: 'STAFF',
      },
    });
    assert.equal(reg1.status, 201);
    assert.equal(reg1.json.data.user.role, 'OWNER');
    assert.equal(reg1.json.data.user.password, undefined);
    const owner1Id = reg1.json.data.user.id;
    const owner1Token = reg1.json.data.token;
    createdUserIds.push(owner1Id);

    const dbUser = await User.findById(owner1Id).select('+password');
    assert.ok(dbUser.password.startsWith('$2'));
    assert.notEqual(dbUser.password, password);

    const reg2 = await apiRequest(mainUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Security Owner 2',
        email: `sec_owner2_${timestamp}@example.com`,
        password,
      },
    });
    assert.equal(reg2.status, 201);
    const owner2Id = reg2.json.data.user.id;
    const owner2Token = reg2.json.data.token;
    createdUserIds.push(owner2Id);

    // Expired & invalid JWT rejected (401)
    const expiredToken = jwt.sign(
      { id: owner1Id, role: 'OWNER' },
      process.env.JWT_SECRET,
      { expiresIn: '1ms' }
    );
    await new Promise((r) => setTimeout(r, 15));
    assert.equal((await apiRequest(mainUrl, '/api/auth/me', { token: expiredToken })).status, 401);
    assert.equal((await apiRequest(mainUrl, '/api/auth/me', { token: 'invalid.jwt.token' })).status, 401);

    // 3. NoSQL Injection & Prototype Pollution Sanitization
    console.log('3. Testing NoSQL Operator Injection & Prototype Pollution Protection...');
    const nosqlLogin = await apiRequest(mainUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: { $gt: '' }, password: { $ne: null } },
    });
    assert.equal(nosqlLogin.status, 400);

    const protoBody = await apiRequest(mainUrl, '/api/customers', {
      method: 'POST',
      token: owner1Token,
      rawBody: '{"name":"Test","phone":"+919999999999","__proto__":{"polluted":true}}',
    });
    assert.equal(protoBody.status, 400);

    const protoQuery = await apiRequest(
      mainUrl,
      '/api/customers?search[$ne]=foo',
      { token: owner1Token }
    );
    assert.equal(protoQuery.status, 400);

    // javascript: URL rejected in ArtisanProfile
    const xssUrlProf = await apiRequest(mainUrl, '/api/artisan-profile', {
      method: 'POST',
      token: owner1Token,
      body: {
        businessName: 'Safe Craft',
        craftCategory: 'Pottery',
        socialLinks: { website: 'javascript:alert(1)' },
      },
    });
    assert.equal(xssUrlProf.status, 400);

    // 4. Malformed JSON (400) & Request Body Size Limit (413)
    console.log('4. Testing Malformed JSON (400) & Oversized Request Limits (413)...');
    const badJson = await apiRequest(mainUrl, '/api/auth/login', {
      method: 'POST',
      rawBody: '{"email": "broken',
    });
    assert.equal(badJson.status, 400);

    const oversizedPayload = await apiRequest(mainUrl, '/api/customers', {
      method: 'POST',
      token: owner1Token,
      body: { name: 'Oversized', phone: '+91 9845000000', notes: 'A'.repeat(15 * 1024) },
    });
    assert.equal(oversizedPayload.status, 413);

    // 5. Cross-Artisan Resource Isolation
    console.log('5. Testing Cross-Artisan Isolation & ownerId Tampering...');
    const custCreate = await apiRequest(mainUrl, '/api/customers', {
      method: 'POST',
      token: owner1Token,
      body: {
        ownerId: owner2Id, // tampered ownerId ignored!
        name: 'Isolated Client',
        phone: '+91 9845000011',
      },
    });
    assert.equal(custCreate.status, 201);
    assert.equal(custCreate.json.data.customer.ownerId, owner1Id);
    const custId = custCreate.json.data.customer.id;
    assert.equal((await apiRequest(mainUrl, `/api/customers/${custId}`, { token: owner2Token })).status, 404);

    // CastError returns 400 instead of 500
    assert.equal((await apiRequest(mainUrl, '/api/customers/not-an-id', { token: owner1Token })).status, 400);

    // 6. Authentication Rate Limiting (429)
    console.log('6. Testing Authentication Rate Limiting (429 Too Many Requests)...');
    const rateApp = createApp({ authRateLimitMax: 3, authRateLimitWindowMs: 60000 });
    rateServer = rateApp.listen(5015);
    const rateUrl = 'http://localhost:5015';

    for (let i = 0; i < 3; i += 1) {
      const attempt = await apiRequest(rateUrl, '/api/auth/login', {
        method: 'POST',
        body: { email: `nonexistent_${i}@example.com`, password: 'wrong' },
      });
      assert.equal(attempt.status, 401);
    }
    const blockedAttempt = await apiRequest(rateUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'nonexistent_4@example.com', password: 'wrong' },
    });
    assert.equal(blockedAttempt.status, 429);
    assert.ok(blockedAttempt.headers.get('retry-after'));

    // 7. CORS Origin Enforcement & Production Error Sanitization
    console.log('7. Testing CORS Origin Allowlist & Production Error Sanitization...');
    const corsApp = createApp({ corsOrigin: 'https://allowed.craftflow.test' });
    corsServer = corsApp.listen(5016);
    const corsUrl = 'http://localhost:5016';

    const allowedCors = await apiRequest(corsUrl, '/api/health', {
      headers: { Origin: 'https://allowed.craftflow.test' },
    });
    assert.equal(allowedCors.status, 200);
    assert.equal(
      allowedCors.headers.get('access-control-allow-origin'),
      'https://allowed.craftflow.test'
    );

    const blockedCors = await apiRequest(corsUrl, '/api/health', {
      headers: { Origin: 'https://evil.attacker.test' },
    });
    assert.equal(blockedCors.status, 403);

    // Production error sanitization check
    process.env.NODE_ENV = 'production';
    const prodBadJson = await apiRequest(mainUrl, '/api/auth/login', {
      method: 'POST',
      rawBody: '{"broken',
    });
    assert.equal(prodBadJson.status, 400);
    assert.equal(prodBadJson.json.stack, undefined);

    // Env validation rejects weak secret in production
    process.env.JWT_SECRET = 'your_jwt_secret';
    process.env.MONGO_URI = 'mongodb://localhost:27017/test';
    assert.throws(() => validateEnv(), /strong non-placeholder secret/);

    // 8. .gitignore & .env.example hygiene
    console.log('8. Verifying .gitignore Excludes .env and .env.example Contains Placeholders Only...');
    const backendRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..');
    const gitignoreContent = fs.readFileSync(path.join(backendRoot, '.gitignore'), 'utf8');
    assert.ok(gitignoreContent.includes('.env'));
    const envExampleContent = fs.readFileSync(path.join(backendRoot, '.env.example'), 'utf8');
    assert.ok(envExampleContent.includes('JWT_SECRET=your_jwt_secret'));
    assert.ok(envExampleContent.includes('MONGO_URI=your_mongodb_connection_string'));

    console.log('\nALL STEP 12 SECURITY & HARDENING TESTS PASSED!\n');
  } finally {
    process.env.NODE_ENV = origNodeEnv;
    process.env.JWT_SECRET = origJwtSecret;
    process.env.MONGO_URI = origMongoUri;

    const objIds = createdUserIds.map((id) => new mongoose.Types.ObjectId(id));
    if (objIds.length > 0) {
      await Notification.deleteMany({ ownerId: { $in: objIds } });
      await Order.deleteMany({ ownerId: { $in: objIds } });
      await ProductTemplate.deleteMany({ ownerId: { $in: objIds } });
      await Customer.deleteMany({ ownerId: { $in: objIds } });
      await ArtisanProfile.deleteMany({ ownerId: { $in: objIds } });
      await User.deleteMany({ _id: { $in: objIds } });
    }

    if (corsServer) await new Promise((resolve) => corsServer.close(resolve));
    if (rateServer) await new Promise((resolve) => rateServer.close(resolve));
    if (mainServer) await new Promise((resolve) => mainServer.close(resolve));
    await mongoose.connection.close();
  }
}

runSecurityTests().catch((error) => {
  console.error('\nSTEP 12 SECURITY TESTS FAILED:', error);
  process.exit(1);
});
