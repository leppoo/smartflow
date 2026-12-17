import { FinancialPayment, FinancialReceipt } from '../types';
import { deleteThumbnail as idbDeleteThumbnail, putThumbnail } from './db';
import { deleteFile, readFile as fsaReadFile, writeFile } from './fsa';
import { makeThumbnail } from './pdf';

export const MAX_RECEIPT_SIZE = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_RECEIPT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export function isAllowedReceiptType(mime: string): boolean {
  return (ALLOWED_RECEIPT_TYPES as readonly string[]).includes(mime);
}

export function formatReceiptSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

export async function hashFile(file: Blob): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

// Validate the file and compute its hash without touching storage. Used by
// the Add Payment modal to show a dedupe notice before the user commits —
// no partial writes land on disk if they cancel out of the flow.
export interface DuplicateCheck {
  sha256: string;
  existing: FinancialReceipt | null;
}

export async function checkReceiptDuplicate(
  file: File,
  existingReceipts: readonly FinancialReceipt[],
): Promise<DuplicateCheck> {
  if (file.size > MAX_RECEIPT_SIZE) {
    throw new Error(
      `Receipt is too large (${formatReceiptSize(file.size)}); maximum is 10 MB.`,
    );
  }
  if (!isAllowedReceiptType(file.type)) {
    throw new Error(
      `Unsupported file type${file.type ? `: ${file.type}` : ''}. Accepted: PDF, JPG, PNG.`,
    );
  }
  const sha256 = await hashFile(file);
  const existing = existingReceipts.find(r => r.sha256 === sha256) ?? null;
  return { sha256, existing };
}

// Write the blob to the user's receipts folder as `diskName` and store a
// best-effort thumbnail in IndexedDB. Callers reach this only after the user
// confirms a save in the Add Payment flow.
export async function storeNewReceipt(
  file: File,
  sha256: string,
  diskName: string,
  folderHandle: FileSystemDirectoryHandle,
): Promise<FinancialReceipt> {
  await writeFile(folderHandle, diskName, file);
  const receipt: FinancialReceipt = {
    id: crypto.randomUUID(),
    fileName: diskName,
    originalName: file.name,
    mimeType: file.type,
    size: file.size,
    sha256,
    createdAt: Date.now(),
  };
  // Thumbnail is best-effort — a failure here (pdf.js worker blocked, huge
  // PDF, OOM on mobile) must not fail the upload. Lists regenerate lazily.
  try {
    const thumb = await makeThumbnail(file);
    if (thumb) await putThumbnail(receipt.id, thumb);
  } catch (e) {
    console.warn('Failed to store thumbnail', e);
  }
  return receipt;
}

// Read a receipt back from disk. Returns null if the user deleted or
// renamed the file in Explorer — callers surface this as "file not found,
// re-upload to restore".
export async function readReceipt(
  receipt: FinancialReceipt,
  folderHandle: FileSystemDirectoryHandle,
): Promise<Blob | null> {
  return fsaReadFile(folderHandle, receipt.fileName);
}

export interface DeleteReceiptResult {
  // false when another payment still references this receiptId — no delete happens.
  deleted: boolean;
  receipts: FinancialReceipt[];
}

// Delete the file from disk, the thumbnail from IDB, and the metadata entry,
// but only when no payment still references the receiptId. The reference
// count is derived by scanning `payments` on every call — there is no stored
// refcount to drift. If folderHandle is null or permission is missing, the
// metadata and thumbnail are still cleaned up; the file on disk stays until
// permission is granted next time.
export async function deleteReceiptIfOrphaned(
  receiptId: string,
  payments: readonly FinancialPayment[],
  receipts: readonly FinancialReceipt[],
  folderHandle: FileSystemDirectoryHandle | null,
): Promise<DeleteReceiptResult> {
  if (payments.some(p => p.receiptId === receiptId)) {
    return { deleted: false, receipts: [...receipts] };
  }
  const target = receipts.find(r => r.id === receiptId);
  if (folderHandle && target) {
    try {
      await deleteFile(folderHandle, target.fileName);
    } catch (e) {
      // Permission denied, folder gone, etc. Clean up metadata regardless —
      // the orphan on disk is harmless and the user can trash it manually.
      console.warn('Failed to delete receipt file from folder', e);
    }
  }
  try {
    await idbDeleteThumbnail(receiptId);
  } catch (e) {
    console.warn('Failed to delete thumbnail blob', e);
  }
  return {
    deleted: true,
    receipts: receipts.filter(r => r.id !== receiptId),
  };
}
