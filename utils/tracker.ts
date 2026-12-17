import { FinancialLiability, FinancialPayment } from '../types';
import { clampDueDay } from './invoice';

export type MonthStatus =
  | 'not-applicable'
  | 'paid'
  | 'paid-missing-receipt'
  | 'upcoming'
  | 'overdue';

export interface MonthStatusInput {
  liability: FinancialLiability;
  payments: readonly FinancialPayment[];
  // 'YYYY-MM' — the month being evaluated.
  month: string;
  // 'YYYY-MM-DD' — reference date for the upcoming/overdue boundary.
  today: string;
}

// Pure. Given a liability, the full payments list, the month in question, and
// today's date, returns which status chip to show.
//
// Rules (from the product spec):
//   * `month < startMonth`            → not-applicable
//   * Loan or Payable with no instalment configured → not-applicable
//     (a Payable without an instalment is excluded from the year grid)
//   * Credit Card: any regular payment for the month marks it paid; the
//     instalment value is ignored because statement amounts vary.
//   * Loan / Payable-with-instalment: paid once the sum of regular payments
//     for forMonth >= monthlyInstalment.
//   * `paid-missing-receipt`: the month is paid but any contributing regular
//     payment is missing a receiptId. Opening payments are never counted.
//   * `overdue`: not paid and `today` is after the clamped due date for the
//     month. Grace is 0 days. `upcoming` otherwise.
export function monthStatus(input: MonthStatusInput): MonthStatus {
  const { liability, payments, month, today } = input;

  if (liability.startMonth && month < liability.startMonth) {
    return 'not-applicable';
  }

  const needsInstalment = liability.type !== 'Credit Card';
  if (needsInstalment && !liability.monthlyInstalment) {
    return 'not-applicable';
  }

  const monthPayments = payments.filter(p =>
    p.liabilityId === liability.id
    && p.kind === 'regular'
    && p.forMonth === month
  );

  let isPaid: boolean;
  if (liability.type === 'Credit Card') {
    isPaid = monthPayments.length > 0;
  } else {
    const sum = monthPayments.reduce((s, p) => s + p.amount, 0);
    isPaid = sum >= (liability.monthlyInstalment ?? 0);
  }

  if (isPaid) {
    return monthPayments.some(p => !p.receiptId)
      ? 'paid-missing-receipt'
      : 'paid';
  }

  if (liability.dueDay) {
    const dueDay = clampDueDay(liability.dueDay, month);
    const dueDate = `${month}-${String(dueDay).padStart(2, '0')}`;
    if (today > dueDate) return 'overdue';
  }
  return 'upcoming';
}

// A liability is "trackable" (shown in the year grid and counted in month
// summaries) when it has enough data for monthStatus to produce meaningful
// non-'not-applicable' results.
export function isTrackable(liability: FinancialLiability): boolean {
  switch (liability.type) {
    case 'Loan': return !!liability.monthlyInstalment && !!liability.dueDay;
    case 'Credit Card': return !!liability.dueDay;
    case 'Payable': return !!liability.monthlyInstalment;
  }
}

// Total paid against a liability so far — includes both opening payments
// (the pre-tracking amount, captured at migration) and every regular payment
// since. This is what the "paid so far" / "remaining" UI should read; the
// stored `liability.amountPaid` is kept only for v1 rollback safety and is
// no longer updated once payments exist.
export function derivedAmountPaid(
  liability: FinancialLiability,
  payments: readonly FinancialPayment[],
): number {
  return payments
    .filter(p => p.liabilityId === liability.id)
    .reduce((s, p) => s + p.amount, 0);
}
