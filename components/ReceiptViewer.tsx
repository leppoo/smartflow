import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { FinancialPayment, FinancialReceipt } from '../types';
import { formatReceiptSize, readReceipt } from '../utils/receipts';
import { Modal } from './Modal';
import { useFolder } from './FolderContext';

// Set the worker once for the lifetime of this module. Bundled locally by
// Vite via ?url — never a CDN — so it works offline after first load.
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface Props {
  open: boolean;
  onClose: () => void;
  receipt: FinancialReceipt | null;
  payments: FinancialPayment[];
  onDelete: (receiptId: string) => void;
}

const ZOOM_STEP = 0.25;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

// Memoize once at module scope so every render passes the exact same object
// reference to <Document options={...}>. react-pdf re-opens the document
// whenever `options` fails reference equality, which was part of the flicker.
const PDF_OPTIONS = {} as const;

export const ReceiptViewer: React.FC<Props> = ({ open, onClose, receipt, payments, onDelete }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [zoom, setZoom] = useState<number>(1);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  const folder = useFolder();

  // Loader: fetch the blob from IDB once per (open, receipt id) and give
  // <Document> a string URL rather than the Blob itself. react-pdf's
  // internal diff on `file` is conservative with Blobs even when the
  // reference is stable — StrictMode double-mount could make it reopen the
  // document and re-render the page, which read as a visible "on and off"
  // blink. A string URL compares as a primitive and is trivially stable.
  //
  // The URL is tied to the loader's lifetime: the SAME cleanup function
  // that cancels the fetch also revokes the URL, so there's no race where
  // the URL vanishes before the PDF finishes rendering.
  useEffect(() => {
    if (!open || !receipt) {
      setBlobUrl(null);
      setLoadError(null);
      setNumPages(0);
      setPageNumber(1);
      setZoom(1);
      setConfirmDelete(false);
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;
    (async () => {
      try {
        const ok = await folder.ensureReady();
        if (!ok) {
          if (cancelled) return;
          setLoadError(
            folder.status === 'unsupported'
              ? 'Your browser cannot read receipts stored in a folder. Use Chrome, Edge, or Opera on desktop.'
              : 'Access to your receipts folder was not granted. Click View again to retry.',
          );
          return;
        }
        if (!receipt) return;
        const handle = folder.handle;
        if (!handle) return;
        const blob = await readReceipt(receipt, handle);
        if (cancelled) return;
        if (!blob) {
          setLoadError(`"${receipt.fileName}" is not in the receipts folder anymore. It may have been moved or renamed in Explorer. Re-upload to restore.`);
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : 'Could not open receipt.');
      }
    })();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
    // Primitive id in deps — avoids re-firing when the parent recreates
    // `receipt` via .find() on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, receipt?.id]);

  const referencingCount = useMemo(() => {
    if (!receipt) return 0;
    return payments.filter(p => p.receiptId === receipt.id).length;
    // Same reasoning as the loader effect: receipt is a fresh object each
    // render, so compare by id to avoid recomputing on every parent render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt?.id, payments]);

  const handleDownload = () => {
    if (!blobUrl || !activeReceipt) return;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = activeReceipt.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Remember the last non-null receipt so the Modal doesn't unmount on a
  // single-render blip where the parent's `receipt` prop goes null while
  // `open` is still true. Without this, the viewer tears down and rebuilds
  // (new 300ms animation, fresh IDB fetch, fresh PDF load) each time —
  // which looks exactly like a 1–2 second on/off flicker.
  const lastSeen = useRef<FinancialReceipt | null>(null);
  if (receipt) lastSeen.current = receipt;
  const activeReceipt = receipt ?? lastSeen.current;

  const handleDelete = () => {
    if (!activeReceipt) return;
    onDelete(activeReceipt.id);
    onClose();
  };

  if (!open) return null;

  const isPdf = activeReceipt?.mimeType === 'application/pdf';
  const isImage = activeReceipt?.mimeType.startsWith('image/') ?? false;

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={activeReceipt?.fileName ?? 'Receipt'}
      subtitle={activeReceipt ? `${mimeTag(activeReceipt.mimeType)} · ${formatReceiptSize(activeReceipt.size)}` : ''}
    >
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 border-b border-primary-100 bg-primary-50/40">
        <div className="flex items-center gap-2">
          {isPdf && numPages > 0 && (
            <>
              <button
                onClick={() => setPageNumber(p => Math.max(1, p - 1))}
                disabled={pageNumber <= 1}
                className="p-2 rounded-lg border border-primary-200 bg-white text-primary-700 hover:bg-primary-50 min-h-9 min-w-9 flex items-center justify-center disabled:opacity-40"
                aria-label="Previous page"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
              </button>
              <span className="text-sm font-bold text-primary-700 tabular-nums min-w-[6rem] text-center">
                Page {pageNumber} of {numPages}
              </span>
              <button
                onClick={() => setPageNumber(p => Math.min(numPages, p + 1))}
                disabled={pageNumber >= numPages}
                className="p-2 rounded-lg border border-primary-200 bg-white text-primary-700 hover:bg-primary-50 min-h-9 min-w-9 flex items-center justify-center disabled:opacity-40"
                aria-label="Next page"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1 bg-white rounded-lg border border-primary-200 p-1">
            <button
              onClick={() => setZoom(z => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))}
              className="p-1.5 rounded text-primary-700 hover:bg-primary-50 min-h-9 min-w-9 flex items-center justify-center"
              aria-label="Zoom out"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeWidth="2" d="M6 12h12" /></svg>
            </button>
            <span className="text-xs font-bold text-primary-700 tabular-nums min-w-[3rem] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={() => setZoom(z => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))}
              className="p-1.5 rounded text-primary-700 hover:bg-primary-50 min-h-9 min-w-9 flex items-center justify-center"
              aria-label="Zoom in"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v12M6 12h12" /></svg>
            </button>
          </div>
          <button
            onClick={handleDownload}
            disabled={!blobUrl}
            className="px-3 py-2 rounded-lg border border-primary-200 bg-white text-primary-700 text-xs font-bold hover:bg-primary-50 disabled:opacity-40 min-h-9 inline-flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" /></svg>
            Download
          </button>
          <button
            onClick={() => setConfirmDelete(true)}
            className="px-3 py-2 rounded-lg border border-red-200 bg-white text-red-600 text-xs font-bold hover:bg-red-50 min-h-9 inline-flex items-center gap-1.5"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
            Delete
          </button>
        </div>
      </div>

      {/* Viewer area */}
      <div className="p-4 sm:p-6 bg-primary-50/40 flex items-start justify-center overflow-auto" style={{ minHeight: '20rem' }}>
        {loadError && (
          <p className="text-sm text-red-600 font-medium text-center py-12">{loadError}</p>
        )}
        {!loadError && !blobUrl && (
          <p className="text-sm text-primary-400 py-12">Loading…</p>
        )}
        {!loadError && blobUrl && isPdf && (
          <Document
            file={blobUrl}
            options={PDF_OPTIONS}
            onLoadSuccess={({ numPages: n }) => setNumPages(n)}
            onLoadError={e => setLoadError(e.message)}
            loading={<p className="text-sm text-primary-400 py-12">Rendering PDF…</p>}
          >
            <Page
              pageNumber={pageNumber}
              scale={zoom}
              renderTextLayer={false}
              renderAnnotationLayer={false}
              className="shadow-lg rounded-lg overflow-hidden"
            />
          </Document>
        )}
        {!loadError && blobUrl && isImage && (
          <img
            src={blobUrl}
            alt={activeReceipt?.fileName ?? ''}
            className="max-w-full rounded-lg shadow-lg"
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top center', touchAction: 'pinch-zoom' }}
          />
        )}
      </div>

      {/* Delete confirmation */}
      {confirmDelete && (
        <div className="p-6 bg-red-50 border-t border-red-100 space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-bold text-red-800">Delete this receipt?</p>
            {referencingCount > 0 ? (
              <p className="text-xs text-red-700">
                {referencingCount} payment{referencingCount !== 1 ? 's' : ''} currently link to this file.
                Deleting it will mark {referencingCount === 1 ? 'that payment' : 'those payments'} as
                <span className="font-bold"> Paid, receipt missing</span>. The payment history itself is kept.
              </p>
            ) : (
              <p className="text-xs text-red-700">The file is not referenced by any payment and will be removed from browser storage.</p>
            )}
          </div>
          <div className="flex justify-end gap-3">
            <button
              onClick={() => setConfirmDelete(false)}
              className="px-4 py-2 rounded-lg bg-white border border-primary-200 text-primary-700 text-sm font-bold hover:bg-primary-50 min-h-11"
            >
              Cancel
            </button>
            <button
              onClick={handleDelete}
              className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-bold hover:bg-red-700 min-h-11"
            >
              Delete receipt
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
};

function mimeTag(mime: string): string {
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'image/png') return 'PNG';
  if (mime === 'image/jpeg') return 'JPG';
  return 'FILE';
}

export default ReceiptViewer;
