import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { IconButton } from './IconButton';

const SIZE_CLASSES = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer = null,
  size = 'md',
  closeOnOverlay = true,
  className = '',
}) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-brand-ink/40 backdrop-blur-[1px]"
      role="presentation"
      onClick={() => {
        if (closeOnOverlay && onClose) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? 'cf-modal-title' : undefined}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'w-full min-w-0 max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] flex flex-col bg-brand-card rounded-card border border-brand-border shadow-elevated overflow-hidden',
          SIZE_CLASSES[size] || SIZE_CLASSES.md,
          className
        )}
      >
        {(title || onClose) && (
          <div className="shrink-0 flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-brand-border">
            <div className="space-y-1 min-w-0 flex-1">
              {title && (
                <h2
                  id="cf-modal-title"
                  className="font-display text-base sm:text-lg font-bold text-brand-ink break-words"
                >
                  {title}
                </h2>
              )}
              {description && (
                <p className="text-xs text-brand-muted break-words">{description}</p>
              )}
            </div>
            {onClose && (
              <IconButton
                icon={<X className="h-4 w-4" aria-hidden="true" />}
                label="Close dialog"
                onClick={onClose}
                size="sm"
                className="shrink-0"
              />
            )}
          </div>
        )}
        <div className="p-4 sm:p-5 flex-1 min-h-0 overflow-y-auto overflow-x-hidden cf-scrollbar">
          {children}
        </div>
        {footer && (
          <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-brand-bg border-t border-brand-border flex items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
}
