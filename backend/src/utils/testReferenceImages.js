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
import { resolveSafeStoragePath, UPLOADS_ROOT } from '../storage/localStorageAdapter.js';

dotenv.config();

const PNG_1X1_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);
const JPG_MINIMAL_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
]);
const WEBP_MINIMAL_BUFFER = Buffer.from([
  0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x4c,
  0x0e, 0x00, 0x00, 0x00, 0x2f, 0x00, 0x00, 0x00, 0x10, 0x07, 0x10, 0x11, 0x11, 0x88, 0x88, 0xfe,
  0x07, 0x00,
]);

let server;

const countFilesInOwnerDir = async (ownerId) => {
  const dir = path.join(UPLOADS_ROOT, 'reference-images', String(ownerId));
  try {
    const entries = await fs.readdir(dir);
    return entries.length;
  } catch (err) {
    if (err.code === 'ENOENT') return 0;
    throw err;
  }
};

async function runReferenceImageTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  const app = createApp();
  server = app.listen(5014);
  const baseUrl = 'http://localhost:5014';
  const createdUserIds = [];

  console.log('\n--- STARTING REFERENCE IMAGE UPLOAD & SECURITY TESTS ---\n');

  try {
    // 1. Path traversal guard check
    assert.throws(() => resolveSafeStoragePath('../secret.txt'), /Unsafe storage key/);
    assert.throws(() => resolveSafeStoragePath('reference-images/../../etc/passwd'), /Unsafe storage key/);
    console.log('1. Path traversal guard passed');

    const timestamp = Date.now();
    const password = 'Password@123';

    const reg1 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'RefImg Artisan One',
        email: `refimg_owner1_${timestamp}@example.com`,
        password,
      }),
    });
    const owner1Data = await reg1.json();
    assert.equal(reg1.status, 201);
    const owner1Token = owner1Data.data.token;
    const owner1Id = owner1Data.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(owner1Id));

    const reg2 = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'RefImg Artisan Two',
        email: `refimg_owner2_${timestamp}@example.com`,
        password,
      }),
    });
    const owner2Data = await reg2.json();
    assert.equal(reg2.status, 201);
    const owner2Token = owner2Data.data.token;
    const owner2Id = owner2Data.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(owner2Id));

    const custRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        name: 'Kavya Nair',
        phone: '+91 9876500112',
        email: 'kavya@example.com',
        addresses: [
          {
            label: 'Home',
            recipientName: 'Kavya Nair',
            phone: '+91 9876500112',
            addressLine1: '18 MG Road',
            city: 'Kochi',
            state: 'Kerala',
            postalCode: '682001',
            country: 'India',
            isDefault: true,
          },
        ],
      }),
    });
    const custJson = await custRes.json();
    assert.equal(custRes.status, 201);
    const customerId = custJson.data.customer.id;
    const addressId = custJson.data.customer.addresses[0].id;

    const tmplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Custom Handloom Shawl',
        category: 'Weaving',
        fields: [
          { label: 'Border Style', type: 'text', required: true },
          { label: 'Quantity Note', type: 'textarea', required: false },
        ],
      }),
    });
    const tmplJson = await tmplRes.json();
    assert.equal(tmplRes.status, 201);
    const templateId = tmplJson.data.template.id;

    // 2. JSON order creation without reference images remains 100% compatible
    const jsonOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [
          {
            quantity: 2,
            unitPrice: 1200,
            customizationValues: { 'Border Style': 'Gold Zari' },
          },
        ],
      }),
    });
    const jsonOrderBody = await jsonOrderRes.json();
    assert.equal(jsonOrderRes.status, 201);
    assert.deepEqual(jsonOrderBody.data.order.referenceImages, []);
    assert.deepEqual(jsonOrderBody.data.order.items[0].referenceImages, []);
    console.log('2. Backward-compatible JSON order creation without images passed');

    // 3. Reject spoofed executable / non-image file without leaving orphaned files
    const badMagicForm = new FormData();
    badMagicForm.append(
      'payload',
      JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [{ quantity: 1, unitPrice: 900, customizationValues: { 'Border Style': 'Silver' } }],
      })
    );
    badMagicForm.append(
      'orderImages',
      new Blob([Buffer.from('MZ\x90\x00ThisIsAnExecutableFile')], { type: 'image/jpeg' }),
      'malware.jpg'
    );
    const badMagicRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner1Token}` },
      body: badMagicForm,
    });
    assert.equal(badMagicRes.status, 400);
    assert.equal(await countFilesInOwnerDir(owner1Id), 0, 'Spoofed upload must not leave disk files');
    console.log('3. Spoofed magic-bytes rejection + zero orphan check passed');

    // 4. Failed order validation with valid image must not leave orphaned files
    const invalidOrderForm = new FormData();
    invalidOrderForm.append(
      'payload',
      JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [{ quantity: 1, unitPrice: 900, customizationValues: {} }], // missing required Border Style
      })
    );
    invalidOrderForm.append(
      'orderImages',
      new Blob([PNG_1X1_BUFFER], { type: 'image/png' }),
      'valid-design.png'
    );
    const invalidOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner1Token}` },
      body: invalidOrderForm,
    });
    assert.equal(invalidOrderRes.status, 400);
    assert.equal(await countFilesInOwnerDir(owner1Id), 0, 'Failed order must not leave orphan disk files');
    console.log('4. Failed order validation with valid image leaves zero orphan files');

    // 5. Reject oversize (>5MB) image cleanly
    const tooLargeBuf = Buffer.alloc(5 * 1024 * 1024 + 64, 0xff);
    PNG_1X1_BUFFER.copy(tooLargeBuf, 0);
    const bigForm = new FormData();
    bigForm.append(
      'payload',
      JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [{ quantity: 1, unitPrice: 900, customizationValues: { 'Border Style': 'Indigo' } }],
      })
    );
    bigForm.append(
      'orderImages',
      new Blob([tooLargeBuf], { type: 'image/png' }),
      'huge.png'
    );
    const bigRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner1Token}` },
      body: bigForm,
    });
    assert.equal(bigRes.status, 413);
    assert.equal(await countFilesInOwnerDir(owner1Id), 0);
    console.log('5. Oversize (>5 MB) rejection passed');

    // 6. Enforce max 10 order-level and max 5 item-level image caps on create
    const overOrderCapForm = new FormData();
    overOrderCapForm.append(
      'payload',
      JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [{ quantity: 1, unitPrice: 900, customizationValues: { 'Border Style': 'Indigo' } }],
      })
    );
    for (let i = 0; i < 11; i += 1) {
      overOrderCapForm.append(
        'orderImages',
        new Blob([PNG_1X1_BUFFER], { type: 'image/png' }),
        `o${i}.png`
      );
    }
    const overOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner1Token}` },
      body: overOrderCapForm,
    });
    assert.equal(overOrderRes.status, 400);
    assert.equal(await countFilesInOwnerDir(owner1Id), 0);

    const overItemCapForm = new FormData();
    overItemCapForm.append(
      'payload',
      JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [{ quantity: 1, unitPrice: 900, customizationValues: { 'Border Style': 'Indigo' } }],
      })
    );
    for (let i = 0; i < 6; i += 1) {
      overItemCapForm.append(
        'itemImages_0',
        new Blob([JPG_MINIMAL_BUFFER], { type: 'image/jpeg' }),
        `i${i}.jpg`
      );
    }
    const overItemRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner1Token}` },
      body: overItemCapForm,
    });
    assert.equal(overItemRes.status, 400);
    assert.equal(await countFilesInOwnerDir(owner1Id), 0);
    console.log('6. Order (10) & Item (5) count limits enforced with zero orphans');

    // 7. Create multipart order with both Order-level (PNG + WEBP) and Item-level (JPG) reference images
    const validForm = new FormData();
    validForm.append(
      'payload',
      JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [
          { quantity: 1, unitPrice: 1500, customizationValues: { 'Border Style': 'Lotus Weave' } },
          { quantity: 2, unitPrice: 1700, customizationValues: { 'Border Style': 'Peacock Motifs' } },
        ],
        orderImageCaptions: ['Overall color palette', 'Instagram mood photo'],
        itemImageCaptionsByIndex: { 0: ['Close-up lotus motif'] },
      })
    );
    validForm.append('orderImages', new Blob([PNG_1X1_BUFFER], { type: 'image/png' }), 'palette.png');
    validForm.append('orderImages', new Blob([WEBP_MINIMAL_BUFFER], { type: 'image/webp' }), 'mood.webp');
    validForm.append('itemImages_0', new Blob([JPG_MINIMAL_BUFFER], { type: 'image/jpeg' }), 'lotus.jpg');

    const validRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner1Token}` },
      body: validForm,
    });
    const validBody = await validRes.json();
    assert.equal(validRes.status, 201);
    const createdOrder = validBody.data.order;
    assert.equal(createdOrder.referenceImages.length, 2);
    assert.equal(createdOrder.referenceImages[0].caption, 'Overall color palette');
    assert.equal(createdOrder.referenceImages[1].mimeType, 'image/webp');
    assert.equal(createdOrder.items[0].referenceImages.length, 1);
    assert.equal(createdOrder.items[0].referenceImages[0].caption, 'Close-up lotus motif');
    assert.equal(createdOrder.items[1].referenceImages.length, 0);
    assert.equal(await countFilesInOwnerDir(owner1Id), 3);
    console.log('7. Multi-format multipart order + item image creation passed');

    // 8. Authenticated retrieval & cross-owner isolation
    const imgUrl = `${baseUrl}${createdOrder.referenceImages[0].url}`;
    const unauthImgRes = await fetch(imgUrl);
    assert.equal(unauthImgRes.status, 401);

    const otherOwnerImgRes = await fetch(imgUrl, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(otherOwnerImgRes.status, 404);

    const authImgRes = await fetch(imgUrl, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(authImgRes.status, 200);
    assert.equal(authImgRes.headers.get('content-type'), 'image/png');
    assert.equal(authImgRes.headers.get('x-content-type-options'), 'nosniff');
    const fetchedBuf = Buffer.from(await authImgRes.arrayBuffer());
    assert.deepEqual(fetchedBuf, PNG_1X1_BUFFER);
    console.log('8. Authorized file retrieval & cross-account isolation passed');

    // 9. Post-creation add + remove triggers revision history & approval reset + cleans deleted file
    const addForm = new FormData();
    addForm.append('scope', 'ITEM');
    addForm.append('itemId', createdOrder.items[1].id);
    addForm.append('captions', JSON.stringify(['Peacock feather border']));
    addForm.append('reason', 'Customer sent clearer WhatsApp photo');
    addForm.append('images', new Blob([PNG_1X1_BUFFER], { type: 'image/png' }), 'peacock.png');

    const addRes = await fetch(`${baseUrl}/api/orders/${createdOrder.id}/reference-images`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner1Token}` },
      body: addForm,
    });
    const addBody = await addRes.json();
    assert.equal(addRes.status, 200);
    assert.equal(addBody.data.order.revisionNumber, 2);
    assert.equal(addBody.data.order.customerRevisionNumber, 2);
    assert.equal(addBody.data.order.items[1].referenceImages.length, 1);
    assert.equal(await countFilesInOwnerDir(owner1Id), 4);

    const addedImageId = addBody.data.order.items[1].referenceImages[0].id;
    const delImgRes = await fetch(
      `${baseUrl}/api/orders/${createdOrder.id}/reference-images/${addedImageId}`,
      {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${owner1Token}`,
        },
        body: JSON.stringify({ reason: 'Replaced picture' }),
      }
    );
    const delImgBody = await delImgRes.json();
    assert.equal(delImgRes.status, 200);
    assert.equal(delImgBody.data.order.revisionNumber, 3);
    assert.equal(delImgBody.data.order.items[1].referenceImages.length, 0);
    assert.equal(await countFilesInOwnerDir(owner1Id), 3);

    const deletedImgCheck = await fetch(
      `${baseUrl}/api/orders/${createdOrder.id}/reference-images/${addedImageId}/file`,
      { headers: { Authorization: `Bearer ${owner1Token}` } }
    );
    assert.equal(deletedImgCheck.status, 404);
    console.log('9. Post-creation add/remove modification history & file cleanup passed');

    // 10. Deleting a clean NEW order cleans up all reference images on disk
    const cleanDeleteForm = new FormData();
    cleanDeleteForm.append(
      'payload',
      JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        items: [{ quantity: 1, unitPrice: 1100, customizationValues: { 'Border Style': 'Plain' } }],
      })
    );
    cleanDeleteForm.append('orderImages', new Blob([PNG_1X1_BUFFER], { type: 'image/png' }), 'clean.png');
    const cleanCreateRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${owner1Token}` },
      body: cleanDeleteForm,
    });
    const cleanCreateBody = await cleanCreateRes.json();
    assert.equal(cleanCreateRes.status, 201);
    assert.equal(await countFilesInOwnerDir(owner1Id), 4);

    const delOrderRes = await fetch(`${baseUrl}/api/orders/${cleanCreateBody.data.order.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(delOrderRes.status, 200);
    assert.equal(await countFilesInOwnerDir(owner1Id), 3);
    console.log('10. Clean order delete cleans up disk reference images passed');

    console.log('\nALL REFERENCE IMAGE BACKEND TESTS PASSED!\n');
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

runReferenceImageTests().catch((err) => {
  console.error('Reference image tests failed:', err);
  process.exit(1);
});
