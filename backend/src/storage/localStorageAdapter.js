import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

/**
 * Resolve a relative storageKey safely inside UPLOADS_ROOT, rejecting traversal attempts.
 */
export const resolveSafeStoragePath = (storageKey) => {
  if (!storageKey || typeof storageKey !== 'string') {
    throw new Error('Invalid storage key');
  }

  const normalizedKey = storageKey.replace(/\\/g, '/').replace(/^\/+/, '');
  if (
    !normalizedKey ||
    normalizedKey.includes('..') ||
    path.isAbsolute(normalizedKey)
  ) {
    throw new Error('Unsafe storage key rejected');
  }

  const resolvedPath = path.resolve(UPLOADS_ROOT, normalizedKey);
  const rootWithSep = UPLOADS_ROOT.endsWith(path.sep)
    ? UPLOADS_ROOT
    : `${UPLOADS_ROOT}${path.sep}`;

  if (resolvedPath !== UPLOADS_ROOT && !resolvedPath.startsWith(rootWithSep)) {
    throw new Error('Storage path escapes allowed uploads directory');
  }

  return resolvedPath;
};

/**
 * Storage driver interface abstraction (currently local disk, replaceable with S3/GCS/Cloudinary).
 */
export const storageAdapter = {
  driverName: 'local',

  /**
   * Persist a validated binary file buffer under an owner-isolated UUID key.
   */
  async saveReferenceImage({ ownerId, buffer, ext }) {
    const safeOwnerSegment = String(ownerId).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeOwnerSegment) {
      throw new Error('Invalid owner scope for file storage');
    }

    const safeExt = String(ext || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (!safeExt) {
      throw new Error('Invalid file extension for storage');
    }

    const fileId = crypto.randomUUID();
    const storageKey = `reference-images/${safeOwnerSegment}/${fileId}.${safeExt}`;
    const absolutePath = resolveSafeStoragePath(storageKey);

    await fs.mkdir(path.dirname(absolutePath), { recursive: true });
    await fs.writeFile(absolutePath, buffer, { flag: 'wx' });

    return {
      storageDriver: 'local',
      storageKey,
      sizeBytes: buffer.length,
    };
  },

  /**
   * Read an existing stored file after enforcing owner/root containment.
   */
  async readFileBuffer(storageKey) {
    const absolutePath = resolveSafeStoragePath(storageKey);
    return fs.readFile(absolutePath);
  },

  /**
   * Remove a single stored file; ignore missing files if already cleaned up.
   */
  async deleteFile(storageKey) {
    if (!storageKey) return;
    try {
      const absolutePath = resolveSafeStoragePath(storageKey);
      await fs.unlink(absolutePath);
    } catch (error) {
      if (error && error.code !== 'ENOENT') {
        throw error;
      }
    }
  },

  /**
   * Best-effort cleanup of a list of storage keys on rollback or order deletion.
   */
  async deleteFilesBestEffort(storageKeys = []) {
    if (!Array.isArray(storageKeys) || storageKeys.length === 0) return;
    await Promise.allSettled(
      storageKeys.filter(Boolean).map((key) => this.deleteFile(key))
    );
  },
};
