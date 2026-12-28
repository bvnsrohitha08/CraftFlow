import { useId, useRef, useState } from 'react';
import { Expand, ImagePlus, Trash2, UploadCloud } from 'lucide-react';
import {
  formatFileSize,
  MAX_ORDER_REFERENCE_IMAGES,
  validateImageFilesForSelection,
} from '../../services/orderService';
import { Modal, ProgressBar } from '../ui';
import { cn } from '../../utils/cn';

/**
 * Create a unique local ID for pending reference image selections.
 */
const createLocalImageId = () =>
  `ref-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/**
 * Reusable drag-and-drop & file picker for optional multiple reference pictures.
 */
export function ReferenceImageUploader({
  title = 'Reference Pictures',
  description = 'Optional customer inspiration photos from WhatsApp, Instagram, or sketches.',
  images = [],
  existingCount = 0,
  maxImages = MAX_ORDER_REFERENCE_IMAGES,
  onChange,
  disabled = false,
  isUploading = false,
  uploadProgress = 0,
  compact = false,
}) {
  const inputId = useId();
  const fileInputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [validationMessages, setValidationMessages] = useState([]);
  const [previewEntry, setPreviewEntry] = useState(null);

  const totalCount = existingCount + images.length;
  const isAtCapacity = totalCount >= maxImages;

  const processSelectedFiles = (fileList) => {
    if (disabled || isUploading || !fileList?.length) return;

    const { acceptedFiles, rejectedReasons } = validateImageFilesForSelection(fileList, {
      existingCount: totalCount,
      maxCount: maxImages,
    });

    setValidationMessages(rejectedReasons);

    if (acceptedFiles.length > 0 && typeof onChange === 'function') {
      const nextEntries = acceptedFiles.map((file) => ({
        tempId: createLocalImageId(),
        file,
        previewUrl: URL.createObjectURL(file),
        caption: '',
      }));
      onChange([...images, ...nextEntries]);
    }
  };

  const handleFileInputChange = (event) => {
    processSelectedFiles(event.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    processSelectedFiles(event.dataTransfer?.files);
  };

  const handleRemove = (tempId) => {
    const target = images.find((entry) => entry.tempId === tempId);
    if (target?.previewUrl) {
      URL.revokeObjectURL(target.previewUrl);
    }
    setValidationMessages([]);
    onChange?.(images.filter((entry) => entry.tempId !== tempId));
  };

  const handleCaptionChange = (tempId, caption) => {
    onChange?.(
      images.map((entry) =>
        entry.tempId === tempId ? { ...entry, caption: caption.slice(0, 240) } : entry
      )
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className={cn('font-semibold text-brand-primary', compact ? 'text-xs' : 'text-sm')}>
            {title}
          </p>
          {description && (
            <p className="text-xs text-brand-secondary mt-0.5">{description}</p>
          )}
        </div>
        <span
          className={cn(
            'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium border',
            isAtCapacity
              ? 'bg-brand-coral-bg text-brand-coral-text border-[#F5C4B6]'
              : 'bg-brand-mint/55 text-brand-teal-hover border-[#B9DED6]'
          )}
        >
          {totalCount} / {maxImages} images
        </span>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !isAtCapacity) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'rounded-xl border-2 border-dashed transition-colors text-center',
          compact ? 'px-4 py-3.5' : 'px-5 py-5',
          isDragging
            ? 'border-brand-teal bg-brand-mint/35'
            : 'border-brand-border bg-brand-bg/55 hover:border-brand-teal/60',
          (disabled || isAtCapacity) && 'opacity-60 cursor-not-allowed'
        )}
      >
        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          onChange={handleFileInputChange}
          disabled={disabled || isUploading || isAtCapacity}
          className="sr-only"
        />

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <div className="h-10 w-10 rounded-full bg-brand-teal-light text-brand-teal flex items-center justify-center shrink-0">
            <UploadCloud className="h-5 w-5" />
          </div>
          <div className="text-left sm:text-left text-center">
            <label
              htmlFor={inputId}
              className={cn(
                'inline-flex items-center gap-1.5 text-sm font-semibold text-brand-teal hover:text-brand-teal-hover',
                disabled || isAtCapacity ? 'cursor-not-allowed' : 'cursor-pointer'
              )}
            >
              <ImagePlus className="h-4 w-4" />
              <span>{isAtCapacity ? 'Image limit reached' : 'Choose pictures or drag & drop'}</span>
            </label>
            <p className="text-[11px] text-brand-secondary mt-0.5">
              JPG, PNG, or WEBP • Max 5 MB per image • Optional (up to {maxImages})
            </p>
          </div>
        </div>
      </div>

      {/* Validation errors */}
      {validationMessages.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-[#F4C2BD] bg-semantic-error-bg px-3.5 py-2.5 text-xs text-semantic-error space-y-1"
        >
          {validationMessages.map((msg, i) => (
            <p key={i}>{msg}</p>
          ))}
        </div>
      )}

      {/* Upload progress */}
      {isUploading && (
        <div className="rounded-xl border border-brand-border bg-brand-card px-3.5 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-brand-primary">
            <span>Uploading reference pictures...</span>
            <span>{uploadProgress}%</span>
          </div>
          <ProgressBar value={uploadProgress} max={100} size="sm" tone="teal" />
        </div>
      )}

      {/* Selected thumbnails + captions */}
      {images.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {images.map((entry) => (
            <div
              key={entry.tempId}
              className="rounded-xl border border-brand-border bg-brand-card p-2.5 flex gap-3 items-start shadow-xs"
            >
              <button
                type="button"
                onClick={() => setPreviewEntry(entry)}
                className="relative group h-16 w-16 rounded-lg overflow-hidden border border-brand-border shrink-0 bg-brand-bg focus:outline-none focus:ring-2 focus:ring-brand-teal"
                title="Preview full image"
              >
                <img
                  src={entry.previewUrl}
                  alt={entry.caption || entry.file.name}
                  className="h-full w-full object-cover"
                />
                <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                  <Expand className="h-4 w-4" />
                </span>
              </button>

              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-brand-primary truncate">
                      {entry.file.name}
                    </p>
                    <p className="text-[11px] text-brand-secondary">
                      {formatFileSize(entry.file.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(entry.tempId)}
                    disabled={disabled || isUploading}
                    aria-label={`Remove ${entry.file.name}`}
                    className="p-1 rounded-lg text-brand-secondary hover:text-brand-coral-text hover:bg-brand-coral-bg transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <input
                  type="text"
                  value={entry.caption}
                  disabled={disabled || isUploading}
                  onChange={(e) => handleCaptionChange(entry.tempId, e.target.value)}
                  placeholder="Optional design note..."
                  maxLength={240}
                  className="w-full rounded-lg border border-brand-border bg-brand-bg/50 px-2.5 py-1 text-xs text-brand-primary placeholder:text-brand-secondary/75 focus:outline-none focus:ring-2 focus:ring-brand-teal/40 focus:border-brand-teal"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full-size preview modal for newly selected images */}
      <Modal
        isOpen={Boolean(previewEntry)}
        onClose={() => setPreviewEntry(null)}
        title={previewEntry?.caption || previewEntry?.file?.name || 'Image Preview'}
        size="lg"
      >
        {previewEntry && (
          <div className="space-y-3">
            <div className="rounded-xl overflow-hidden bg-brand-bg border border-brand-border flex items-center justify-center max-h-[65vh]">
              <img
                src={previewEntry.previewUrl}
                alt={previewEntry.caption || previewEntry.file.name}
                className="max-h-[62vh] w-auto object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-secondary">
              <span>{previewEntry.file.name}</span>
              <span>{formatFileSize(previewEntry.file.size)}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
