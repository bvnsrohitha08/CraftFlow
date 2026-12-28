import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = [
  'ORDER_DEADLINE',
  'ORDER_OVERDUE',
  'PAYMENT_DEADLINE',
  'PAYMENT_OVERDUE',
  'CUSTOMER_PICKUP',
];

export const NOTIFICATION_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

const notificationSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner ID is required'],
      index: true,
    },
    orderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Order',
      required: [true, 'Order ID is required'],
      index: true,
    },
    type: {
      type: String,
      enum: {
        values: NOTIFICATION_TYPES,
        message: '{VALUE} is not a valid notification type',
      },
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    priority: {
      type: String,
      enum: {
        values: NOTIFICATION_PRIORITIES,
        message: '{VALUE} is not a valid notification priority',
      },
      required: true,
    },
    deadlineDate: {
      type: Date,
      required: true,
    },
    reminderDate: {
      type: String,
      required: true,
      trim: true,
    },
    reminderStage: {
      type: String,
      required: true,
      trim: true,
    },
    deduplicationKey: {
      type: String,
      required: true,
      trim: true,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
    isResolved: {
      type: Boolean,
      default: false,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    resolutionReason: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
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

notificationSchema.index({ ownerId: 1, deduplicationKey: 1 }, { unique: true });
notificationSchema.index({ ownerId: 1, isRead: 1, isResolved: 1, createdAt: -1 });
notificationSchema.index({ ownerId: 1, orderId: 1, isResolved: 1 });
notificationSchema.index({ ownerId: 1, type: 1, priority: 1, createdAt: -1 });

const Notification = mongoose.model('Notification', notificationSchema);

export default Notification;
