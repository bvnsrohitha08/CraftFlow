import crypto from 'node:crypto';
import mongoose from 'mongoose';

const GRIDFS_BUCKET_NAME = 'referenceImages';

const getGridFSBucket = () => {
  const db = mongoose.connection?.db;
  if (!db || mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB connection is not ready for GridFS storage');
  }
  return new mongoose.mongo.GridFSBucket(db, {
    bucketName: GRIDFS_BUCKET_NAME,
  });
};

const isGridFSNotFoundError = (error) => {
  if (!error) return false;
  const msg = String(error.message || '');
  return (
    error.code === 'ENOENT' ||
    msg.includes('FileNotFound') ||
    msg.toLowerCase().includes('file not found')
  );
};

/**
 * Persistent MongoDB GridFS storage adapter for deployed environments (e.g. Render + Atlas).
 * Stores validated reference image binaries inside the `referenceImages` GridFS bucket.
 */
export const gridfsStorageAdapter = {
  driverName: 'gridfs',

  /**
   * Persist a validated binary file buffer into GridFS with owner-scoped metadata.
   */
  async saveReferenceImage({ ownerId, buffer, ext, mimeType = '' }) {
    const safeOwnerSegment = String(ownerId).replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeOwnerSegment) {
      throw new Error('Invalid owner scope for file storage');
    }

    const safeExt = String(ext || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (!safeExt) {
      throw new Error('Invalid file extension for storage');
    }

    const bucket = getGridFSBucket();
    const fileId = crypto.randomUUID();
    const filename = `reference-images/${safeOwnerSegment}/${fileId}.${safeExt}`;

    const uploadStream = bucket.openUploadStream(filename, {
      metadata: {
        ownerId: safeOwnerSegment,
        ext: safeExt,
        ...(mimeType ? { contentType: mimeType } : {}),
      },
    });

    await new Promise((resolve, reject) => {
      uploadStream.on('error', reject);
      uploadStream.on('finish', resolve);
      uploadStream.end(buffer);
    });

    return {
      storageDriver: 'gridfs',
      storageKey: uploadStream.id.toString(),
      sizeBytes: buffer.length,
    };
  },

  /**
   * Read an existing stored GridFS file by ObjectId string into a Buffer.
   */
  async readFileBuffer(storageKey) {
    if (!storageKey || !mongoose.Types.ObjectId.isValid(String(storageKey))) {
      const err = new Error('Stored reference image file could not be found');
      err.code = 'ENOENT';
      throw err;
    }

    const bucket = getGridFSBucket();
    const objectId = new mongoose.Types.ObjectId(String(storageKey));

    return new Promise((resolve, reject) => {
      const chunks = [];
      const downloadStream = bucket.openDownloadStream(objectId);

      downloadStream.on('data', (chunk) => chunks.push(chunk));
      downloadStream.on('error', (error) => {
        if (isGridFSNotFoundError(error)) {
          const notFound = new Error('Stored reference image file could not be found');
          notFound.code = 'ENOENT';
          return reject(notFound);
        }
        return reject(error);
      });
      downloadStream.on('end', () => resolve(Buffer.concat(chunks)));
    });
  },

  /**
   * Remove a single GridFS file; ignore missing files if already cleaned up.
   */
  async deleteFile(storageKey) {
    if (!storageKey || !mongoose.Types.ObjectId.isValid(String(storageKey))) {
      return;
    }

    const bucket = getGridFSBucket();
    const objectId = new mongoose.Types.ObjectId(String(storageKey));

    try {
      await bucket.delete(objectId);
    } catch (error) {
      if (!isGridFSNotFoundError(error)) {
        throw error;
      }
    }
  },

  /**
   * Best-effort cleanup of a list of GridFS storage keys on rollback or order deletion.
   */
  async deleteFilesBestEffort(storageKeys = []) {
    if (!Array.isArray(storageKeys) || storageKeys.length === 0) return;
    await Promise.allSettled(
      storageKeys.filter(Boolean).map((key) => this.deleteFile(key))
    );
  },
};
