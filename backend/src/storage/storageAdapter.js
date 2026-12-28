import { storageAdapter as localStorageAdapter } from './localStorageAdapter.js';
import { gridfsStorageAdapter } from './gridfsStorageAdapter.js';

export const SUPPORTED_STORAGE_DRIVERS = ['local', 'gridfs'];

/**
 * Resolve active storage driver from STORAGE_DRIVER env var.
 * Defaults to 'gridfs' in production (persistent on Render + Atlas) and 'local' in development/test.
 */
export const getActiveStorageDriver = () => {
  const configured = String(process.env.STORAGE_DRIVER || '').trim().toLowerCase();
  if (configured) {
    if (!SUPPORTED_STORAGE_DRIVERS.includes(configured)) {
      throw new Error(
        `Invalid STORAGE_DRIVER "${configured}". Supported values: ${SUPPORTED_STORAGE_DRIVERS.join(', ')}`
      );
    }
    return configured;
  }

  return process.env.NODE_ENV === 'production' ? 'gridfs' : 'local';
};

const resolveAdapterForDriver = (driverName) => {
  const resolved = String(driverName || getActiveStorageDriver()).trim().toLowerCase();
  if (resolved === 'gridfs') return gridfsStorageAdapter;
  if (resolved === 'local') return localStorageAdapter;
  throw new Error(`Unsupported storage driver "${resolved}"`);
};

/**
 * Unified storage router supporting both local disk (development) and MongoDB GridFS (deployed/persistent).
 * Reads and deletes dispatch per-record using the stored `storageDriver` so mixed records remain compatible.
 */
export const storageAdapter = {
  get driverName() {
    return getActiveStorageDriver();
  },

  async saveReferenceImage(params) {
    const adapter = resolveAdapterForDriver(getActiveStorageDriver());
    return adapter.saveReferenceImage(params);
  },

  async readFileBuffer(storageKey, storageDriver = null) {
    const adapter = resolveAdapterForDriver(storageDriver || getActiveStorageDriver());
    return adapter.readFileBuffer(storageKey);
  },

  async deleteFile(storageKey, storageDriver = null) {
    if (!storageKey) return;
    const adapter = resolveAdapterForDriver(storageDriver || getActiveStorageDriver());
    return adapter.deleteFile(storageKey);
  },

  async deleteFilesBestEffort(entries = []) {
    if (!Array.isArray(entries) || entries.length === 0) return;
    await Promise.allSettled(
      entries
        .filter(Boolean)
        .map((entry) => {
          if (typeof entry === 'string') {
            return this.deleteFile(entry);
          }
          return this.deleteFile(entry.storageKey, entry.storageDriver);
        })
    );
  },
};
