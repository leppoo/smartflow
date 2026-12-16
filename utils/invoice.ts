import { LineItem, BankDetail, FinancialBankBalance, FinancialAsset, FinancialExpense, FinancialLiability } from '../types';

const CURRENCY_LOCALE_MAP: Record<string, string> = {
  MYR: 'en-MY',
  USD: 'en-US',
  EUR: 'de-DE',
};

export function formatCurrency(amount: number, currency: string): string {
  try {
    const locale = CURRENCY_LOCALE_MAP[currency] || 'en-US';
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function calculateSubtotal(items: LineItem[]): number {
  return (items || []).reduce((sum, item) => sum + (item.amount || 0), 0);
}

export function calculateTax(subtotal: number, taxRate: number): number {
  return subtotal * ((taxRate || 0) / 100);
}

export function calculateTotal(items: LineItem[], taxRate: number): number {
  const subtotal = calculateSubtotal(items);
  return subtotal + calculateTax(subtotal, taxRate);
}

export function createNewBank(): BankDetail {
  return {
    id: crypto.randomUUID(),
    paymentMethod: 'Bank Transfer',
    bankName: '',
    accountName: '',
    accountNo: '',
  };
}

export function createNewFinancialBankBalance(): FinancialBankBalance {
  return {
    id: crypto.randomUUID(),
    bankName: '',
    accountLabel: '',
    balance: 0,
  };
}

export function createNewAsset(): FinancialAsset {
  return {
    id: crypto.randomUUID(),
    name: '',
    category: 'Other',
    value: 0,
  };
}

export function createNewExpense(): FinancialExpense {
  return {
    id: crypto.randomUUID(),
    description: '',
    category: 'Other',
    amount: 0,
    date: new Date().toISOString().split('T')[0],
    expenseType: 'Fixed',
  };
}

export function createNewLiability(): FinancialLiability {
  return {
    id: crypto.randomUUID(),
    name: '',
    lender: '',
    type: 'Loan',
    totalAmount: 0,
    amountPaid: 0,
    remark: '',
  };
}

// Clamp a day-of-month to the last valid day for the given 'YYYY-MM'.
export function clampDueDay(dueDay: number, forMonth: string): number {
  const [yStr, mStr] = forMonth.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!year || !month) return dueDay;
  const lastDay = new Date(year, month, 0).getDate();
  return Math.max(1, Math.min(dueDay, lastDay));
}
