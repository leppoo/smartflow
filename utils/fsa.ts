// File System Access API wrapper. Chromium-only (Chrome / Edge / Opera).
// The user picks a folder once; the handle is persisted in IndexedDB (see
// utils/db.ts saveFolderHandle / loadFolderHandle). Permission on the handle
// does NOT survive a browser restart — the first read/write each session
// triggers Chrome's "allow access to this folder?" prompt, which must be
// called inside a user-gesture callstack to avoid being auto-denied.

export function isSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

type PermissionMode = 'read' | 'readwrite';

interface PermissionDescriptor {
  mode?: PermissionMode;
}

// lib.dom marks queryPermission / requestPermission optional — narrow once.
type PermissionedHandle = FileSystemDirectoryHandle & {
  queryPermission?: (d?: PermissionDescriptor) => Promise<PermissionState>;
  requestPermission?: (d?: PermissionDescriptor) => Promise<PermissionState>;
};

interface DirectoryPickerOptions {
  id?: string;
  mode?: PermissionMode;
  startIn?: string;
}

export async function pickFolder(): Promise<FileSystemDirectoryHandle> {
  if (!isSupported()) {
    throw new Error('Your browser does not support the File System Access API. Use Chrome, Edge, or Opera on desktop.');
  }
  const picker = (window as unknown as {
    showDirectoryPicker: (o: DirectoryPickerOptions) => Promise<FileSystemDirectoryHandle>;
  }).showDirectoryPicker;
  return picker({ id: 'smartflow-receipts', mode: 'readwrite', startIn: 'documents' });
}

export async function queryPermission(handle: FileSystemDirectoryHandle): Promise<PermissionState> {
  const h = handle as PermissionedHandle;
  if (!h.queryPermission) return 'prompt';
  return h.queryPermission({ mode: 'readwrite' });
}

export async function requestPermission(handle: FileSystemDirectoryHandle): Promise<PermissionState> {
  const h = handle as PermissionedHandle;
  if (!h.requestPermission) return 'granted';
  return h.requestPermission({ mode: 'readwrite' });
}

// Resolves true if the folder is accessible after this call. Safe to call
// whenever a user gesture is in the callstack; no-op if already granted.
export async function ensurePermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const state = await queryPermission(handle);
  if (state === 'granted') return true;
  const next = await requestPermission(handle);
  return next === 'granted';
}

export async function writeFile(handle: FileSystemDirectoryHandle, name: string, blob: Blob): Promise<void> {
  const fileHandle = await handle.getFileHandle(name, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

export async function readFile(handle: FileSystemDirectoryHandle, name: string): Promise<Blob | null> {
  try {
    const fileHandle = await handle.getFileHandle(name);
    return await fileHandle.getFile();
  } catch (e) {
    const err = e as DOMException;
    if (err?.name === 'NotFoundError') return null;
    throw e;
  }
}

export async function deleteFile(handle: FileSystemDirectoryHandle, name: string): Promise<void> {
  try {
    await handle.removeEntry(name);
  } catch (e) {
    const err = e as DOMException;
    if (err?.name === 'NotFoundError') return; // already gone
    throw e;
  }
}

export async function listFileNames(handle: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = [];
  const entries = (handle as unknown as {
    entries: () => AsyncIterable<[string, FileSystemHandle]>;
  }).entries();
  for await (const [name, entry] of entries) {
    if (entry.kind === 'file') names.push(name);
  }
  return names;
}
