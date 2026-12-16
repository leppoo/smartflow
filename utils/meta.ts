// Harness state that isn't part of the user's financial data — kept in its
// own key so an import/export round-trip never fights itself.

export const META_KEY = 'smartflow_meta';

export interface MetaState {
  lastBackupAt: number | null;
  // Shown once after the first receipt upload (commit 14 wires it up).
  firstUploadNudgeShown?: boolean;
}

const DEFAULT_META: MetaState = {
  lastBackupAt: null,
};

export function readMeta(): MetaState {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return { ...DEFAULT_META };
    const parsed = JSON.parse(raw);
    return {
      lastBackupAt: typeof parsed?.lastBackupAt === 'number' ? parsed.lastBackupAt : null,
      firstUploadNudgeShown: !!parsed?.firstUploadNudgeShown,
    };
  } catch {
    return { ...DEFAULT_META };
  }
}

export function writeMeta(patch: Partial<MetaState>): MetaState {
  const next: MetaState = { ...readMeta(), ...patch };
  localStorage.setItem(META_KEY, JSON.stringify(next));
  return next;
}

export type BackupNudge = 'never' | 'fresh' | 'soon' | 'overdue';

// never → no backup on file
// fresh → < 7 days (muted copy, no action needed)
// soon  → 7-30 days (gentle amber hint)
// overdue → 30+ days (stronger amber, same look as never)
export function backupNudge(ts: number | null, now: number = Date.now()): BackupNudge {
  if (ts == null) return 'never';
  const days = Math.floor((now - ts) / (24 * 60 * 60 * 1000));
  if (days >= 30) return 'overdue';
  if (days >= 7) return 'soon';
  return 'fresh';
}

// "today", "yesterday", "3 days ago", "last week"-ish, "5 weeks ago".
export function relativeTimeSince(ts: number, now: number = Date.now()): string {
  const days = Math.floor((now - ts) / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks === 1) return 'last week';
  if (weeks < 8) return `${weeks} weeks ago`;
  const months = Math.floor(days / 30);
  if (months === 1) return 'last month';
  return `${months} months ago`;
}
