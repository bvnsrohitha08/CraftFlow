import { useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, Image as ImageIcon, Trash2 } from 'lucide-react';
import { formatFileSize } from '../../services/orderService';
import { formatDate } from '../../utils/formatters';
import { Button, Modal } from '../ui';
import { ProtectedOrderImage } from './ProtectedOrderImage';
import { cn } from '../../utils/cn';

/**
 * Responsive gallery for viewing, enlarging, and optionally removing persisted order/item reference pictures.
 */
export function ReferenceImageGallery({
  images = [],
  emptyText = 'No reference pictures attached.',
  canRemove = false,
  isRemovingId = null,
  onRequestRemove,
  compact = false,
}) {
  const [activeIndex, setActiveIndex] = useState(null);

  if (!Array.isArray(images) || images.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-brand-border bg-brand-bg/50 px-4 py-3 text-xs text-brand-secondary flex items-center gap-2">
        <ImageIcon className="h-4 w-4 shrink-0 opacity-70" />
        <span>{emptyText}</span>
      </div>
    );
  }

  const activeImage =
    activeIndex !== null && activeIndex >= 0 && activeIndex < images.length
      ? images[activeIndex]
      : null;

  return (
    <>
      <div
        className={cn(
          'grid gap-3',
          compact
            ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
        )}
      >
        {images.map((img, index) => (
          <div
            key={img.id}
            className="group rounded-xl border border-brand-border bg-brand-card overflow-hidden flex flex-col shadow-xs"
          >
            <div className="relative aspect-square bg-brand-bg overflow-hidden">
              <ProtectedOrderImage
                src={img.url}
                alt={img.caption || img.originalFilename}
                onClick={() => setActiveIndex(index)}
                className="h-full w-full cursor-pointer transition-transform duration-200 group-hover:scale-[1.03]"
              />
              <button
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-label={`View full-size ${img.caption || img.originalFilename}`}
                className="absolute top-2 right-2 h-7 w-7 rounded-full bg-white/90 text-brand-primary shadow-sm opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity flex items-center justify-center hover:bg-white"
              >
                <Expand className="h-3.5 w-3.5" />
              </button>
              {canRemove && (
                <button
                  type="button"
                  disabled={isRemovingId === img.id}
                  onClick={() => onRequestRemove?.(img)}
                  aria-label={`Remove ${img.originalFilename}`}
                  className="absolute bottom-2 right-2 h-7 w-7 rounded-full bg-white/90 text-brand-coral-text shadow-sm opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity flex items-center justify-center hover:bg-brand-coral-bg disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="p-2.5 space-y-0.5 bg-white">
              <p className="text-xs font-medium text-brand-primary truncate">
                {img.caption || img.originalFilename}
              </p>
              <p className="text-[11px] text-brand-secondary truncate">
                {formatFileSize(img.sizeBytes)}
                {img.uploadedAt ? ` • ${formatDate(img.uploadedAt)}` : ''}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Lightbox Modal */}
      <Modal
        isOpen={Boolean(activeImage)}
        onClose={() => setActiveIndex(null)}
        title={activeImage?.caption || activeImage?.originalFilename || 'Reference Picture'}
        size="lg"
      >
        {activeImage && (
          <div className="space-y-4">
            <div className="relative rounded-xl overflow-hidden bg-brand-bg border border-brand-border flex items-center justify-center min-h-[260px] max-h-[65vh]">
              <ProtectedOrderImage
                src={activeImage.url}
                alt={activeImage.caption || activeImage.originalFilename}
                className="max-h-[62vh] w-auto object-contain"
              />

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((prev) => (prev - 1 + images.length) % images.length)
                    }
                    aria-label="Previous picture"
                    className="absolute left-3 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-white/90 border border-brand-border text-brand-primary shadow-sm flex items-center justify-center hover:bg-white"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveIndex((prev) => (prev + 1) % images.length)}
                    aria-label="Next picture"
                    className="absolute right-3 top-1/2 -translate-y-1/2 h-9 w-9 rounded-full bg-white/90 border border-brand-border text-brand-primary shadow-sm flex items-center justify-center hover:bg-white"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-brand-secondary">
              <div>
                <p className="font-medium text-brand-primary">{activeImage.originalFilename}</p>
                {activeImage.caption && <p className="mt-0.5">{activeImage.caption}</p>}
              </div>
              <div className="flex items-center gap-3">
                <span>
                  {formatFileSize(activeImage.sizeBytes)} •{' '}
                  {activeIndex + 1} of {images.length}
                </span>
                {canRemove && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      const img = activeImage;
                      setActiveIndex(null);
                      onRequestRemove?.(img);
                    }}
                  >
                    Remove Image
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
