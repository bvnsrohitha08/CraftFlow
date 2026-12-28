import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { fetchProtectedImageBlobUrl } from '../../services/orderService';
import { cn } from '../../utils/cn';

/**
 * Securely loads an authenticated backend image endpoint via Bearer JWT
 * and renders a graceful fallback when loading fails.
 */
export function ProtectedOrderImage({
  src,
  alt = 'Reference picture',
  className = '',
  fallbackClassName = '',
  onClick,
}) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    if (!src) {
      setBlobUrl(null);
      setStatus('error');
      return undefined;
    }

    const controller = new AbortController();
    let activeObjectUrl = null;
    setStatus('loading');
    setBlobUrl(null);

    fetchProtectedImageBlobUrl(src, controller.signal)
      .then((objectUrl) => {
        activeObjectUrl = objectUrl;
        setBlobUrl(objectUrl);
        setStatus('loaded');
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || err?.name === 'CanceledError') return;
        setStatus('error');
      });

    return () => {
      controller.abort();
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
      }
    };
  }, [src]);

  if (status === 'loading') {
    return (
      <div
        className={cn(
          'animate-pulse bg-brand-mint/45 flex items-center justify-center text-xs text-brand-secondary',
          className
        )}
        aria-label="Loading reference picture"
      />
    );
  }

  if (status === 'error' || !blobUrl) {
    return (
      <div
        className={cn(
          'bg-[#EEF4F2] border border-brand-border flex flex-col items-center justify-center gap-1.5 text-center p-2 text-brand-secondary',
          className,
          fallbackClassName
        )}
        role="img"
        aria-label={`${alt} (unavailable)`}
      >
        <ImageOff className="h-5 w-5 text-brand-coral-text opacity-80" />
        <span className="text-[11px] font-medium leading-tight">Unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      onClick={onClick}
      className={cn('object-cover', className)}
      loading="lazy"
    />
  );
}
