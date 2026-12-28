import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import User from '../models/User.js';
import { hashPassword } from './password.js';

dotenv.config();

const seedOwner = async () => {
  try {
    const ownerName = (process.env.SEED_OWNER_NAME || 'CraftFlow Owner').trim();
    const ownerEmail = (process.env.SEED_OWNER_EMAIL || '').trim().toLowerCase();
    const ownerPassword = process.env.SEED_OWNER_PASSWORD;

    if (!ownerEmail || !ownerPassword) {
      console.error(
        'Missing seed credentials. Please set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD in your environment.'
      );
      process.exit(1);
    }

    await connectDB();
    if (mongoose.connection.readyState !== 1) {
      throw new Error('Failed to connect to MongoDB');
    }

    console.log('Connected to database for seeding...');

    const existingUser = await User.findOne({ email: ownerEmail });

    if (!existingUser) {
      const hashedPassword = await hashPassword(ownerPassword);
      const owner = await User.create({
        name: ownerName,
        email: ownerEmail,
        password: hashedPassword,
        role: 'OWNER',
        isActive: true,
      });
      console.log('✅ Created development OWNER user:', owner.email);
    } else if (existingUser.role === 'OWNER') {
      console.log(
        `ℹ️ Verified existing OWNER user: ${existingUser.email} (active: ${existingUser.isActive})`
      );
    } else {
      console.warn(
        `⚠️ Account ${existingUser.email} already exists with legacy role "${existingUser.role}". Existing records were not modified.`
      );
    }

    console.log('Owner seeding completed successfully!');
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Error seeding owner user:', error);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
  }
};

seedOwner();
