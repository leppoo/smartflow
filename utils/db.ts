// Browser-only. Receipt and thumbnail blobs live here so they never touch
// localStorage (base64 would blow past the 5MB quota and be slow to parse).

const DB_NAME = 'smartflow_blobs';
const DB_VERSION = 1;
const RECEIPTS = 'receipts';
const THUMBNAILS = 'thumbnails';

let cached: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (cached) return cached;
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available in this environment.'));
  }
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RECEIPTS)) db.createObjectStore(RECEIPTS);
      if (!db.objectStoreNames.contains(THUMBNAILS)) db.createObjectStore(THUMBNAILS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked by another connection'));
  });
  cached = promise;
  // Release the cached rejection so the next caller can retry a fresh open
  // (iOS Safari in private mode sometimes fails the first open and succeeds later).
  promise.catch(() => { cached = null; });
  return promise;
}

function request<T>(
  storeName: string,
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest,
): Promise<T> {
  return openDb().then(db => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const req = op(tx.objectStore(storeName));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  }));
}

export const putReceipt = (id: string, blob: Blob): Promise<void> =>
  request<unknown>(RECEIPTS, 'readwrite', s => s.put(blob, id)).then(() => undefined);

export const getReceipt = (id: string): Promise<Blob | null> =>
  request<Blob | undefined>(RECEIPTS, 'readonly', s => s.get(id)).then(v => v ?? null);

export const deleteReceipt = (id: string): Promise<void> =>
  request<unknown>(RECEIPTS, 'readwrite', s => s.delete(id)).then(() => undefined);

export const putThumbnail = (id: string, blob: Blob): Promise<void> =>
  request<unknown>(THUMBNAILS, 'readwrite', s => s.put(blob, id)).then(() => undefined);

export const getThumbnail = (id: string): Promise<Blob | null> =>
  request<Blob | undefined>(THUMBNAILS, 'readonly', s => s.get(id)).then(v => v ?? null);

export const deleteThumbnail = (id: string): Promise<void> =>
  request<unknown>(THUMBNAILS, 'readwrite', s => s.delete(id)).then(() => undefined);
