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
import { notFoundHandler, errorHandler } from '../middleware/errorHandler.js';
import User from '../models/User.js';
import ProductTemplate from '../models/ProductTemplate.js';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/artisan-profile', artisanProfileRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/product-templates', productTemplateRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

let server;

async function runTemplateTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5004);
  const baseUrl = 'http://localhost:5004';
  const createdUserIds = [];

  console.log('\n--- STARTING DYNAMIC PRODUCT TEMPLATES TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';

    // Register two separate OWNER accounts
    const owner1Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Template Artisan One',
        email: `tpl_owner1_${timestamp}@example.com`,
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
        name: 'Template Artisan Two',
        email: `tpl_owner2_${timestamp}@example.com`,
        password,
      }),
    });
    const owner2Data = await owner2Res.json();
    assert.equal(owner2Res.status, 201, 'Owner 2 registration failed');
    const owner2Token = owner2Data.data.token;
    const owner2Id = owner2Data.data.user.id;
    createdUserIds.push(new mongoose.Types.ObjectId(owner2Id));

    // 1 & 2 & 3. Create template with custom artisan-defined category and all 6 supported field types
    const createRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Custom Silk Thread Bangles',
        category: 'Silk Thread Bangles',
        description: 'Customizable bangle set with wrist sizing and color choices',
        fields: [
          {
            label: 'Delivery Target Date',
            type: 'date',
            required: false,
            position: 6,
          },
          {
            label: 'Bangle Size',
            type: 'number',
            required: true,
            placeholder: 'e.g. 2.4',
            unit: 'inches',
            position: 1,
          },
          {
            label: 'Base Color',
            type: 'select',
            required: true,
            options: ['Ruby Red', 'Emerald Green', 'Royal Gold'],
            position: 2,
          },
          {
            label: 'Name Engraving',
            type: 'text',
            required: false,
            placeholder: 'Optional initials',
            position: 3,
          },
          {
            label: 'Design Notes',
            type: 'textarea',
            required: false,
            placeholder: 'Describe motif or stone pattern',
            position: 4,
          },
          {
            label: 'Gift Wrapping',
            type: 'checkbox',
            required: false,
            position: 5,
          },
        ],
      }),
    });
    const createData = await createRes.json();
    assert.equal(createRes.status, 201, '1. Template creation should return 201');
    assert.equal(createData.success, true, '1. Template creation success should be true');
    assert.equal(createData.data.template.ownerId, owner1Id, '1. ownerId mismatch');
    assert.equal(
      createData.data.template.category,
      'Silk Thread Bangles',
      '2. Custom category mismatch'
    );
    assert.equal(createData.data.template.fields.length, 6, '3. Expected 6 fields');
    assert.equal(
      createData.data.template.fields[0].label,
      'Bangle Size',
      '3. Fields should be ordered by position ascending'
    );
    assert.equal(
      createData.data.template.fields[5].label,
      'Delivery Target Date',
      '3. Last field should have highest position'
    );
    const template1Id = createData.data.template.id;
    console.log('✅ 1, 2 & 3. Template creation, custom category, and all 6 field types ordered passed');

    // Create a second template in a different custom category and inactive status for filtering tests
    const createRes2 = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Hand-Carved Teak Coasters',
        category: 'Woodcraft',
        description: 'Set of custom engraved coasters',
        isActive: false,
        fields: [
          { label: 'Set Count', type: 'number', required: true, unit: 'pieces', position: 1 },
        ],
      }),
    });
    const createData2 = await createRes2.json();
    assert.equal(createRes2.status, 201, 'Second template creation failed');
    const template2Id = createData2.data.template.id;

    // 4. Rejecting missing required template information
    const missingNameRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ category: 'Pottery' }),
    });
    assert.equal(missingNameRes.status, 400, '4a. Missing templateName should return 400');

    const missingCatRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ templateName: 'Clay Mug' }),
    });
    assert.equal(missingCatRes.status, 400, '4b. Missing category should return 400');

    const emptyLabelRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Clay Mug',
        category: 'Pottery',
        fields: [{ label: '   ', type: 'text' }],
      }),
    });
    assert.equal(emptyLabelRes.status, 400, '4c. Empty field label should return 400');
    console.log('✅ 4. Missing required template/field info rejected (400) passed');

    // 5. Rejecting unsupported field types
    const badTypeRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Custom Kurta',
        category: 'Tailoring',
        fields: [{ label: 'Fabric', type: 'radio', options: ['Cotton'] }],
      }),
    });
    assert.equal(badTypeRes.status, 400, '5. Unsupported field type should return 400');
    console.log('✅ 5. Unsupported field type rejected (400) passed');

    // 6. Rejecting select fields without options
    const emptyOptionsRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Custom Kurta',
        category: 'Tailoring',
        fields: [{ label: 'Collar Style', type: 'select', options: [] }],
      }),
    });
    assert.equal(emptyOptionsRes.status, 400, '6a. Select field with empty options should return 400');

    const missingOptionsRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Custom Kurta',
        category: 'Tailoring',
        fields: [{ label: 'Sleeve Type', type: 'select' }],
      }),
    });
    assert.equal(missingOptionsRes.status, 400, '6b. Select field without options should return 400');
    console.log('✅ 6. Select fields without options rejected (400) passed');

    // 7. Rejecting duplicate field labels (case-insensitive)
    const dupFieldRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Custom Ring',
        category: 'Jewelry',
        fields: [
          { label: 'Ring Size', type: 'number', position: 1 },
          { label: 'ring size', type: 'text', position: 2 },
        ],
      }),
    });
    assert.equal(dupFieldRes.status, 400, '7. Duplicate field labels (case-insensitive) should return 400');
    console.log('✅ 7. Duplicate field labels rejected (400) passed');

    // 8. Listing templates belonging to the logged-in artisan
    const listRes = await fetch(`${baseUrl}/api/product-templates`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const listData = await listRes.json();
    assert.equal(listRes.status, 200, '8. Listing templates should return 200');
    assert.equal(listData.data.templates.length, 2, '8. Expected 2 templates for Owner 1');
    console.log('✅ 8. Listing templates GET /api/product-templates passed');

    // 9. Getting a single template
    const getOneRes = await fetch(`${baseUrl}/api/product-templates/${template1Id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const getOneData = await getOneRes.json();
    assert.equal(getOneRes.status, 200, '9. Getting single template should return 200');
    assert.equal(getOneData.data.template.id, template1Id, '9. Template ID mismatch');
    console.log('✅ 9. Getting single template GET /api/product-templates/:id passed');

    // 10. Updating template details
    const updateDetailsRes = await fetch(`${baseUrl}/api/product-templates/${template1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        templateName: 'Bridal Silk Thread Bangles',
        description: 'Updated bridal customization template',
      }),
    });
    const updateDetailsData = await updateDetailsRes.json();
    assert.equal(updateDetailsRes.status, 200, '10. Updating template details should return 200');
    assert.equal(
      updateDetailsData.data.template.templateName,
      'Bridal Silk Thread Bangles',
      '10. Updated templateName mismatch'
    );
    console.log('✅ 10. Updating template details passed');

    // 11. Adding, editing, and removing customizable fields through template updates
    const existingFields = updateDetailsData.data.template.fields;
    // Keep 2 edited fields, remove 4 others, and add 1 new field
    const updatedFieldsPayload = [
      {
        id: existingFields[0].id,
        label: 'Wrist Size',
        type: 'number',
        required: true,
        unit: 'cm',
        position: 2,
      },
      {
        id: existingFields[1].id,
        label: 'Primary Thread Color',
        type: 'select',
        required: true,
        options: ['Crimson', 'Ivory', 'Gold'],
        position: 1,
      },
      {
        label: 'Kundan Stones',
        type: 'checkbox',
        required: false,
        position: 3,
      },
    ];
    const updateFieldsRes = await fetch(`${baseUrl}/api/product-templates/${template1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({ fields: updatedFieldsPayload }),
    });
    const updateFieldsData = await updateFieldsRes.json();
    assert.equal(updateFieldsRes.status, 200, '11. Updating fields should return 200');
    assert.equal(updateFieldsData.data.template.fields.length, 3, '11. Expected 3 fields after update');
    assert.equal(
      updateFieldsData.data.template.fields[0].label,
      'Primary Thread Color',
      '11. Edited field with position 1 should be first'
    );
    assert.equal(
      updateFieldsData.data.template.fields[1].unit,
      'cm',
      '11. Edited field unit mismatch'
    );
    assert.equal(
      updateFieldsData.data.template.fields[2].label,
      'Kundan Stones',
      '11. Newly added field mismatch'
    );
    console.log('✅ 11. Adding, editing, reordering, and removing fields via PATCH passed');

    // 12. Filtering templates by category
    const filterCatRes = await fetch(
      `${baseUrl}/api/product-templates?category=${encodeURIComponent('woodcraft')}`,
      { headers: { Authorization: `Bearer ${owner1Token}` } }
    );
    const filterCatData = await filterCatRes.json();
    assert.equal(filterCatRes.status, 200, '12. Category filter should return 200');
    assert.equal(filterCatData.data.templates.length, 1, '12. Should return 1 Woodcraft template');
    assert.equal(filterCatData.data.templates[0].id, template2Id, '12. Category filter template mismatch');
    console.log('✅ 12. Filtering templates by category passed');

    // 13. Filtering templates by active status
    const filterActiveRes = await fetch(`${baseUrl}/api/product-templates?isActive=true`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const filterActiveData = await filterActiveRes.json();
    assert.equal(filterActiveRes.status, 200, '13a. Active filter should return 200');
    assert.equal(filterActiveData.data.templates.length, 1, '13a. Expected 1 active template');
    assert.equal(filterActiveData.data.templates[0].id, template1Id, '13a. Active template mismatch');

    const filterInactiveRes = await fetch(`${baseUrl}/api/product-templates?isActive=false`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const filterInactiveData = await filterInactiveRes.json();
    assert.equal(filterInactiveRes.status, 200, '13b. Inactive filter should return 200');
    assert.equal(filterInactiveData.data.templates.length, 1, '13b. Expected 1 inactive template');
    assert.equal(filterInactiveData.data.templates[0].id, template2Id, '13b. Inactive template mismatch');
    console.log('✅ 13. Filtering templates by active status passed');

    // 15. Rejecting unauthenticated requests
    const noAuthListRes = await fetch(`${baseUrl}/api/product-templates`);
    assert.equal(noAuthListRes.status, 401, '15a. Unauthenticated GET should return 401');
    const noAuthPostRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ templateName: 'Unauth', category: 'Art' }),
    });
    assert.equal(noAuthPostRes.status, 401, '15b. Unauthenticated POST should return 401');
    console.log('✅ 15. Unauthenticated requests rejected (401) passed');

    // 16. Preventing one artisan from accessing another artisan's templates (404)
    const crossGetRes = await fetch(`${baseUrl}/api/product-templates/${template1Id}`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossGetRes.status, 404, '16a. Cross-artisan GET must return 404');

    const crossPatchRes = await fetch(`${baseUrl}/api/product-templates/${template1Id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner2Token}`,
      },
      body: JSON.stringify({ templateName: 'Hijacked Template' }),
    });
    assert.equal(crossPatchRes.status, 404, '16b. Cross-artisan PATCH must return 404');

    const crossDeleteRes = await fetch(`${baseUrl}/api/product-templates/${template1Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    assert.equal(crossDeleteRes.status, 404, '16c. Cross-artisan DELETE must return 404');

    const owner2ListRes = await fetch(`${baseUrl}/api/product-templates`, {
      headers: { Authorization: `Bearer ${owner2Token}` },
    });
    const owner2ListData = await owner2ListRes.json();
    assert.equal(owner2ListData.data.templates.length, 0, '16d. Owner 2 should see 0 templates');
    console.log('✅ 16. Cross-artisan isolation (404 on access/update/delete) passed');

    // 17. Preventing ownerId tampering
    const tamperCreateRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        ownerId: owner2Id,
        templateName: 'Resin Keychain',
        category: 'Resin Art',
      }),
    });
    const tamperCreateData = await tamperCreateRes.json();
    assert.equal(tamperCreateRes.status, 201, '17a. Create with spoofed ownerId failed');
    assert.equal(
      tamperCreateData.data.template.ownerId,
      owner1Id,
      '17a. Spoofed ownerId must be ignored on create'
    );
    const tamperTemplateId = tamperCreateData.data.template.id;

    const tamperPatchRes = await fetch(`${baseUrl}/api/product-templates/${tamperTemplateId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${owner1Token}`,
      },
      body: JSON.stringify({
        ownerId: owner2Id,
        templateName: 'Resin Keychain Deluxe',
      }),
    });
    const tamperPatchData = await tamperPatchRes.json();
    assert.equal(tamperPatchRes.status, 200, '17b. Patch with spoofed ownerId failed');
    assert.equal(
      tamperPatchData.data.template.ownerId,
      owner1Id,
      '17b. Spoofed ownerId must be ignored on update'
    );
    console.log('✅ 17. ownerId tampering prevented on create and update passed');

    // 14. Deleting a template
    const deleteRes = await fetch(`${baseUrl}/api/product-templates/${template1Id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    const deleteData = await deleteRes.json();
    assert.equal(deleteRes.status, 200, '14a. Deleting template should return 200');
    assert.equal(deleteData.data.id, template1Id, '14a. Deleted template ID mismatch');

    const afterDeleteRes = await fetch(`${baseUrl}/api/product-templates/${template1Id}`, {
      headers: { Authorization: `Bearer ${owner1Token}` },
    });
    assert.equal(afterDeleteRes.status, 404, '14b. Deleted template should return 404');
    console.log('✅ 14. Deleting a template DELETE /api/product-templates/:id passed');

    console.log('\n================================================');
    console.log('🎉 ALL 17 PRODUCT TEMPLATE TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ Product template test failed:', err);
    process.exitCode = 1;
  } finally {
    if (createdUserIds.length > 0) {
      await ProductTemplate.deleteMany({ ownerId: { $in: createdUserIds } }).catch(() => {});
      await User.collection.deleteMany({ _id: { $in: createdUserIds } }).catch(() => {});
    }
    if (server) server.close();
    await mongoose.disconnect().catch(() => {});
    process.exit(process.exitCode || 0);
  }
}

runTemplateTests();
