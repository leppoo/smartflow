// Browser-only IndexedDB state. Two stores:
//   `thumbnails` — small JPEG previews cached per receipt id. Regenerate-able.
//   `config`     — opaque app-level values. Today it holds a single entry,
//                  the FileSystemDirectoryHandle for the receipts folder
//                  picked via the File System Access API.
//
// The v1 `receipts` store (actual receipt blobs) was dropped in v2 when
// receipts moved out to a user-picked folder on disk. Any existing blobs
// there are deleted on upgrade — the schema migration in utils/migrations.ts
// also wipes the metadata, so nothing dangles.

const DB_NAME = 'smartflow_blobs';
const DB_VERSION = 2;
const THUMBNAILS = 'thumbnails';
const CONFIG = 'config';
const LEGACY_RECEIPTS = 'receipts';

const FOLDER_HANDLE_KEY = 'receiptsFolderHandle';

let cached: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (cached) return cached;
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available in this environment.'));
  }
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (ev) => {
      const db = req.result;
      if (!db.objectStoreNames.contains(THUMBNAILS)) db.createObjectStore(THUMBNAILS);
      if (!db.objectStoreNames.contains(CONFIG)) db.createObjectStore(CONFIG);
      if (ev.oldVersion < 2 && db.objectStoreNames.contains(LEGACY_RECEIPTS)) {
        db.deleteObjectStore(LEGACY_RECEIPTS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked by another connection'));
  });
  cached = promise;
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

// --- Thumbnails -------------------------------------------------------------

export const putThumbnail = (id: string, blob: Blob): Promise<void> =>
  request<unknown>(THUMBNAILS, 'readwrite', s => s.put(blob, id)).then(() => undefined);

export const getThumbnail = (id: string): Promise<Blob | null> =>
  request<Blob | undefined>(THUMBNAILS, 'readonly', s => s.get(id)).then(v => v ?? null);

export const deleteThumbnail = (id: string): Promise<void> =>
  request<unknown>(THUMBNAILS, 'readwrite', s => s.delete(id)).then(() => undefined);

// --- Folder handle (receipts live on disk) ----------------------------------

export const saveFolderHandle = (handle: FileSystemDirectoryHandle): Promise<void> =>
  request<unknown>(CONFIG, 'readwrite', s => s.put(handle, FOLDER_HANDLE_KEY)).then(() => undefined);

export const loadFolderHandle = (): Promise<FileSystemDirectoryHandle | null> =>
  request<FileSystemDirectoryHandle | undefined>(CONFIG, 'readonly', s => s.get(FOLDER_HANDLE_KEY))
    .then(v => v ?? null);

export const clearFolderHandle = (): Promise<void> =>
  request<unknown>(CONFIG, 'readwrite', s => s.delete(FOLDER_HANDLE_KEY)).then(() => undefined);
