import { FinancialPayment, FinancialReceipt } from '../types';
import {
  deleteReceipt as idbDeleteReceipt,
  deleteThumbnail as idbDeleteThumbnail,
  putReceipt,
  putThumbnail,
} from './db';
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

export interface AddReceiptResult {
  receipt: FinancialReceipt;
  // true when hash matched an existing receipt. The blob is NOT re-written and
  // the caller should NOT append `receipt` to the metadata list — just reuse
  // the id for the new payment and surface a warn-and-allow notice.
  duplicate: boolean;
}

export async function addReceipt(
  file: File,
  existingReceipts: readonly FinancialReceipt[],
): Promise<AddReceiptResult> {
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
  const existing = existingReceipts.find(r => r.sha256 === sha256);
  if (existing) {
    return { receipt: existing, duplicate: true };
  }

  const receipt: FinancialReceipt = {
    id: crypto.randomUUID(),
    fileName: file.name,
    mimeType: file.type,
    size: file.size,
    sha256,
    createdAt: Date.now(),
  };
  await putReceipt(receipt.id, file);
  // Thumbnail is best-effort — a failure here (e.g. pdf.js worker blocked,
  // huge PDF, OOM on mobile) must not fail the upload. The viewer / list
  // can regenerate lazily on next render.
  try {
    const thumb = await makeThumbnail(file);
    if (thumb) await putThumbnail(receipt.id, thumb);
  } catch (e) {
    console.warn('Failed to store thumbnail', e);
  }
  return { receipt, duplicate: false };
}

export interface DeleteReceiptResult {
  // false when another payment still references this receiptId — no delete happens.
  deleted: boolean;
  receipts: FinancialReceipt[];
}

// Delete the blob, thumbnail, and metadata entry only when no payment still
// references the receiptId. The reference count is derived by scanning
// `payments` on every call — there is no stored refcount to drift.
export async function deleteReceiptIfOrphaned(
  receiptId: string,
  payments: readonly FinancialPayment[],
  receipts: readonly FinancialReceipt[],
): Promise<DeleteReceiptResult> {
  if (payments.some(p => p.receiptId === receiptId)) {
    return { deleted: false, receipts: [...receipts] };
  }
  // If a blob is already gone (e.g. IDB cleared out-of-band) we still want
  // to drop the stale metadata — swallow and continue.
  try {
    await idbDeleteReceipt(receiptId);
  } catch (e) {
    console.warn('Failed to delete receipt blob', e);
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
