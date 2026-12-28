import { DEFAULT_DEADLINE_TIMEZONE } from '../utils/deadline.js';

const WEAK_SECRET_VALUES = new Set([
  'your_jwt_secret',
  'changeme',
  'secret',
  'jwt_secret',
  'default',
  '123456',
]);

/**
 * Parse comma-separated CORS_ORIGIN allowlist into normalized origin strings.
 */
export const parseCorsAllowlist = (raw = process.env.CORS_ORIGIN) => {
  if (!raw || typeof raw !== 'string' || !raw.trim()) {
    return null;
  }
  const origins = raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : null;
};

/**
 * Validate critical runtime environment configuration at server startup.
 */
export const validateEnv = () => {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const jwtSecret = process.env.JWT_SECRET;

  if (!jwtSecret || typeof jwtSecret !== 'string' || !jwtSecret.trim()) {
    throw new Error('JWT_SECRET environment variable is required');
  }

  if (nodeEnv === 'production') {
    if (!process.env.MONGO_URI || !String(process.env.MONGO_URI).trim()) {
      throw new Error('MONGO_URI environment variable is required in production');
    }
    if (
      jwtSecret.trim().length < 16 ||
      WEAK_SECRET_VALUES.has(jwtSecret.trim().toLowerCase())
    ) {
      throw new Error(
        'JWT_SECRET must be a strong non-placeholder secret (at least 16 characters) in production'
      );
    }
    if (!parseCorsAllowlist()) {
      console.warn(
        'Security Warning: CORS_ORIGIN is not configured in production; explicit origin allowlist is recommended.'
      );
    }
  }

  const timeZone = process.env.CRAFTFLOW_TIMEZONE || DEFAULT_DEADLINE_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date());
  } catch {
    throw new Error(`Invalid CRAFTFLOW_TIMEZONE "${timeZone}"`);
  }

  const rawStorageDriver = String(process.env.STORAGE_DRIVER || '').trim().toLowerCase();
  if (rawStorageDriver && rawStorageDriver !== 'local' && rawStorageDriver !== 'gridfs') {
    throw new Error(`Invalid STORAGE_DRIVER "${rawStorageDriver}" (expected "local" or "gridfs")`);
  }

  return {
    nodeEnv,
    timeZone,
    corsAllowlist: parseCorsAllowlist(),
    storageDriver: rawStorageDriver || (nodeEnv === 'production' ? 'gridfs' : 'local'),
  };
};
