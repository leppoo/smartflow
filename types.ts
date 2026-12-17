
export interface LineItem {
  id: string;
  description: string;
  period: string;
  amount: number;
}

export interface BankDetail {
  id: string;
  paymentMethod: string;
  bankName: string;
  accountName: string;
  accountNo: string;
}

export interface UserProfile {
  name: string;
  email: string;
  address: string;
  banks: BankDetail[];
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  date: string;
  dueDate: string;
  senderName: string;
  senderEmail: string;
  senderAddress: string;
  clientName: string;
  clientAddress: string;
  items: LineItem[];
  taxRate: number;
  currency: string;
  notes: string;
  status: 'draft' | 'sent' | 'paid';
  createdAt: number;
  banks: BankDetail[];
  signature?: string;
  signatureSize?: number;
  signatureVerticalPosition?: number;
  signatureHorizontalPosition?: number;
}

export type View = 'dashboard' | 'list' | 'create' | 'edit' | 'view' | 'profile' | 'banks' | 'financials' | 'monthly' | 'receipts';

export interface FinancialBankBalance {
  id: string;
  bankName: string;
  accountLabel: string;
  balance: number;
}

export interface FinancialAsset {
  id: string;
  name: string;
  category: string;
  value: number;
}

export interface FinancialExpense {
  id: string;
  description: string;
  category: string;
  amount: number;
  date: string;
  expenseType: 'Fixed' | 'Variable';
}

export interface FinancialLiability {
  id: string;
  name: string;
  lender?: string;
  type: 'Loan' | 'Credit Card' | 'Payable';
  totalAmount: number;
  // Retained for v1 data and rollback safety. Derive display values from payments.
  amountPaid: number;
  monthlyInstalment?: number;
  // 1-31; clamp to the month's last day at display time.
  dueDay?: number;
  // 'YYYY-MM'
  startMonth?: string;
  remark?: string;
}

export interface FinancialPayment {
  id: string;
  liabilityId: string;
  kind: 'regular' | 'opening';
  // 'YYYY-MM-DD'
  date: string;
  // 'YYYY-MM' — the month this payment covers (may differ from `date`)
  forMonth: string;
  amount: number;
  referenceNo?: string;
  note?: string;
  receiptId?: string;
}

export interface FinancialReceipt {
  id: string;
  // The on-disk filename inside the user's receipts folder. Option-3 shape:
  //   YYYY-MM-DD_Loan-Lender_<original>.ext
  // Also used as the storage key when reading / deleting the file.
  fileName: string;
  // What the user originally uploaded (e.g. "cimb-dec-transfer.pdf"). Kept
  // separately so renaming on disk doesn't lose the human label.
  originalName?: string;
  mimeType: string;
  size: number;
  sha256: string;
  createdAt: number;
}

export interface FinancialData {
  bankBalances: FinancialBankBalance[];
  assets: FinancialAsset[];
  expenses: FinancialExpense[];
  liabilities: FinancialLiability[];
  payments: FinancialPayment[];
  receipts: FinancialReceipt[];
  currency: string;
  lastUpdated: number;
  schemaVersion: number;
}
