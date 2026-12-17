import { describe, it, expect } from 'vitest';
import { monthStatus, isTrackable, derivedAmountPaid } from './tracker';
import { FinancialLiability, FinancialPayment } from '../types';

const loan = (overrides: Partial<FinancialLiability> = {}): FinancialLiability => ({
  id: 'l1',
  name: 'Home loan',
  type: 'Loan',
  totalAmount: 100000,
  amountPaid: 0,
  monthlyInstalment: 1000,
  dueDay: 5,
  startMonth: '2026-01',
  ...overrides,
});

const cc = (overrides: Partial<FinancialLiability> = {}): FinancialLiability => ({
  id: 'cc1',
  name: 'Credit card',
  type: 'Credit Card',
  totalAmount: 0,
  amountPaid: 0,
  dueDay: 20,
  startMonth: '2026-01',
  ...overrides,
});

const payable = (overrides: Partial<FinancialLiability> = {}): FinancialLiability => ({
  id: 'pay1',
  name: 'Vendor payable',
  type: 'Payable',
  totalAmount: 1000,
  amountPaid: 0,
  ...overrides,
});

const regular = (overrides: Partial<FinancialPayment> = {}): FinancialPayment => ({
  id: 'p1',
  liabilityId: 'l1',
  kind: 'regular',
  date: '2026-12-01',
  forMonth: '2026-12',
  amount: 1000,
  ...overrides,
});

const opening = (overrides: Partial<FinancialPayment> = {}): FinancialPayment => ({
  id: 'o1',
  liabilityId: 'l1',
  kind: 'opening',
  date: '2026-01-01',
  forMonth: '2026-01',
  amount: 50000,
  ...overrides,
});

describe('monthStatus — Loan', () => {
  it('is not-applicable before the start month', () => {
    expect(monthStatus({
      liability: loan({ startMonth: '2026-06' }),
      payments: [],
      month: '2026-05',
      today: '2026-05-20',
    })).toBe('not-applicable');
  });

  it('is upcoming when no payment and today is before the due day', () => {
    expect(monthStatus({
      liability: loan({ dueDay: 5 }),
      payments: [],
      month: '2026-12',
      today: '2026-12-01',
    })).toBe('upcoming');
  });

  it('is upcoming on the exact due day (grace = 0 means strict >)', () => {
    expect(monthStatus({
      liability: loan({ dueDay: 5 }),
      payments: [],
      month: '2026-12',
      today: '2026-12-05',
    })).toBe('upcoming');
  });

  it('is overdue the day after the due day', () => {
    expect(monthStatus({
      liability: loan({ dueDay: 5 }),
      payments: [],
      month: '2026-12',
      today: '2026-12-06',
    })).toBe('overdue');
  });

  it('is paid when a regular payment meets the instalment with a receipt', () => {
    expect(monthStatus({
      liability: loan(),
      payments: [regular({ receiptId: 'r1' })],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('paid');
  });

  it('sums multiple partial payments toward the instalment', () => {
    expect(monthStatus({
      liability: loan({ monthlyInstalment: 1000 }),
      payments: [
        regular({ id: 'a', amount: 400, receiptId: 'ra' }),
        regular({ id: 'b', amount: 600, receiptId: 'rb' }),
      ],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('paid');
  });

  it('is paid-missing-receipt when any contributing payment lacks a receipt', () => {
    expect(monthStatus({
      liability: loan(),
      payments: [regular({})],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('paid-missing-receipt');
  });

  it('ignores opening payments when evaluating month status', () => {
    expect(monthStatus({
      liability: loan(),
      payments: [opening({ forMonth: '2026-12', amount: 50000 })],
      month: '2026-12',
      today: '2026-12-06',
    })).toBe('overdue');
  });

  it('ignores payments for other months', () => {
    expect(monthStatus({
      liability: loan(),
      payments: [regular({ forMonth: '2026-11', receiptId: 'r1' })],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('overdue');
  });

  it('ignores payments for other liabilities', () => {
    expect(monthStatus({
      liability: loan({ id: 'l1' }),
      payments: [regular({ liabilityId: 'l2', receiptId: 'r1' })],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('overdue');
  });

  it('clamps dueDay 31 to the last day of a short month (Feb 2026 = 28)', () => {
    expect(monthStatus({
      liability: loan({ dueDay: 31 }),
      payments: [],
      month: '2026-02',
      today: '2026-02-28',
    })).toBe('upcoming');
    expect(monthStatus({
      liability: loan({ dueDay: 31 }),
      payments: [],
      month: '2026-02',
      today: '2026-03-01',
    })).toBe('overdue');
  });

  it('is not-applicable for a Loan with no instalment configured', () => {
    expect(monthStatus({
      liability: loan({ monthlyInstalment: undefined }),
      payments: [],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('not-applicable');
  });
});

describe('monthStatus — Credit Card', () => {
  it('is paid on any regular payment for the month regardless of amount', () => {
    expect(monthStatus({
      liability: cc(),
      payments: [regular({ liabilityId: 'cc1', amount: 1, receiptId: 'r1' })],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('paid');
  });

  it('ignores the instalment field entirely for Credit Card', () => {
    // CC never declares an instalment; a tiny payment still marks it paid.
    expect(monthStatus({
      liability: cc(),
      payments: [regular({ liabilityId: 'cc1', amount: 0.01, receiptId: 'r1' })],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('paid');
  });

  it('is overdue after the due day with no payment', () => {
    expect(monthStatus({
      liability: cc({ dueDay: 20 }),
      payments: [],
      month: '2026-12',
      today: '2026-12-21',
    })).toBe('overdue');
  });
});

describe('monthStatus — Payable', () => {
  it('is not-applicable when no instalment is configured', () => {
    expect(monthStatus({
      liability: payable(),
      payments: [],
      month: '2026-12',
      today: '2026-12-10',
    })).toBe('not-applicable');
  });

  it('follows the same paid/overdue rules as Loan when an instalment is set', () => {
    expect(monthStatus({
      liability: payable({ monthlyInstalment: 500, dueDay: 10, id: 'pay1' }),
      payments: [regular({ liabilityId: 'pay1', amount: 500, receiptId: 'r1' })],
      month: '2026-12',
      today: '2026-12-15',
    })).toBe('paid');
  });
});

describe('isTrackable', () => {
  it('includes a Loan with instalment and dueDay', () => {
    expect(isTrackable(loan())).toBe(true);
  });
  it('excludes a Loan missing dueDay', () => {
    expect(isTrackable(loan({ dueDay: undefined }))).toBe(false);
  });
  it('excludes a Loan missing instalment', () => {
    expect(isTrackable(loan({ monthlyInstalment: undefined }))).toBe(false);
  });
  it('includes a Credit Card with dueDay (no instalment needed)', () => {
    expect(isTrackable(cc())).toBe(true);
  });
  it('excludes a Credit Card without dueDay', () => {
    expect(isTrackable(cc({ dueDay: undefined }))).toBe(false);
  });
  it('excludes a Payable without instalment', () => {
    expect(isTrackable(payable())).toBe(false);
  });
  it('includes a Payable with instalment', () => {
    expect(isTrackable(payable({ monthlyInstalment: 100 }))).toBe(true);
  });
});

describe('derivedAmountPaid', () => {
  it('sums all regular payments for the liability', () => {
    const paid = derivedAmountPaid(loan(), [
      regular({ id: 'a', amount: 1000 }),
      regular({ id: 'b', amount: 1000, forMonth: '2026-11' }),
      regular({ id: 'c', liabilityId: 'other', amount: 9999 }),
    ]);
    expect(paid).toBe(2000);
  });

  it('includes opening payments in the total so migrated loans count what was already paid', () => {
    const paid = derivedAmountPaid(loan(), [
      opening({ amount: 50000 }),
      regular({ amount: 1000 }),
    ]);
    expect(paid).toBe(51000);
  });

  it('ignores payments belonging to other liabilities', () => {
    const paid = derivedAmountPaid(loan(), [
      regular({ amount: 1000 }),
      regular({ id: 'other-reg', liabilityId: 'other', amount: 9999 }),
      opening({ id: 'other-opn', liabilityId: 'other', amount: 9999 }),
    ]);
    expect(paid).toBe(1000);
  });
});
