import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from './config/db.js';
import { validateEnv } from './config/env.js';
import { createApp } from './app.js';
import {
  startReminderScheduler,
  stopReminderScheduler,
} from './utils/reminderScheduler.js';

// Load environment variables
dotenv.config();

const PORT = process.env.PORT || 5000;
let httpServer = null;

// Graceful shutdown stops background timers, HTTP server, and database connections cleanly
const handleShutdown = async (signal) => {
  console.log(`${signal} received. Shutting down CraftFlow API...`);
  stopReminderScheduler();

  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
    httpServer = null;
  }

  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }

  process.exit(0);
};

process.on('SIGINT', () => {
  void handleShutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void handleShutdown('SIGTERM');
});

// Environment validation, Database connection & Server initialization
const startServer = async () => {
  try {
    validateEnv();
    await connectDB();

    if (mongoose.connection.readyState !== 1) {
      throw new Error('Failed to establish MongoDB connection');
    }

    const app = createApp();
    await startReminderScheduler();

    httpServer = app.listen(PORT, () => {
      console.log(
        `CraftFlow API running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`
      );
    });
  } catch (error) {
    stopReminderScheduler();
    console.error(`Server startup error: ${error.message}`);
    process.exit(1);
  }
};

startServer();
