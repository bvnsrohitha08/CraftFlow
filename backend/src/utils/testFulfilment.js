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
import { calculateFulfilmentPerformance } from './deadline.js';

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
  return new Date(Date.UTC(y, m - 1, d + daysOffset, 6, 30, 0)).toISOString();
};

async function runFulfilmentTests() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Could not connect to MongoDB');
  }

  server = app.listen(5008);
  const baseUrl = 'http://localhost:5008';
  const createdUserIds = [];

  console.log('\n--- STARTING STEP 7: DELIVERY & FULFILMENT MANAGEMENT TESTS ---\n');

  try {
    const timestamp = Date.now();
    const password = 'Password@123';

    // Register two separate OWNER accounts
    const owner1Res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Fulfil Artisan One',
        email: `fulfil_owner1_${timestamp}@example.com`,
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
        name: 'Fulfil Artisan Two',
        email: `fulfil_owner2_${timestamp}@example.com`,
        password,
      }),
    });
    const owner2Data = await owner2Res.json();
    assert.equal(owner2Res.status, 201);
    const owner2Token = owner2Data.data.token;
    createdUserIds.push(new mongoose.Types.ObjectId(owner2Data.data.user.id));

    // Create customer & template
    const custRes = await fetch(`${baseUrl}/api/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        name: 'Rohan Desai',
        phone: '+919855511122',
        addresses: [
          {
            label: 'Home',
            addressLine1: '72 Marina Drive',
            city: 'Mumbai',
            state: 'Maharashtra',
            postalCode: '400001',
            country: 'India',
          },
        ],
      }),
    });
    const custData = await custRes.json();
    const customerId = custData.data.customer.id;
    const addressId = custData.data.customer.addresses[0].id;

    const tplRes = await fetch(`${baseUrl}/api/product-templates`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        templateName: 'Custom Leather Wallet',
        category: 'Leathercraft',
        fields: [
          { label: 'Color', type: 'select', required: true, options: ['Tan', 'Espresso', 'Black'] },
        ],
      }),
    });
    const templateId = (await tplRes.json()).data.template.id;

    // Helper: move an order cleanly to READY_FOR_DELIVERY
    const prepareReadyOrder = async (orderId, itemId, qty, customerRev = 1) => {
      const appRes = await fetch(`${baseUrl}/api/orders/${orderId}/approval`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({
          approvalStatus: 'APPROVED',
          approvalChannel: 'WHATSAPP',
          customerRevisionNumber: customerRev,
        }),
      });
      assert.equal(appRes.status, 200);
      assert.equal(
        (
          await fetch(`${baseUrl}/api/orders/${orderId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
            body: JSON.stringify({ status: 'CONFIRMED' }),
          })
        ).status,
        200
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/orders/${orderId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
            body: JSON.stringify({ status: 'IN_PROGRESS' }),
          })
        ).status,
        200
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/orders/${orderId}/items/${itemId}/production`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
            body: JSON.stringify({ completedQuantity: qty }),
          })
        ).status,
        200
      );
      assert.equal(
        (
          await fetch(`${baseUrl}/api/orders/${orderId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
            body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
          })
        ).status,
        200
      );
    };

    // ------------------------------------------------------------------
    // A. FULFILMENT METHODS, PICKUP WITHOUT ADDRESS, VALIDATION & SWITCHING
    // ------------------------------------------------------------------
    // Reject invalid fulfilment method on creation
    const badMethodRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        fulfilment: { method: 'DRONE_DROP' },
        items: [{ customizationValues: { Color: 'Tan' }, quantity: 1 }],
      }),
    });
    assert.equal(badMethodRes.status, 400, 'Invalid fulfilment method rejected (400)');

    // Create CUSTOMER_PICKUP order WITHOUT deliveryAddress
    const pickupOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        expectedDeliveryDate: istDateOffset(2),
        fulfilment: {
          method: 'CUSTOMER_PICKUP',
          pickupLocation: 'Studio Front Desk, Bandra',
          scheduledPickupDate: istDateOffset(2),
          pickupInstructions: 'Call 15 mins before arrival',
        },
        items: [{ customizationValues: { Color: 'Espresso' }, quantity: 2 }],
      }),
    });
    assert.equal(pickupOrderRes.status, 201, 'Pickup order created without deliveryAddress');
    const pickupOrder = (await pickupOrderRes.json()).data.order;
    assert.equal(pickupOrder.deliveryAddress, null);
    assert.equal(pickupOrder.fulfilment.method, 'CUSTOMER_PICKUP');
    assert.equal(pickupOrder.fulfilmentSummary.fulfilmentMethod, 'CUSTOMER_PICKUP');

    // Create COURIER order and test method validation + switching
    const courierOrderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        customerId,
        productTemplateId: templateId,
        deliveryAddressId: addressId,
        expectedDeliveryDate: istDateOffset(-1), // OVERDUE for deadline checks later
        items: [{ customizationValues: { Color: 'Tan' }, quantity: 2 }],
      }),
    });
    assert.equal(courierOrderRes.status, 201);
    const courierOrder = (await courierOrderRes.json()).data.order;
    const courierItemId = courierOrder.items[0].id;

    // Reject contradictory fields (courier + pickupLocation)
    const contraRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/fulfilment`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        method: 'COURIER',
        courierName: 'BlueDart',
        pickupLocation: 'Studio Desk',
      }),
    });
    assert.equal(contraRes.status, 400, 'Contradictory fulfilment fields rejected');

    // Reject invalid trackingUrl (non-HTTP/HTTPS)
    const badUrlRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/fulfilment`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        method: 'COURIER',
        courierName: 'BlueDart',
        trackingUrl: 'ftp://invalid.example.com/track/1',
      }),
    });
    assert.equal(badUrlRes.status, 400, 'Non-HTTP/HTTPS trackingUrl rejected');

    // Select LOCAL_DELIVERY first, then switch to COURIER -> clears local fields & preserves deliveryAddress
    const setLocalRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/fulfilment`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        method: 'LOCAL_DELIVERY',
        deliveryPersonName: 'Vikram',
        deliveryPersonPhone: '+919800099988',
      }),
    });
    assert.equal(setLocalRes.status, 200);

    const switchCourierRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/fulfilment`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        method: 'COURIER',
        courierName: 'Delhivery',
        trackingNumber: 'DLV-1001',
        trackingUrl: 'https://track.delhivery.com/DLV-1001',
      }),
    });
    assert.equal(switchCourierRes.status, 200);
    const switchedCourier = (await switchCourierRes.json()).data.order;
    assert.equal(switchedCourier.fulfilment.method, 'COURIER');
    assert.equal(switchedCourier.fulfilment.deliveryPersonName, '', 'Irrelevant local fields cleared on switch');
    assert.equal(switchedCourier.deliveryAddress.addressLine1, '72 Marina Drive', 'deliveryAddress preserved on switch');
    console.log('✅ Fulfilment methods, pickup without address, validation, and safe switching passed');

    // ------------------------------------------------------------------
    // B. COURIER & LOCAL DELIVERY DISPATCH / DELIVERED / POST-DISPATCH LOCKS
    // ------------------------------------------------------------------
    // Reject dispatch before approval & production
    const dispatchEarlyRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DISPATCHED' }),
    });
    assert.equal(dispatchEarlyRes.status, 400, 'Invalid transition NEW -> DISPATCHED rejected');

    // Approve current customerRevisionNumber, move to READY_FOR_DELIVERY
    await prepareReadyOrder(
      courierOrder.id,
      courierItemId,
      2,
      switchedCourier.customerRevisionNumber
    );

    // Reject dispatch without courierName (create a quick COURIER order without courierName)
    const noCourierNameOrder = (
      await (
        await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({
            customerId,
            productTemplateId: templateId,
            deliveryAddressId: addressId,
            fulfilment: { method: 'COURIER' },
            items: [{ customizationValues: { Color: 'Black' }, quantity: 1 }],
          }),
        })
      ).json()
    ).data.order;
    await prepareReadyOrder(noCourierNameOrder.id, noCourierNameOrder.items[0].id, 1, 1);
    const dispatchNoCourierRes = await fetch(
      `${baseUrl}/api/orders/${noCourierNameOrder.id}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ status: 'DISPATCHED' }),
      }
    );
    assert.equal(dispatchNoCourierRes.status, 400, 'COURIER dispatch without courierName rejected');

    // Also test LOCAL_DELIVERY order (optional deliveryPerson fields)
    const localOrder = (
      await (
        await fetch(`${baseUrl}/api/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({
            customerId,
            productTemplateId: templateId,
            deliveryAddressId: addressId,
            expectedDeliveryDate: istDateOffset(5),
            fulfilment: { method: 'LOCAL_DELIVERY' },
            items: [{ customizationValues: { Color: 'Black' }, quantity: 1 }],
          }),
        })
      ).json()
    ).data.order;
    await prepareReadyOrder(localOrder.id, localOrder.items[0].id, 1, 1);
    const localDispatchRes = await fetch(`${baseUrl}/api/orders/${localOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DISPATCHED' }),
    });
    assert.equal(localDispatchRes.status, 200, 'LOCAL_DELIVERY dispatched without mandatory person details');

    // Dispatch courierOrder -> verify deadline alerts STILL ACTIVE on DISPATCHED & READY_FOR_DELIVERY
    const readyDeadlineCheck = (
      await (
        await fetch(`${baseUrl}/api/orders/${courierOrder.id}`, {
          headers: { Authorization: `Bearer ${owner1Token}` },
        })
      ).json()
    ).data.order;
    assert.equal(readyDeadlineCheck.deadlineSummary.deadlineStatus, 'OVERDUE', 'READY_FOR_DELIVERY remains OVERDUE');

    const dispatchRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DISPATCHED' }),
    });
    assert.equal(dispatchRes.status, 200);
    const dispatchedCourier = (await dispatchRes.json()).data.order;
    assert.ok(dispatchedCourier.fulfilment.dispatchedAt, 'dispatchedAt set on DISPATCHED');
    assert.equal(dispatchedCourier.fulfilmentSummary.isDispatched, true);
    assert.equal(dispatchedCourier.fulfilmentSummary.isFulfilled, false);
    assert.equal(dispatchedCourier.deadlineSummary.deadlineStatus, 'OVERDUE', 'DISPATCHED remains eligible for deadline alerts');

    // Reject cancellation after dispatch
    const cancelAfterDispatchRes = await fetch(
      `${baseUrl}/api/orders/${courierOrder.id}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ status: 'CANCELLED' }),
      }
    );
    assert.equal(cancelAfterDispatchRes.status, 400, 'Cancellation after dispatch rejected');

    // Reject product & address modifications after dispatch
    const postDispatchItemsRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        items: [{ id: courierItemId, customizationValues: { Color: 'Black' }, quantity: 2 }],
      }),
    });
    assert.equal(postDispatchItemsRes.status, 409, 'Product modifications rejected after dispatch');

    const postDispatchAddrRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        deliveryAddress: {
          addressLine1: 'New Addr',
          city: 'Delhi',
          state: 'Delhi',
          postalCode: '110001',
          country: 'India',
        },
      }),
    });
    assert.equal(postDispatchAddrRes.status, 409, 'Address modification rejected after dispatch');

    // Reject fulfilment method change after dispatch
    const postDispatchMethodRes = await fetch(
      `${baseUrl}/api/orders/${courierOrder.id}/fulfilment`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ method: 'LOCAL_DELIVERY' }),
      }
    );
    assert.equal(postDispatchMethodRes.status, 409, 'Method change rejected after dispatch');

    // Permit correcting courier tracking details after dispatch
    const correctCourierRes = await fetch(
      `${baseUrl}/api/orders/${courierOrder.id}/fulfilment`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({
          trackingNumber: 'DLV-1001-CORRECTED',
          fulfilmentNotes: 'Updated tracking slip',
        }),
      }
    );
    assert.equal(correctCourierRes.status, 200, 'Courier tracking correction after dispatch permitted');

    // Reject invalid actual event dates (future date, before creation, before dispatchedAt)
    const futureDateRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DELIVERED', eventDate: istDateOffset(5) }),
    });
    assert.equal(futureDateRes.status, 400, 'Future eventDate rejected');

    const preCreationDateRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DELIVERED', eventDate: '2020-01-01T00:00:00Z' }),
    });
    assert.equal(preCreationDateRes.status, 400, 'Pre-creation eventDate rejected');

    // Prevent skipping DELIVERED (cannot go DISPATCHED -> COMPLETED)
    const skipDeliveredRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    assert.equal(skipDeliveredRes.status, 400, 'Cannot skip DELIVERED before COMPLETED');

    // Confirm delivery -> status is DELIVERED (NOT auto-COMPLETED), deadline CLOSED, late calculation recorded
    const deliverRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DELIVERED', receivedBy: 'Rohan Desai' }),
    });
    assert.equal(deliverRes.status, 200);
    const deliveredOrder = (await deliverRes.json()).data.order;
    assert.equal(deliveredOrder.status, 'DELIVERED', 'Must not auto-complete after delivery');
    assert.ok(deliveredOrder.fulfilment.deliveredAt);
    assert.equal(deliveredOrder.fulfilment.receivedBy, 'Rohan Desai');
    assert.equal(deliveredOrder.deadlineSummary.deadlineStatus, 'CLOSED', 'DELIVERED stops deadline alerts');
    assert.equal(deliveredOrder.deadlineSummary.isOverdue, false);
    assert.equal(deliveredOrder.fulfilmentSummary.wasDeliveredOnTime, false, 'Delivered 1 day past deadline is late');
    assert.equal(deliveredOrder.fulfilmentSummary.daysLate, 1);

    // Explicitly close delivered order -> COMPLETED
    const closeDeliveredRes = await fetch(`${baseUrl}/api/orders/${courierOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    assert.equal(closeDeliveredRes.status, 200);
    const completedCourier = (await closeDeliveredRes.json()).data.order;
    assert.equal(completedCourier.status, 'COMPLETED');
    assert.ok(completedCourier.fulfilment.completedAt);

    // Terminal protection on COMPLETED
    const postCompleteFulfilRes = await fetch(
      `${baseUrl}/api/orders/${courierOrder.id}/fulfilment`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ fulfilmentNotes: 'Too late' }),
      }
    );
    assert.equal(postCompleteFulfilRes.status, 409, 'Terminal COMPLETED order protected');
    console.log('✅ Courier & local delivery dispatch, delivery, post-dispatch locks, dates & closure passed');

    // ------------------------------------------------------------------
    // C. CUSTOMER PICKUP FLOW, WITHDRAWAL, APPROVAL INVALIDATION & ON-TIME
    // ------------------------------------------------------------------
    await prepareReadyOrder(pickupOrder.id, pickupOrder.items[0].id, 2, 1);

    // Reject DISPATCHED for CUSTOMER_PICKUP
    const dispatchPickupRes = await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'DISPATCHED' }),
    });
    assert.equal(dispatchPickupRes.status, 400, 'Reject DISPATCHED for pickup orders');

    // Transition to AWAITING_PICKUP -> verify deadline alerts stay active
    const awaitRes = await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'AWAITING_PICKUP' }),
    });
    assert.equal(awaitRes.status, 200);
    const awaitingOrder = (await awaitRes.json()).data.order;
    assert.equal(awaitingOrder.status, 'AWAITING_PICKUP');
    assert.equal(awaitingOrder.deadlineSummary.deadlineStatus, 'DUE_SOON', 'AWAITING_PICKUP remains eligible for deadline alerts');

    // Controlled withdrawal AWAITING_PICKUP -> READY_FOR_DELIVERY requires reason
    const withdrawNoReasonRes = await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY' }),
    });
    assert.equal(withdrawNoReasonRes.status, 400, 'Pickup withdrawal without reason rejected');

    const withdrawOkRes = await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'READY_FOR_DELIVERY', reason: 'Customer rescheduled pickup' }),
    });
    assert.equal(withdrawOkRes.status, 200);

    // Re-enter AWAITING_PICKUP, then change customer-facing pickupLocation -> returns to READY_FOR_DELIVERY & invalidates approval!
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ status: 'AWAITING_PICKUP' }),
        })
      ).status,
      200
    );

    const changePickupLocRes = await fetch(
      `${baseUrl}/api/orders/${pickupOrder.id}/fulfilment`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ pickupLocation: 'Pop-Up Booth, Colaba' }),
      }
    );
    assert.equal(changePickupLocRes.status, 200);
    const changedPickupOrder = (await changePickupLocRes.json()).data.order;
    assert.equal(changedPickupOrder.status, 'READY_FOR_DELIVERY', 'Customer-facing change returns AWAITING_PICKUP to READY_FOR_DELIVERY');
    assert.equal(changedPickupOrder.approvalStatus, 'PENDING', 'Customer-facing pickupLocation change invalidates approval');

    // Internal pickupInstructions change must NOT invalidate approval after re-approving
    await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/approval`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({
        approvalStatus: 'APPROVED',
        approvalChannel: 'IN_PERSON',
        customerRevisionNumber: changedPickupOrder.customerRevisionNumber,
      }),
    });

    const internalInstrRes = await fetch(
      `${baseUrl}/api/orders/${pickupOrder.id}/fulfilment`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
        body: JSON.stringify({ pickupInstructions: 'Ask for booth manager' }),
      }
    );
    assert.equal((await internalInstrRes.json()).data.order.approvalStatus, 'APPROVED', 'Internal pickupInstructions do not invalidate approval');

    // Unchanged fulfilment update must not append duplicate fulfilmentHistory entry
    const histLenBeforeNoop = (
      await (
        await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/fulfilment/history`, {
          headers: { Authorization: `Bearer ${owner1Token}` },
        })
      ).json()
    ).data.fulfilmentHistory.length;

    await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/fulfilment`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ pickupInstructions: 'Ask for booth manager' }),
    });
    const histLenAfterNoop = (
      await (
        await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/fulfilment/history`, {
          headers: { Authorization: `Bearer ${owner1Token}` },
        })
      ).json()
    ).data.fulfilmentHistory.length;
    assert.equal(histLenAfterNoop, histLenBeforeNoop, 'Unchanged fulfilment update adds no history entry');

    // Move to AWAITING_PICKUP -> PICKED_UP -> COMPLETED (on-time!)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
          body: JSON.stringify({ status: 'AWAITING_PICKUP' }),
        })
      ).status,
      200
    );
    const pickedUpRes = await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'PICKED_UP', receivedBy: 'Rohan Desai' }),
    });
    assert.equal(pickedUpRes.status, 200);
    const pickedUpOrder = (await pickedUpRes.json()).data.order;
    assert.equal(pickedUpOrder.status, 'PICKED_UP');
    assert.equal(pickedUpOrder.deadlineSummary.deadlineStatus, 'CLOSED', 'PICKED_UP stops deadline alerts');
    assert.equal(pickedUpOrder.fulfilmentSummary.wasDeliveredOnTime, true, 'Picked up 2 days early is on time');
    assert.equal(pickedUpOrder.fulfilmentSummary.daysLate, 0);

    const closePickupRes = await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    assert.equal(closePickupRes.status, 200);
    assert.equal((await closePickupRes.json()).data.order.status, 'COMPLETED');
    console.log('✅ Customer pickup, withdrawal, approval invalidation, no-op history, and on-time closure passed');

    // ------------------------------------------------------------------
    // D. DEADLINE PERFORMANCE (NO DEADLINE & TIMEZONE BOUNDARY), TAMPERING, FILTER, SECURITY, LEGACY
    // ------------------------------------------------------------------
    // Timezone boundary for on-time performance in Asia/Kolkata:
    // Deadline: 2026-12-01 IST. Fulfilled at 2026-12-01T18:29:59Z = 2026-12-01 23:59:59 IST -> ON TIME (daysLate: 0)
    const tzOnTime = calculateFulfilmentPerformance(
      {
        expectedDeliveryDate: '2026-12-01T00:00:00+05:30',
        fulfilment: { deliveredAt: '2026-12-01T18:29:59Z' },
      },
      { timeZone: 'Asia/Kolkata' }
    );
    assert.equal(tzOnTime.wasDeliveredOnTime, true);
    assert.equal(tzOnTime.daysLate, 0);

    // Fulfilled 2 seconds later: 2026-12-01T18:30:01Z = 2026-12-02 00:00:01 IST -> 1 DAY LATE
    const tzLate = calculateFulfilmentPerformance(
      {
        expectedDeliveryDate: '2026-12-01T00:00:00+05:30',
        fulfilment: { deliveredAt: '2026-12-01T18:30:01Z' },
      },
      { timeZone: 'Asia/Kolkata' }
    );
    assert.equal(tzLate.wasDeliveredOnTime, false);
    assert.equal(tzLate.daysLate, 1);

    // Without deadline -> null performance
    const noDeadlinePerf = calculateFulfilmentPerformance({
      expectedDeliveryDate: null,
      fulfilment: { deliveredAt: '2026-12-01T10:00:00Z' },
    });
    assert.equal(noDeadlinePerf.wasDeliveredOnTime, null);
    assert.equal(noDeadlinePerf.daysLate, null);

    // Direct metadata tampering via PATCH /orders/:id and PATCH /orders/:id/fulfilment rejected
    const tamperGeneralRes = await fetch(`${baseUrl}/api/orders/${localOrder.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ fulfilment: { method: 'CUSTOMER_PICKUP' } }),
    });
    assert.equal(tamperGeneralRes.status, 400, 'Direct fulfilment bypass via general PATCH rejected');

    const tamperTsRes = await fetch(`${baseUrl}/api/orders/${localOrder.id}/fulfilment`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${owner1Token}` },
      body: JSON.stringify({ deliveredAt: new Date().toISOString() }),
    });
    assert.equal(tamperTsRes.status, 400, 'Direct timestamp manipulation via PATCH /fulfilment rejected');

    // Filter GET /api/orders?fulfilmentMethod=CUSTOMER_PICKUP
    const filterPickupRes = await fetch(
      `${baseUrl}/api/orders?fulfilmentMethod=CUSTOMER_PICKUP`,
      { headers: { Authorization: `Bearer ${owner1Token}` } }
    );
    const filterPickupData = await filterPickupRes.json();
    assert.equal(filterPickupRes.status, 200);
    assert.equal(filterPickupData.data.orders.length, 1);
    assert.equal(filterPickupData.data.orders[0].id, pickupOrder.id);

    // Cross-artisan & unauthenticated rejection
    assert.equal(
      (
        await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/fulfilment`, {
          headers: { Authorization: `Bearer ${owner2Token}` },
        })
      ).status,
      404
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/orders/${pickupOrder.id}/fulfilment`)).status,
      401
    );

    // Concurrent fulfilment updates -> VersionError protection
    const docA = await Order.findById(localOrder.id);
    const docB = await Order.findById(localOrder.id);
    docA.fulfilment.fulfilmentNotes = 'Concurrent note A';
    await docA.save();
    docB.fulfilment.fulfilmentNotes = 'Stale note B';
    await assert.rejects(() => docB.save(), { name: 'VersionError' });

    // Legacy order without fulfilment fields
    const legacyId = (
      await Order.collection.insertOne({
        ownerId: new mongoose.Types.ObjectId(owner1Id),
        customerId: new mongoose.Types.ObjectId(customerId),
        orderNumber: `CF-LEGACY-FULFIL-${timestamp}`,
        productTemplateId: new mongoose.Types.ObjectId(templateId),
        templateSnapshot: {
          templateId: new mongoose.Types.ObjectId(templateId),
          templateName: 'Legacy',
          category: 'Leathercraft',
          fields: [{ label: 'Color', type: 'select', required: true, options: ['Tan'] }],
        },
        customerSnapshot: { name: 'Rohan Desai', phone: '+919855511122', email: '' },
        deliveryAddress: {
          phone: '+919855511122',
          addressLine1: '72 Marina Drive',
          city: 'Mumbai',
          state: 'Maharashtra',
          postalCode: '400001',
          country: 'India',
        },
        items: [
          {
            _id: new mongoose.Types.ObjectId(),
            itemNumber: 1,
            customizationValues: { Color: 'Tan' },
            quantity: 1,
          },
        ],
        status: 'COMPLETED',
        expectedDeliveryDate: new Date(istDateOffset(-3)),
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    ).insertedId;

    const legacyFulfilRes = await fetch(
      `${baseUrl}/api/orders/${legacyId.toString()}/fulfilment`,
      { headers: { Authorization: `Bearer ${owner1Token}` } }
    );
    assert.equal(legacyFulfilRes.status, 200);
    const legacyFulfil = (await legacyFulfilRes.json()).data;
    assert.equal(legacyFulfil.fulfilment.method, null, 'Do not invent method for legacy records');
    assert.equal(legacyFulfil.fulfilmentSummary.fulfilledAt, null, 'Do not invent delivery date for legacy records');
    assert.equal(legacyFulfil.fulfilmentSummary.wasDeliveredOnTime, null);
    console.log('✅ Timezone boundary, tamper protection, method filter, security, concurrency, and legacy compatibility passed');

    console.log('\n================================================');
    console.log('🎉 ALL STEP 7 DELIVERY & FULFILMENT TESTS PASSED!');
    console.log('================================================\n');
  } catch (err) {
    console.error('❌ Fulfilment management test failed:', err);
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

runFulfilmentTests();
