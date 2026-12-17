import { FinancialData, FinancialPayment } from '../types';

export const FINANCIALS_SCHEMA_VERSION = 3;

export function emptyFinancials(): FinancialData {
  return {
    bankBalances: [],
    assets: [],
    expenses: [],
    liabilities: [],
    payments: [],
    receipts: [],
    currency: 'MYR',
    lastUpdated: 0,
    schemaVersion: FINANCIALS_SCHEMA_VERSION,
  };
}

function toYYYYMM(ts: number): string {
  return new Date(ts).toISOString().substring(0, 7);
}

function toYYYYMMDD(ts: number): string {
  return new Date(ts).toISOString().substring(0, 10);
}

// Idempotent: safe to run on already-migrated data.
// Never discards existing fields; only fills in missing ones and adds opening payments.
export function migrateFinancials(raw: unknown): FinancialData {
  if (!raw || typeof raw !== 'object') return emptyFinancials();

  const data = raw as Partial<FinancialData>;

  const merged: FinancialData = {
    bankBalances: Array.isArray(data.bankBalances) ? data.bankBalances : [],
    assets: Array.isArray(data.assets) ? data.assets : [],
    expenses: Array.isArray(data.expenses) ? data.expenses : [],
    liabilities: Array.isArray(data.liabilities) ? data.liabilities : [],
    payments: Array.isArray(data.payments) ? data.payments : [],
    receipts: Array.isArray(data.receipts) ? data.receipts : [],
    currency: typeof data.currency === 'string' ? data.currency : 'MYR',
    lastUpdated: typeof data.lastUpdated === 'number' ? data.lastUpdated : 0,
    schemaVersion: typeof data.schemaVersion === 'number' ? data.schemaVersion : 1,
  };

  if (merged.schemaVersion >= FINANCIALS_SCHEMA_VERSION) {
    return merged;
  }

  // v1 -> v2: each liability with amountPaid > 0 becomes one kind:'opening' payment.
  // Guard against double-insertion so this stays idempotent even if schemaVersion was lost.
  if (merged.schemaVersion < 2) {
    const hasOpening = new Set(
      merged.payments.filter(p => p.kind === 'opening').map(p => p.liabilityId)
    );

    const nowMs = merged.lastUpdated || Date.now();
    const fallbackMonth = toYYYYMM(nowMs);
    const fallbackDate = toYYYYMMDD(nowMs);

    for (const l of merged.liabilities) {
      if (hasOpening.has(l.id)) continue;
      const amount = Number(l.amountPaid) || 0;
      if (amount <= 0) continue;
      const opening: FinancialPayment = {
        id: crypto.randomUUID(),
        liabilityId: l.id,
        kind: 'opening',
        date: fallbackDate,
        forMonth: l.startMonth || fallbackMonth,
        amount,
      };
      merged.payments.push(opening);
    }
    merged.schemaVersion = 2;
  }

  // v2 -> v3: receipts moved out of IndexedDB and into a user-picked folder
  // on disk (File System Access API). The old blobs were dropped on the IDB
  // schema bump; here we wipe the metadata and null out every payment's
  // receiptId so nothing dangles pointing at a storage location that no
  // longer exists. The user chose "Wipe and re-upload" over a migration.
  if (merged.schemaVersion < 3) {
    merged.receipts = [];
    merged.payments = merged.payments.map(p => (
      p.receiptId ? { ...p, receiptId: undefined } : p
    ));
    merged.schemaVersion = 3;
  }

  return merged;
}
