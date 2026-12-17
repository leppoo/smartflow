import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { clearFolderHandle, loadFolderHandle, saveFolderHandle } from '../utils/db';
import { ensurePermission, isSupported, pickFolder, queryPermission } from '../utils/fsa';

export type FolderStatus =
  | 'unsupported'     // browser lacks the File System Access API
  | 'not-picked'      // no handle saved yet
  | 'locked'          // handle saved but needs re-grant
  | 'ready';          // handle saved and permission granted

export interface FolderCtx {
  handle: FileSystemDirectoryHandle | null;
  status: FolderStatus;
  // Call inside a user-gesture callstack (click handler). Picks a folder if
  // none is saved; requests permission otherwise. Resolves true iff the
  // folder is ready to read / write after this call.
  ensureReady: () => Promise<boolean>;
  // Force the folder picker to appear. Used for "Change folder" in settings.
  pickNew: () => Promise<FileSystemDirectoryHandle | null>;
  // Drop the saved handle entirely.
  forget: () => Promise<void>;
  // Allows UI to react to permission state without a re-render loop.
  refresh: () => void;
}

const Ctx = createContext<FolderCtx | null>(null);

export const FolderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [handle, setHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [status, setStatus] = useState<FolderStatus>(() => (isSupported() ? 'not-picked' : 'unsupported'));

  const probe = useCallback(async (h: FileSystemDirectoryHandle | null) => {
    if (!isSupported()) { setStatus('unsupported'); return; }
    if (!h) { setStatus('not-picked'); return; }
    const perm = await queryPermission(h);
    setStatus(perm === 'granted' ? 'ready' : 'locked');
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadFolderHandle().then(h => {
      if (cancelled) return;
      setHandle(h);
      probe(h);
    });
    return () => { cancelled = true; };
  }, [probe]);

  const ensureReady = useCallback(async () => {
    if (!isSupported()) return false;
    let h = handle;
    if (!h) {
      try {
        h = await pickFolder();
      } catch {
        // User cancelled the picker.
        return false;
      }
      await saveFolderHandle(h);
      setHandle(h);
    }
    const ok = await ensurePermission(h);
    setStatus(ok ? 'ready' : 'locked');
    return ok;
  }, [handle]);

  const pickNew = useCallback(async () => {
    if (!isSupported()) return null;
    try {
      const h = await pickFolder();
      await saveFolderHandle(h);
      setHandle(h);
      await probe(h);
      return h;
    } catch {
      return null;
    }
  }, [probe]);

  const forget = useCallback(async () => {
    await clearFolderHandle();
    setHandle(null);
    setStatus(isSupported() ? 'not-picked' : 'unsupported');
  }, []);

  const refresh = useCallback(() => { probe(handle); }, [handle, probe]);

  return (
    <Ctx.Provider value={{ handle, status, ensureReady, pickNew, forget, refresh }}>
      {children}
    </Ctx.Provider>
  );
};

export const useFolder = (): FolderCtx => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFolder must be used within FolderProvider');
  return v;
};
