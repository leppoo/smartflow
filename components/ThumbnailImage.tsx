import React, { useEffect, useState } from 'react';
import { getThumbnail, putThumbnail } from '../utils/db';
import { readFile } from '../utils/fsa';
import { useFolder } from './FolderContext';

interface Props {
  receiptId: string;
  // On-disk filename inside the user's receipts folder — used only for
  // regeneration when the thumbnail isn't cached.
  diskName: string;
  mimeType: string;
  alt: string;
  className?: string;
}

// Primary path: read the cached JPEG thumbnail from IndexedDB. These are
// written at upload time, so for any receipt added in this browser they'll
// be present and the folder permission isn't needed for list rendering.
// Fallback: regenerate by reading the original file from the user's folder.
// That path requires folder permission — if not granted, we just show the
// placeholder; the viewer prompts for permission on open and the next render
// will have a cached thumb.
export const ThumbnailImage: React.FC<Props> = ({ receiptId, diskName, mimeType, alt, className }) => {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const folder = useFolder();

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    setFailed(false);
    setUrl(null);

    (async () => {
      try {
        let thumb = await getThumbnail(receiptId);
        if (!thumb && folder.handle && folder.status === 'ready') {
          const original = await readFile(folder.handle, diskName);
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
  }, [receiptId, diskName, folder.handle, folder.status]);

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
