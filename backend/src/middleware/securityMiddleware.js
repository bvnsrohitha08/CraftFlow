/**
 * Apply baseline HTTP security headers cleanly without external middleware packages.
 */
export const securityHeaders = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader(
    'Permissions-Policy',
    'geolocation=(), microphone=(), camera=()'
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader(
      'Strict-Transport-Security',
      'max-age=15552000; includeSubDomains'
    );
  }
  next();
};

const PROTOTYPE_POLLUTION_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const containsUnsafeKey = (value, depth = 0) => {
  if (depth > 20 || value === null || value === undefined) return false;
  if (typeof value !== 'object') return false;

  if (Array.isArray(value)) {
    return value.some((item) => containsUnsafeKey(item, depth + 1));
  }

  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || PROTOTYPE_POLLUTION_KEYS.has(key)) {
      return true;
    }
    if (containsUnsafeKey(value[key], depth + 1)) {
      return true;
    }
  }
  return false;
};

/**
 * Reject MongoDB $ operator injection and prototype-pollution keys in body, query, and params.
 */
export const sanitizeRequest = (req, res, next) => {
  if (
    containsUnsafeKey(req.body) ||
    containsUnsafeKey(req.query) ||
    containsUnsafeKey(req.params)
  ) {
    const error = new Error(
      'Invalid request keys: MongoDB operators and prototype keys are prohibited'
    );
    error.statusCode = 400;
    return next(error);
  }
  next();
};

/**
 * Create a lightweight in-memory rate limiter for public authentication endpoints.
 */
export const createAuthRateLimiter = ({
  windowMs = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max =
    Number(process.env.AUTH_RATE_LIMIT_MAX) ||
    (process.env.NODE_ENV === 'production' ? 20 : 100),
} = {}) => {
  const hits = new Map();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(key);
      }
    }
  }, Math.max(60_000, windowMs));

  if (typeof cleanupTimer.unref === 'function') {
    cleanupTimer.unref();
  }

  return (req, res, next) => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${clientIp}:${req.baseUrl}${req.path}`;
    const now = Date.now();

    let record = hits.get(key);
    if (!record || now >= record.resetAt) {
      record = { count: 0, resetAt: now + windowMs };
      hits.set(key, record);
    }

    record.count += 1;
    const remaining = Math.max(0, max - record.count);

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (record.count > max) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((record.resetAt - now) / 1000)
      );
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({
        success: false,
        message: 'Too many authentication attempts. Please try again later.',
      });
    }

    next();
  };
};
