// pdfjs-dist is large (~300KB gz) and only needed for PDF previews and
// thumbnails. Load it dynamically on first use. The worker is bundled by
// Vite via `?url` so nothing is ever fetched from a CDN — this keeps the
// receipt viewer working offline after the first visit.

import type { PDFDocumentProxy } from 'pdfjs-dist';

type PdfjsModule = typeof import('pdfjs-dist');

let pdfjsPromise: Promise<PdfjsModule> | null = null;

export function loadPdfjs(): Promise<PdfjsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const [pdfjs, workerUrlMod] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
      return pdfjs;
    })();
    pdfjsPromise.catch(() => { pdfjsPromise = null; });
  }
  return pdfjsPromise;
}

export async function loadPdfDocument(source: Blob | Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfjs();
  const data = source instanceof Uint8Array ? source : new Uint8Array(await source.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  return task.promise;
}

export async function renderPdfPageToCanvas(
  pdfDoc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  targetWidth: number,
): Promise<void> {
  const page = await pdfDoc.getPage(pageNumber);
  const unscaled = page.getViewport({ scale: 1 });
  const scale = targetWidth / unscaled.width;
  const viewport = page.getViewport({ scale });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
}

// Returns a ~targetWidth JPEG (q 0.7, typically 10-20KB) for use in list
// thumbnails. Returns null on any failure — callers treat missing thumbs
// as "regenerate lazily on next render".
export async function makeThumbnail(file: Blob, targetWidth = 320): Promise<Blob | null> {
  try {
    if (file.type === 'application/pdf') {
      return await renderPdfThumbnail(file, targetWidth);
    }
    if (file.type.startsWith('image/')) {
      return await downscaleImage(file, targetWidth);
    }
  } catch (e) {
    console.warn('Failed to generate thumbnail', e);
  }
  return null;
}

async function renderPdfThumbnail(file: Blob, targetWidth: number): Promise<Blob | null> {
  const doc = await loadPdfDocument(file);
  try {
    const canvas = document.createElement('canvas');
    await renderPdfPageToCanvas(doc, 1, canvas, targetWidth);
    return await canvasToJpeg(canvas, 0.7);
  } finally {
    // Thumbnail docs are short-lived; cleanup drops rendering caches sooner
    // than GC would. Ignore failures.
    doc.cleanup().catch(() => undefined);
  }
}

async function downscaleImage(file: Blob, targetWidth: number): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, targetWidth / img.width);
    const w = Math.round(img.width * scale);
    const h = Math.round(img.height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    return await canvasToJpeg(canvas, 0.7);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image'));
    img.src = src;
  });
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(blob => resolve(blob), 'image/jpeg', quality));
}
