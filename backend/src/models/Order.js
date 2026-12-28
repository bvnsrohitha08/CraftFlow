import mongoose from 'mongoose';
import { SUPPORTED_FIELD_TYPES } from './ProductTemplate.js';

export const ORDER_STATUSES = [
  'NEW',
  'CONFIRMED',
  'IN_PROGRESS',
  'READY_FOR_DELIVERY',
  'DISPATCHED',
  'DELIVERED',
  'AWAITING_PICKUP',
  'PICKED_UP',
  'COMPLETED',
  'CANCELLED',
];

export const FULFILMENT_METHODS = [
  'COURIER',
  'LOCAL_DELIVERY',
  'CUSTOMER_PICKUP',
];

export const PAYMENT_METHODS = [
  'CASH',
  'UPI',
  'BANK_TRANSFER',
  'CARD',
  'OTHER',
];

export const PAYMENT_TYPES = ['ADVANCE', 'INSTALLMENT', 'FINAL', 'OTHER'];

export const RECORD_STATUSES = ['ACTIVE', 'VOIDED'];

export const EXPENSE_CATEGORIES = [
  'MATERIAL',
  'LABOUR',
  'PACKAGING',
  'DELIVERY',
  'OTHER',
];

export const PRICING_STATUSES = ['UNPRICED', 'PARTIALLY_PRICED', 'PRICED'];

export const PAYMENT_STATUSES = [
  'UNPRICED',
  'UNPAID',
  'PARTIALLY_PAID',
  'PAID',
  'OVERPAID',
];

export const PRODUCTION_STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'];

export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];

export const APPROVAL_CHANNELS = [
  'WHATSAPP',
  'INSTAGRAM',
  'PHONE',
  'IN_PERSON',
  'OTHER',
];

const snapshotFieldSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    type: { type: String, required: true, enum: SUPPORTED_FIELD_TYPES },
    required: { type: Boolean, default: false },
    placeholder: { type: String, trim: true, default: '' },
    options: { type: [String], default: [] },
    unit: { type: String, trim: true, default: '' },
    position: { type: Number, default: 0 },
  },
  { _id: false }
);

const templateSnapshotSchema = new mongoose.Schema(
  {
    templateId: { type: mongoose.Schema.Types.ObjectId, required: true },
    templateName: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: '' },
    fields: { type: [snapshotFieldSchema], default: [] },
  },
  { _id: false }
);

const customerSnapshotSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    email: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const deliveryAddressSnapshotSchema = new mongoose.Schema(
  {
    sourceAddressId: { type: mongoose.Schema.Types.ObjectId, default: null },
    label: { type: String, trim: true, default: '' },
    recipientName: { type: String, trim: true, default: '' },
    phone: { type: String, required: true, trim: true },
    addressLine1: { type: String, required: true, trim: true },
    addressLine2: { type: String, trim: true, default: '' },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    postalCode: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const referenceImageSchema = new mongoose.Schema(
  {
    storageDriver: {
      type: String,
      required: true,
      enum: ['local', 'gridfs'],
      default: 'local',
    },
    storageKey: {
      type: String,
      required: true,
      trim: true,
    },
    originalFilename: {
      type: String,
      required: true,
      trim: true,
    },
    mimeType: {
      type: String,
      required: true,
      enum: ['image/jpeg', 'image/png', 'image/webp'],
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    caption: {
      type: String,
      trim: true,
      default: '',
      maxlength: 240,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    uploadedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const orderItemSchema = new mongoose.Schema(
  {
    itemNumber: {
      type: Number,
      required: [true, 'Item number is required'],
      min: [1, 'Item number must be at least 1'],
    },
    customizationValues: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      validate: {
        validator: (value) => Number.isInteger(value) && value > 0,
        message: 'Quantity must be a positive integer',
      },
    },
    unitPrice: {
      type: Number,
      default: null,
      validate: {
        validator: (value) =>
          value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0),
        message: 'Unit price must be a non-negative number',
      },
    },
    unitPricePaise: {
      type: Number,
      default: null,
      validate: {
        validator: (value) =>
          value === null || (Number.isSafeInteger(value) && value >= 0),
        message: 'Unit price in paise must be a non-negative safe integer',
      },
    },
    itemNotes: {
      type: String,
      trim: true,
      default: '',
    },
    completedQuantity: {
      type: Number,
      default: 0,
      validate: {
        validator: function validateCompletedQty(value) {
          if (!Number.isInteger(value) || value < 0) return false;
          if (typeof this.quantity === 'number' && value > this.quantity) return false;
          return true;
        },
        message: 'completedQuantity must be a non-negative integer not exceeding ordered quantity',
      },
    },
    // NOT_STARTED means zero recorded completed units, not necessarily zero artisan effort
    productionStatus: {
      type: String,
      enum: {
        values: PRODUCTION_STATUSES,
        message: '{VALUE} is not a valid production status',
      },
      default: 'NOT_STARTED',
    },
    productionStartedAt: {
      type: Date,
      default: null,
    },
    productionCompletedAt: {
      type: Date,
      default: null,
    },
    productionNotes: {
      type: String,
      trim: true,
      default: '',
    },
    referenceImages: {
      type: [referenceImageSchema],
      default: [],
    },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const modificationRecordSchema = new mongoose.Schema(
  {
    revisionNumber: { type: Number, required: true },
    changedFields: { type: [String], required: true },
    previousValues: { type: mongoose.Schema.Types.Mixed, required: true },
    updatedValues: { type: mongoose.Schema.Types.Mixed, required: true },
    reason: { type: String, trim: true, default: '' },
    modifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    modifiedAt: { type: Date, required: true, default: Date.now },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const approvalEventSchema = new mongoose.Schema(
  {
    decision: {
      type: String,
      enum: ['APPROVED', 'REJECTED'],
      required: true,
    },
    revisionNumber: { type: Number, required: true },
    channel: {
      type: String,
      enum: APPROVAL_CHANNELS,
      required: true,
    },
    notes: { type: String, trim: true, default: '' },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    decidedAt: { type: Date, required: true, default: Date.now },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const productionHistoryRecordSchema = new mongoose.Schema(
  {
    itemId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    previousCompletedQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    updatedCompletedQuantity: {
      type: Number,
      required: true,
      min: 0,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const fulfilmentSchema = new mongoose.Schema(
  {
    method: {
      type: String,
      enum: {
        values: [...FULFILMENT_METHODS, null],
        message: '{VALUE} is not a valid fulfilment method',
      },
      default: null,
    },
    fulfilmentNotes: { type: String, trim: true, default: '' },
    dispatchedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    pickedUpAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    receivedBy: { type: String, trim: true, default: '' },
    courierName: { type: String, trim: true, default: '' },
    trackingNumber: { type: String, trim: true, default: '' },
    trackingUrl: { type: String, trim: true, default: '' },
    deliveryPersonName: { type: String, trim: true, default: '' },
    deliveryPersonPhone: { type: String, trim: true, default: '' },
    scheduledPickupDate: { type: Date, default: null },
    pickupLocation: { type: String, trim: true, default: '' },
    pickupInstructions: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const fulfilmentHistoryRecordSchema = new mongoose.Schema(
  {
    eventType: { type: String, required: true, trim: true },
    previousStatus: { type: String, default: null },
    updatedStatus: { type: String, default: null },
    changedFields: { type: [String], default: [] },
    previousValues: { type: mongoose.Schema.Types.Mixed, default: {} },
    updatedValues: { type: mongoose.Schema.Types.Mixed, default: {} },
    reason: { type: String, trim: true, default: '' },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    recordedAt: { type: Date, required: true, default: Date.now },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const orderPricingSchema = new mongoose.Schema(
  {
    currency: {
      type: String,
      enum: ['INR'],
      default: 'INR',
    },
    deliveryChargesPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    discountPaise: {
      type: Number,
      default: 0,
      min: 0,
    },
    paymentDueDate: {
      type: Date,
      default: null,
    },
    financialNotes: {
      type: String,
      trim: true,
      default: '',
    },
  },
  { _id: false }
);

const paymentRecordSchema = new mongoose.Schema(
  {
    amountPaise: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => Number.isSafeInteger(value) && value > 0,
        message: 'Payment amountPaise must be a positive safe integer',
      },
    },
    paymentDate: {
      type: Date,
      required: true,
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      required: true,
    },
    paymentType: {
      type: String,
      enum: PAYMENT_TYPES,
      required: true,
    },
    transactionReference: {
      type: String,
      trim: true,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: null,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    recordedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    status: {
      type: String,
      enum: RECORD_STATUSES,
      default: 'ACTIVE',
    },
    voidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    voidedAt: {
      type: Date,
      default: null,
    },
    voidReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const expenseRecordSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: EXPENSE_CATEGORIES,
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    amountPaise: {
      type: Number,
      required: true,
      validate: {
        validator: (value) => Number.isSafeInteger(value) && value > 0,
        message: 'Expense amountPaise must be a positive safe integer',
      },
    },
    expenseDate: {
      type: Date,
      required: true,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: null,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    recordedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    status: {
      type: String,
      enum: RECORD_STATUSES,
      default: 'ACTIVE',
    },
    voidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    voidedAt: {
      type: Date,
      default: null,
    },
    voidReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const financialHistoryRecordSchema = new mongoose.Schema(
  {
    eventType: { type: String, required: true, trim: true },
    recordId: { type: mongoose.Schema.Types.ObjectId, default: null },
    previousValues: { type: mongoose.Schema.Types.Mixed, default: {} },
    updatedValues: { type: mongoose.Schema.Types.Mixed, default: {} },
    reason: { type: String, trim: true, default: '' },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    timestamp: { type: Date, required: true, default: Date.now },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const productionScheduleSchema = new mongoose.Schema(
  {
    plannedStartDate: { type: Date, default: null },
    plannedEndDate: { type: Date, default: null },
    schedulingNotes: { type: String, trim: true, default: '' },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    updatedAt: { type: Date, default: null },
  },
  { _id: false }
);

const productionScheduleHistoryRecordSchema = new mongoose.Schema(
  {
    eventType: { type: String, required: true, trim: true },
    previousValues: { type: mongoose.Schema.Types.Mixed, default: {} },
    updatedValues: { type: mongoose.Schema.Types.Mixed, default: {} },
    reason: { type: String, trim: true, default: '' },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedAt: { type: Date, required: true, default: Date.now },
  },
  {
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  }
);

const orderSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner ID is required'],
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Customer',
      required: [true, 'Customer ID is required'],
      index: true,
    },
    orderNumber: {
      type: String,
      required: [true, 'Order number is required'],
      unique: true,
      trim: true,
    },
    clientRequestId: {
      type: String,
      trim: true,
      default: null,
    },
    productTemplateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProductTemplate',
      required: [true, 'Product template ID is required'],
    },
    templateSnapshot: {
      type: templateSnapshotSchema,
      required: [true, 'Template snapshot is required'],
    },
    customerSnapshot: {
      type: customerSnapshotSchema,
      required: [true, 'Customer snapshot is required'],
    },
    deliveryAddress: {
      type: deliveryAddressSnapshotSchema,
      required: false,
      default: null,
    },
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Order must contain at least one item',
      },
    },
    status: {
      type: String,
      enum: {
        values: ORDER_STATUSES,
        message: '{VALUE} is not a valid order status',
      },
      default: 'NEW',
    },
    notes: {
      type: String,
      trim: true,
      default: '',
    },
    referenceImages: {
      type: [referenceImageSchema],
      default: [],
    },
    expectedDeliveryDate: {
      type: Date,
      default: null,
    },
    revisionNumber: {
      type: Number,
      default: 1,
      min: 1,
    },
    customerRevisionNumber: {
      type: Number,
      default: 1,
      min: 1,
    },
    modificationHistory: {
      type: [modificationRecordSchema],
      default: [],
    },
    approvalStatus: {
      type: String,
      enum: {
        values: APPROVAL_STATUSES,
        message: '{VALUE} is not a valid approval status',
      },
      default: 'PENDING',
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    approvedRevisionNumber: {
      type: Number,
      default: null,
    },
    approvedCustomerRevisionNumber: {
      type: Number,
      default: null,
    },
    approvalChannel: {
      type: String,
      enum: {
        values: [...APPROVAL_CHANNELS, null],
        message: '{VALUE} is not a valid approval channel',
      },
      default: null,
    },
    approvalNotes: {
      type: String,
      trim: true,
      default: '',
    },
    approvalHistory: {
      type: [approvalEventSchema],
      default: [],
    },
    productionHistory: {
      type: [productionHistoryRecordSchema],
      default: [],
    },
    fulfilment: {
      type: fulfilmentSchema,
      default: () => ({}),
    },
    fulfilmentHistory: {
      type: [fulfilmentHistoryRecordSchema],
      default: [],
    },
    pricing: {
      type: orderPricingSchema,
      default: () => ({}),
    },
    payments: {
      type: [paymentRecordSchema],
      default: [],
    },
    expenses: {
      type: [expenseRecordSchema],
      default: [],
    },
    financialHistory: {
      type: [financialHistoryRecordSchema],
      default: [],
    },
    productionSchedule: {
      type: productionScheduleSchema,
      default: () => ({}),
    },
    productionScheduleHistory: {
      type: [productionScheduleHistoryRecordSchema],
      default: [],
    },
    cancelledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    optimisticConcurrency: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(doc, ret) {
        ret.id = ret._id;
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

orderSchema.index({ ownerId: 1, createdAt: -1 });
orderSchema.index({ ownerId: 1, status: 1 });
orderSchema.index({ ownerId: 1, customerId: 1 });
orderSchema.index({ ownerId: 1, productTemplateId: 1 });
orderSchema.index({ ownerId: 1, expectedDeliveryDate: 1 });
orderSchema.index({ ownerId: 1, status: 1, expectedDeliveryDate: 1 });
orderSchema.index({ ownerId: 1, 'fulfilment.method': 1, status: 1 });
orderSchema.index({ ownerId: 1, 'pricing.paymentDueDate': 1 });
orderSchema.index({
  ownerId: 1,
  'productionSchedule.plannedStartDate': 1,
  'productionSchedule.plannedEndDate': 1,
});
orderSchema.index({ ownerId: 1, 'fulfilment.scheduledPickupDate': 1 });
orderSchema.index(
  { ownerId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);

const Order = mongoose.model('Order', orderSchema);

export default Order;
