import express from 'express';
import cors from 'cors';
import { parseCorsAllowlist } from './config/env.js';
import healthRoutes from './routes/healthRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import artisanProfileRoutes from './routes/artisanProfileRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import productTemplateRoutes from './routes/productTemplateRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import calendarRoutes from './routes/calendarRoutes.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import {
  createAuthRateLimiter,
  sanitizeRequest,
  securityHeaders,
} from './middleware/securityMiddleware.js';

const buildCorsOptions = (overrideOrigins) => {
  const allowlist =
    overrideOrigins !== undefined ? parseCorsAllowlist(overrideOrigins) : parseCorsAllowlist();

  if (!allowlist) {
    return {
      origin: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
      optionsSuccessStatus: 204,
    };
  }

  return {
    origin(origin, callback) {
      // Allow non-browser / same-origin requests with no Origin header, plus explicit allowlist
      if (!origin || allowlist.includes(origin)) {
        return callback(null, true);
      }
      const err = new Error('Origin not allowed by CORS policy');
      err.statusCode = 403;
      return callback(err);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
    optionsSuccessStatus: 204,
  };
};

/**
 * Build configured CraftFlow Express application without binding a port or starting background timers.
 */
export const createApp = ({
  bodyLimit = process.env.BODY_SIZE_LIMIT || '100kb',
  corsOrigin,
  authRateLimitMax,
  authRateLimitWindowMs,
  authLimiter = null,
} = {}) => {
  const app = express();

  app.disable('x-powered-by');
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.TRUST_PROXY === '1' ||
    process.env.TRUST_PROXY === 'true'
  ) {
    // Trust the single reverse-proxy hop (e.g. Render) so req.ip reflects the real client IP
    app.set('trust proxy', 1);
  }
  app.use(securityHeaders);
  app.use(cors(buildCorsOptions(corsOrigin)));
  app.use(express.json({ limit: bodyLimit }));
  app.use(sanitizeRequest);

  const resolvedAuthLimiter =
    authLimiter ||
    createAuthRateLimiter({
      ...(authRateLimitMax !== undefined ? { max: authRateLimitMax } : {}),
      ...(authRateLimitWindowMs !== undefined
        ? { windowMs: authRateLimitWindowMs }
        : {}),
    });

  // API Routes
  app.use('/api', healthRoutes);
  app.use('/api/auth', createAuthRouter(resolvedAuthLimiter));
  app.use('/api/artisan-profile', artisanProfileRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/product-templates', productTemplateRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/calendar', calendarRoutes);

  // Error handling middleware
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
