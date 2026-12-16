// Thin wrappers around the StorageManager API. All three gracefully return
// null / false when the API is missing (older Safari, private browsing) so
// callers can degrade without feature-detection boilerplate.

export interface StorageEstimate {
  usedBytes: number;
  quotaBytes: number;
  percent: number;
}

export async function estimateStorage(): Promise<StorageEstimate | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return {
      usedBytes: usage,
      quotaBytes: quota,
      percent: quota > 0 ? Math.round((usage / quota) * 100) : 0,
    };
  } catch {
    return null;
  }
}

export async function isPersisted(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) return false;
  try {
    return await navigator.storage.persisted();
  } catch {
    return false;
  }
}

// Must be called inside a user-gesture callstack to have any chance of
// succeeding (browsers reject speculative calls on page load). Resolves
// with whether the request was granted — on iOS Safari it almost always
// returns false, which is why the first-upload nudge still recommends
// keeping a backup.
export async function requestPersist(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
