// Whole-app backup as a single ZIP:
//   data.json              — every smartflow_* localStorage key
//   receipts/<diskName>    — raw receipt files read from the user's folder
//                            via the File System Access API (optional).
//
// Import snapshots localStorage first so a partial failure can be rolled
// back. Receipt files are verified against the SHA-256 stored in the backup
// before being written into the user's folder — mismatches are skipped and
// surfaced, never aborting the whole import.

import { zip, unzip, strToU8, strFromU8 } from 'fflate';
import { FinancialReceipt } from '../types';
import { deleteThumbnail } from './db';
import { hashFile } from './receipts';
import { readFile as fsaRead, writeFile as fsaWrite } from './fsa';

export const LS_KEYS = [
  'smartflow_invoices',
  'smartflow_profile',
  'smartflow_financials',
  'smartflow_theme',
  'smartflow_wallpaper',
  'smartflow_wallpaper_custom',
] as const;

type LsKey = typeof LS_KEYS[number];

export const BACKUP_FORMAT_VERSION = 1;

export interface BackupData {
  format: number;
  app: 'smartflow';
  exportedAt: number;
  storage: Partial<Record<LsKey, string>>;
}

export interface ExportSummary {
  bytes: number;
  receiptCount: number;
  skipped: FinancialReceipt[];
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

// Rough size estimate shown in the UI before the user commits. Not exact
// (ZIP compression gives us some headroom) but close enough to warn about
// large backups.
export function estimateBackupSize(includeReceipts: boolean): number {
  let total = 0;
  for (const k of LS_KEYS) {
    const v = localStorage.getItem(k);
    if (v) total += v.length;
  }
  if (includeReceipts) {
    const raw = localStorage.getItem('smartflow_financials');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        const receipts: FinancialReceipt[] = Array.isArray(parsed?.receipts) ? parsed.receipts : [];
        for (const r of receipts) total += r.size || 0;
      } catch { /* ignore */ }
    }
  }
  return total;
}

export async function buildBackup(
  includeReceipts: boolean,
  folderHandle: FileSystemDirectoryHandle | null,
): Promise<{ zipBlob: Blob; summary: ExportSummary }> {
  const storage: BackupData['storage'] = {};
  for (const k of LS_KEYS) {
    const v = localStorage.getItem(k);
    if (v != null) storage[k] = v;
  }
  const data: BackupData = {
    format: BACKUP_FORMAT_VERSION,
    app: 'smartflow',
    exportedAt: Date.now(),
    storage,
  };

  const files: Record<string, Uint8Array> = {
    'data.json': strToU8(JSON.stringify(data, null, 2)),
  };

  const skipped: FinancialReceipt[] = [];
  let receiptCount = 0;

  if (includeReceipts && folderHandle && storage.smartflow_financials) {
    let receipts: FinancialReceipt[] = [];
    try {
      const parsed = JSON.parse(storage.smartflow_financials);
      receipts = Array.isArray(parsed?.receipts) ? parsed.receipts : [];
    } catch { /* ignore */ }

    for (const r of receipts) {
      try {
        const blob = await fsaRead(folderHandle, r.fileName);
        if (!blob) { skipped.push(r); continue; }
        files[`receipts/${r.fileName}`] = new Uint8Array(await blob.arrayBuffer());
        receiptCount++;
      } catch (e) {
        console.warn('Failed to read receipt for backup', r.fileName, e);
        skipped.push(r);
      }
    }
  }

  const bytes = await new Promise<Uint8Array>((resolve, reject) => {
    zip(files, { level: 6 }, (err, out) => {
      if (err) reject(err); else resolve(out);
    });
  });
  const zipBlob = new Blob([bytes], { type: 'application/zip' });
  return { zipBlob, summary: { bytes: zipBlob.size, receiptCount, skipped } };
}

export function downloadBackup(blob: Blob): void {
  const stamp = new Date().toISOString().substring(0, 10);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `smartflow-backup-${stamp}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // revoke asynchronously so the download has a chance to start
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Import ---------------------------------------------------------------

export interface ImportMismatch {
  id: string;
  fileName: string;
  reason: string;
}

export interface ImportPreview {
  data: BackupData;
  invoiceCount: number;
  paymentCount: number;
  receiptMetaCount: number;
  receiptBlobCount: number;
  mismatches: ImportMismatch[];
  totalBytes: number;
  // Raw entries kept so commitImport can write receipts without re-parsing.
  entries: Record<string, Uint8Array>;
}

export async function parseBackupForPreview(zipBlob: Blob): Promise<ImportPreview> {
  const buf = new Uint8Array(await zipBlob.arrayBuffer());
  const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(buf, (err, out) => {
      if (err) reject(err); else resolve(out);
    });
  });

  const dataJson = entries['data.json'];
  if (!dataJson) throw new Error('Not a SmartFlow backup — data.json is missing.');
  let data: BackupData;
  try {
    data = JSON.parse(strFromU8(dataJson));
  } catch {
    throw new Error('Not a SmartFlow backup — data.json is not valid JSON.');
  }
  if (data?.app !== 'smartflow') throw new Error('Not a SmartFlow backup.');
  if (!data.storage || typeof data.storage !== 'object') {
    throw new Error('Backup is missing the storage block.');
  }

  let receipts: FinancialReceipt[] = [];
  try {
    const parsed = data.storage.smartflow_financials
      ? JSON.parse(data.storage.smartflow_financials)
      : null;
    receipts = Array.isArray(parsed?.receipts) ? parsed.receipts : [];
  } catch { /* ignore */ }

  const mismatches: ImportMismatch[] = [];
  let receiptBlobCount = 0;
  for (const r of receipts) {
    const name = `receipts/${r.fileName}`;
    const bytes = entries[name];
    if (!bytes) continue; // metadata-only, not in this backup
    const blob = new Blob([bytes], { type: r.mimeType });
    try {
      const sha256 = await hashFile(blob);
      if (sha256 !== r.sha256) {
        mismatches.push({ id: r.id, fileName: r.fileName, reason: 'SHA-256 mismatch' });
        continue;
      }
      receiptBlobCount++;
    } catch (e) {
      mismatches.push({ id: r.id, fileName: r.fileName, reason: 'Hash could not be computed' });
    }
  }

  const invoiceCount = countJSONArray(data.storage.smartflow_invoices);
  const paymentCount = (() => {
    try {
      const parsed = data.storage.smartflow_financials
        ? JSON.parse(data.storage.smartflow_financials)
        : null;
      return Array.isArray(parsed?.payments) ? parsed.payments.length : 0;
    } catch { return 0; }
  })();

  return {
    data,
    invoiceCount,
    paymentCount,
    receiptMetaCount: receipts.length,
    receiptBlobCount,
    mismatches,
    totalBytes: zipBlob.size,
    entries,
  };
}

// Writes verified data to localStorage and receipt files to the user's
// folder. Rolls back localStorage on any failure. Files written before a
// failure stay in the folder — they're cheap and can be re-exported.
export async function commitImport(
  preview: ImportPreview,
  folderHandle: FileSystemDirectoryHandle | null,
): Promise<void> {
  const snapshot: Record<LsKey, string | null> = {} as Record<LsKey, string | null>;
  for (const k of LS_KEYS) snapshot[k] = localStorage.getItem(k);

  try {
    for (const k of LS_KEYS) {
      const value = preview.data.storage[k];
      if (value != null) localStorage.setItem(k, value);
      else localStorage.removeItem(k);
    }

    let receipts: FinancialReceipt[] = [];
    try {
      const parsed = preview.data.storage.smartflow_financials
        ? JSON.parse(preview.data.storage.smartflow_financials)
        : null;
      receipts = Array.isArray(parsed?.receipts) ? parsed.receipts : [];
    } catch { /* ignore */ }
    const skipIds = new Set(preview.mismatches.map(m => m.id));

    // Receipt files only land in the folder if the user granted access
    // before confirming. Otherwise metadata imports but files don't — the
    // viewer will mark them as "file not found, re-upload to restore".
    if (folderHandle) {
      for (const r of receipts) {
        if (skipIds.has(r.id)) continue;
        const name = `receipts/${r.fileName}`;
        const bytes = preview.entries[name];
        if (!bytes) continue;
        const blob = new Blob([bytes], { type: r.mimeType });
        await fsaWrite(folderHandle, r.fileName, blob);
        // Thumbnails aren't shipped — drop any stale one so ThumbnailImage
        // regenerates from the fresh file on first render.
        await deleteThumbnail(r.id).catch(() => undefined);
      }
    }
  } catch (e) {
    for (const k of LS_KEYS) {
      const v = snapshot[k];
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    }
    throw e;
  }
}

function countJSONArray(raw: string | undefined): number {
  if (!raw) return 0;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.length : 0;
  } catch { return 0; }
}
