import React, { useEffect, useState } from 'react';
import { getReceipt, getThumbnail, putThumbnail } from '../utils/db';

interface Props {
  receiptId: string;
  mimeType: string;
  alt: string;
  className?: string;
}

// Fetches a small JPEG thumbnail from IndexedDB and renders it. If the
// thumbnail isn't there (e.g. restored from backup, or an older receipt
// uploaded before thumbnails existed), regenerates from the original blob
// via utils/pdf.makeThumbnail and stores it back for next time.
export const ThumbnailImage: React.FC<Props> = ({ receiptId, mimeType, alt, className }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setFailed(false);
    setUrl(null);

    (async () => {
      try {
        let thumb = await getThumbnail(receiptId);
        if (!thumb) {
          const original = await getReceipt(receiptId);
          if (original) {
            const { makeThumbnail } = await import('../utils/pdf');
            thumb = await makeThumbnail(original);
            if (thumb) {
              putThumbnail(receiptId, thumb).catch(() => undefined);
            }
          }
        }
        if (cancelled) return;
        if (!thumb) {
          setFailed(true);
          return;
        }
        objectUrl = URL.createObjectURL(thumb);
        setUrl(objectUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [receiptId]);

  if (failed) {
    return (
      <div className={`flex items-center justify-center text-primary-300 ${className ?? ''}`}>
        <span className="text-[10px] font-black">{mimeType === 'application/pdf' ? 'PDF' : 'IMG'}</span>
      </div>
    );
  }

  if (!url) {
    return <div className={`bg-primary-100 animate-pulse ${className ?? ''}`} aria-hidden="true" />;
  }

  return <img src={url} alt={alt} className={`object-cover ${className ?? ''}`} loading="lazy" />;
};
