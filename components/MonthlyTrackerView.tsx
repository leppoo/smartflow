import React, { useMemo, useState } from 'react';
import {
  FinancialLiability,
  FinancialPayment,
  FinancialReceipt,
} from '../types';
import {
  MonthStatus,
  monthStatus as computeMonthStatus,
  isTrackable,
} from '../utils/tracker';
import { clampDueDay, formatCurrency } from '../utils/invoice';
import { StatusChip } from './StatusChip';
import { StatusDot } from './StatusDot';
import { AddPaymentModal } from './AddPaymentModal';

const STATIC_STATUS_LABEL: Record<MonthStatus, string> = {
  'paid': 'Paid, receipt attached',
  'paid-missing-receipt': 'Paid, receipt missing',
  'overdue': 'Overdue, nothing logged',
  'upcoming': 'Upcoming',
  'not-applicable': 'No instalment due',
};

const MONTH_HEADERS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface Props {
  liabilities: FinancialLiability[];
  payments: FinancialPayment[];
  receipts: FinancialReceipt[];
  currency: string;
  onBack: () => void;
  onSavePayment: (payment: FinancialPayment, newReceipt: FinancialReceipt | null) => void;
  onViewReceipt: (receiptId: string) => void;
}

interface ModalState {
  open: boolean;
  liabilityId?: string;
  month?: string;
}

type Filter = 'all' | 'needs-attention';

// 'YYYY-MM' helpers — kept here rather than in utils because they're only
// used by the tracker view.
const todayISO = (): string => new Date().toISOString().substring(0, 10);
const currentMonth = (): string => new Date().toISOString().substring(0, 7);

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLongLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function shortDate(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}

function dueDateISO(month: string, dueDay: number): string {
  return `${month}-${String(clampDueDay(dueDay, month)).padStart(2, '0')}`;
}

function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((Date.parse(toISO) - Date.parse(fromISO)) / 86_400_000);
}

interface Row {
  liability: FinancialLiability;
  status: MonthStatus;
  label: string;
  monthPayments: FinancialPayment[];
  instalmentDisplay: string | null;
  instalmentValue: number;
  dueLabel: string;
  paidOnLabel: string;
  receiptAction: {
    kind: 'view' | 'upload' | 'log' | 'none';
    receipt?: FinancialReceipt;
  };
}

export const MonthlyTrackerView: React.FC<Props> = ({
  liabilities,
  payments,
  receipts,
  currency,
  onBack,
  onSavePayment,
  onViewReceipt,
}) => {
  const [month, setMonth] = useState<string>(currentMonth);
  const [filter, setFilter] = useState<Filter>('all');
  const [modal, setModal] = useState<ModalState>({ open: false });
  const today = todayISO();

  const openAddPayment = () => setModal({ open: true, month });
  const openLogPayment = (liabilityId: string, forMonth: string) =>
    setModal({ open: true, liabilityId, month: forMonth });
  const openUploadReceipt = (liabilityId: string, forMonth: string) =>
    setModal({ open: true, liabilityId, month: forMonth });
  const closeModal = () => setModal({ open: false });

  const receiptById = useMemo(() => {
    const m = new Map<string, FinancialReceipt>();
    for (const r of receipts) m.set(r.id, r);
    return m;
  }, [receipts]);

  const rows: Row[] = useMemo(() => {
    const trackable = liabilities.filter(isTrackable);
    return trackable.map(liability => {
      const status = computeMonthStatus({ liability, payments, month, today });
      const monthPayments = payments.filter(p =>
        p.liabilityId === liability.id
        && p.kind === 'regular'
        && p.forMonth === month
      );

      const instalmentValue = liability.type === 'Credit Card'
        ? monthPayments.reduce((s, p) => s + p.amount, 0)
        : (liability.monthlyInstalment ?? 0);
      const instalmentDisplay = liability.type === 'Credit Card'
        ? (monthPayments.length > 0 ? formatCurrency(instalmentValue, currency) : null)
        : formatCurrency(instalmentValue, currency);

      const dueLabel = liability.dueDay
        ? shortDate(dueDateISO(month, liability.dueDay))
        : '—';

      let label: string;
      let paidOnLabel: string;
      let receiptAction: Row['receiptAction'] = { kind: 'none' };
      const lastPayment = monthPayments
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date))
        .at(-1);

      switch (status) {
        case 'paid': {
          label = 'Paid, receipt attached';
          paidOnLabel = lastPayment ? shortDate(lastPayment.date) : '—';
          const receipt = lastPayment?.receiptId ? receiptById.get(lastPayment.receiptId) : undefined;
          receiptAction = receipt
            ? { kind: 'view', receipt }
            : { kind: 'none' };
          break;
        }
        case 'paid-missing-receipt': {
          label = 'Paid, receipt missing';
          paidOnLabel = lastPayment ? shortDate(lastPayment.date) : '—';
          receiptAction = { kind: 'upload' };
          break;
        }
        case 'overdue': {
          const due = liability.dueDay ? dueDateISO(month, liability.dueDay) : null;
          const days = due ? Math.max(1, daysBetween(due, today)) : 0;
          label = days > 0 ? `Overdue, ${days} day${days !== 1 ? 's' : ''}` : 'Overdue';
          paidOnLabel = 'Not paid';
          receiptAction = { kind: 'log' };
          break;
        }
        case 'upcoming': {
          const due = liability.dueDay ? dueDateISO(month, liability.dueDay) : null;
          const sameMonth = month === currentMonth();
          const days = due ? daysBetween(today, due) : 0;
          if (sameMonth && due && days >= 0) {
            label = days === 0 ? 'Due today' : `Due in ${days} day${days !== 1 ? 's' : ''}`;
          } else {
            label = 'Upcoming';
          }
          paidOnLabel = 'Not yet';
          receiptAction = { kind: 'log' };
          break;
        }
        case 'not-applicable':
        default: {
          label = 'Not applicable';
          paidOnLabel = '—';
          receiptAction = { kind: 'none' };
          break;
        }
      }

      return {
        liability,
        status,
        label,
        monthPayments,
        instalmentDisplay,
        instalmentValue,
        dueLabel,
        paidOnLabel,
        receiptAction,
      };
    });
  }, [liabilities, payments, month, today, receiptById, currency]);

  const needsAttentionRows = rows.filter(r =>
    r.status === 'overdue' || r.status === 'paid-missing-receipt'
  );
  const visibleRows = filter === 'all' ? rows : needsAttentionRows;

  // Summaries (based on all trackable rows, not the current filter)
  const totalDue = rows.reduce((s, r) => s + (r.liability.monthlyInstalment ?? 0), 0);
  const paidRows = rows.filter(r => r.status === 'paid' || r.status === 'paid-missing-receipt');
  const paidSoFar = paidRows.reduce((s, r) => s + (r.liability.monthlyInstalment ?? 0), 0);
  const leftToPay = Math.max(0, totalDue - paidSoFar);
  const paidPercent = totalDue > 0 ? Math.min(100, Math.round((paidSoFar / totalDue) * 100)) : 0;

  const missingRows = rows.filter(r => r.status === 'paid-missing-receipt');
  const overdueRows = rows.filter(r => r.status === 'overdue');
  const overdueTotal = overdueRows.reduce((s, r) => s + (r.liability.monthlyInstalment ?? 0), 0);

  const missingFirstName = missingRows[0]?.liability.name ?? '';
  const missingExtra = missingRows.length > 1 ? ` +${missingRows.length - 1} more` : '';
  const overdueFirstName = overdueRows[0]?.liability.name ?? '';
  const overdueExtra = overdueRows.length > 1 ? ` +${overdueRows.length - 1} more` : '';
  const overdueFirstDays = overdueRows[0]
    ? Math.max(1, daysBetween(dueDateISO(month, overdueRows[0].liability.dueDay ?? 1), today))
    : 0;

  const totalInstalmentShown = visibleRows.reduce((s, r) => s + (r.liability.monthlyInstalment ?? 0), 0);
  const label = monthLongLabel(month);

  return (
    <div className="space-y-6 pb-16">
      {/* Header */}
      <div className="space-y-2">
        <button onClick={onBack} className="text-sm text-primary-500 hover:text-primary-700 font-bold flex items-center gap-1 min-h-11">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
          Financials
        </button>
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-primary-900">Monthly tracker</h1>
            <p className="text-primary-400 text-sm mt-1">See which loans are paid this month and which receipts are still missing.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-white rounded-xl border border-primary-200 p-1">
              <button
                onClick={() => setMonth(shiftMonth(month, -1))}
                aria-label="Previous month"
                className="p-2 rounded-lg hover:bg-primary-50 text-primary-600 min-h-11 min-w-11 flex items-center justify-center"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
              </button>
              <span className="px-3 font-bold text-primary-900 text-sm min-w-[8.5rem] text-center tabular-nums">{label}</span>
              <button
                onClick={() => setMonth(shiftMonth(month, 1))}
                aria-label="Next month"
                className="p-2 rounded-lg hover:bg-primary-50 text-primary-600 min-h-11 min-w-11 flex items-center justify-center"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" /></svg>
              </button>
            </div>
            <button
              onClick={() => setMonth(currentMonth())}
              className="px-4 py-2.5 rounded-xl border border-primary-200 bg-white text-primary-700 text-sm font-bold hover:bg-primary-50 min-h-11"
            >
              This month
            </button>
            <button
              onClick={openAddPayment}
              className="px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 transition-colors shadow-lg shadow-primary-100 flex items-center gap-1.5 min-h-11"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 4v16m8-8H4" /></svg>
              Add payment
            </button>
          </div>
        </div>
      </div>

      {/* Summary cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-primary-100 space-y-1">
          <p className="text-xs font-bold text-primary-400">Due this month</p>
          <p className="text-2xl font-black text-primary-900 tabular-nums">{formatCurrency(totalDue, currency)}</p>
          <p className="text-xs text-primary-400">Across {rows.length} loan{rows.length !== 1 ? 's' : ''}</p>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-primary-100 space-y-2">
          <p className="text-xs font-bold text-primary-400">Paid so far</p>
          <p className="text-2xl font-black text-primary-900 tabular-nums">{formatCurrency(paidSoFar, currency)}</p>
          <div className="w-full bg-primary-100 rounded-full h-1.5">
            <div className="bg-emerald-500 h-1.5 rounded-full transition-all" style={{ width: `${paidPercent}%` }} aria-label={`${paidPercent}% paid`}></div>
          </div>
          <p className="text-xs text-primary-400">
            {paidRows.length} of {rows.length} loan{rows.length !== 1 ? 's' : ''} paid · {formatCurrency(leftToPay, currency)} left
          </p>
        </div>

        <button
          type="button"
          onClick={() => missingRows.length > 0 && setFilter('needs-attention')}
          disabled={missingRows.length === 0}
          className="bg-white rounded-3xl p-5 border border-primary-100 space-y-1 text-left disabled:cursor-default enabled:hover:border-amber-300 enabled:hover:shadow-md transition-all"
        >
          <p className="text-xs font-bold text-primary-400">Receipts missing</p>
          <p className={`text-2xl font-black tabular-nums ${missingRows.length > 0 ? 'text-amber-700' : 'text-primary-900'}`}>
            {missingRows.length} payment{missingRows.length !== 1 ? 's' : ''}
          </p>
          <p className="text-xs text-primary-400 truncate">
            {missingRows.length > 0
              ? <>{missingFirstName}{missingExtra} · <span className="text-primary-600 font-bold underline">Show it</span></>
              : 'All logged payments have a receipt'}
          </p>
        </button>

        <div className="bg-white rounded-3xl p-5 border border-primary-100 space-y-1">
          <p className="text-xs font-bold text-primary-400">Overdue</p>
          <p className={`text-2xl font-black tabular-nums ${overdueRows.length > 0 ? 'text-red-700' : 'text-primary-900'}`}>
            {formatCurrency(overdueTotal, currency)}
          </p>
          <p className="text-xs text-primary-400 truncate">
            {overdueRows.length > 0
              ? `${overdueFirstName}${overdueExtra} · ${overdueFirstDays} day${overdueFirstDays !== 1 ? 's' : ''} late`
              : 'Nothing overdue — nice.'}
          </p>
        </div>
      </section>

      {/* Table */}
      <section className="bg-white rounded-3xl shadow-xl border border-primary-100 overflow-hidden">
        <div className="p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-primary-100">
          <div>
            <h2 className="text-lg font-bold text-primary-900">Loans in {label}</h2>
            <p className="text-primary-400 text-xs mt-1">Status uses each loan's instalment and due day, checked against logged payments.</p>
          </div>
          <div className="flex gap-1 bg-primary-50 p-1 rounded-xl self-start">
            <button
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors min-h-9 ${filter === 'all' ? 'bg-primary-900 text-white' : 'text-primary-500 hover:text-primary-700'}`}
            >
              All {rows.length}
            </button>
            <button
              onClick={() => setFilter('needs-attention')}
              disabled={needsAttentionRows.length === 0}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors min-h-9 ${filter === 'needs-attention' ? 'bg-primary-900 text-white' : 'text-primary-500 hover:text-primary-700 disabled:text-primary-300 disabled:hover:text-primary-300'}`}
            >
              Needs attention {needsAttentionRows.length}
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-primary-400 font-medium">No trackable loans yet.</p>
            <p className="text-primary-400 text-sm">Add a Loan or Credit Card in <span className="font-bold">Financials → Liabilities</span> with a monthly instalment and due day.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] tabular-nums text-sm">
              <thead>
                <tr className="text-[10px] font-bold text-primary-400 uppercase tracking-wider border-b border-primary-100 bg-primary-50/60">
                  <th className="text-left p-4 sticky left-0 bg-primary-50/95 z-10">Loan</th>
                  <th className="text-left p-4 whitespace-nowrap">Due</th>
                  <th className="text-right p-4 whitespace-nowrap">Instalment</th>
                  <th className="text-left p-4">Status</th>
                  <th className="text-left p-4 whitespace-nowrap">Paid on</th>
                  <th className="text-right p-4">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-primary-100">
                {visibleRows.map(row => (
                  <tr key={row.liability.id} className="hover:bg-primary-50/40">
                    <td className="p-4 sticky left-0 bg-white z-10">
                      <div className="font-bold text-primary-900 whitespace-nowrap">{row.liability.name || 'Unnamed'}</div>
                      {row.liability.lender && (
                        <div className="text-xs text-primary-400 whitespace-nowrap">{row.liability.lender}</div>
                      )}
                    </td>
                    <td className="p-4 text-primary-700 whitespace-nowrap">{row.dueLabel}</td>
                    <td className="p-4 text-right text-primary-900 font-bold whitespace-nowrap">
                      {row.instalmentDisplay ?? <span className="text-primary-400 font-medium">Variable</span>}
                    </td>
                    <td className="p-4">
                      <StatusChip status={row.status} label={row.label} />
                    </td>
                    <td className="p-4 text-primary-600 whitespace-nowrap">{row.paidOnLabel}</td>
                    <td className="p-4 text-right">
                      {row.receiptAction.kind === 'view' && row.receiptAction.receipt && (
                        <button
                          onClick={() => onViewReceipt(row.receiptAction.receipt!.id)}
                          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold border border-primary-200 bg-white text-primary-700 hover:bg-primary-50 min-h-9"
                          aria-label={`View receipt ${row.receiptAction.receipt.fileName}`}
                        >
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-50 text-red-700">
                            {mimeTag(row.receiptAction.receipt.mimeType)}
                          </span>
                          <span>View</span>
                        </button>
                      )}
                      {row.receiptAction.kind === 'upload' && (
                        <button
                          onClick={() => openUploadReceipt(row.liability.id, month)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-primary-600 text-white hover:bg-primary-700 shadow-lg shadow-primary-100 min-h-9"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5-5m0 0l5 5m-5-5v12" /></svg>
                          Upload receipt
                        </button>
                      )}
                      {row.receiptAction.kind === 'log' && (
                        <button
                          onClick={() => openLogPayment(row.liability.id, month)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border border-primary-200 bg-white text-primary-700 hover:bg-primary-50 min-h-9"
                        >
                          Log payment
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {visibleRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-primary-400 text-sm">
                      Nothing needs attention this month.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="border-t border-primary-100 bg-primary-50/60 font-bold text-sm">
                  <td className="p-4 sticky left-0 bg-primary-50/95 z-10">Total</td>
                  <td></td>
                  <td className="p-4 text-right text-primary-900 whitespace-nowrap">{formatCurrency(totalInstalmentShown, currency)}</td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <YearView
        liabilities={liabilities}
        payments={payments}
        selectedMonth={month}
        today={today}
        onPickMonth={setMonth}
      />

      <AddPaymentModal
        open={modal.open}
        onClose={closeModal}
        liabilities={liabilities}
        receipts={receipts}
        currency={currency}
        initialLiabilityId={modal.liabilityId}
        initialMonth={modal.month}
        onSave={onSavePayment}
      />
    </div>
  );
};

// --- Year view --------------------------------------------------------------

const YearView: React.FC<{
  liabilities: FinancialLiability[];
  payments: FinancialPayment[];
  selectedMonth: string;
  today: string;
  onPickMonth: (ym: string) => void;
}> = ({ liabilities, payments, selectedMonth, today, onPickMonth }) => {
  const year = selectedMonth.slice(0, 4);
  const trackable = useMemo(() => liabilities.filter(isTrackable), [liabilities]);

  // Precompute status per (liability, monthIndex 0-11).
  const grid = useMemo(() => {
    return trackable.map(l => {
      const months = MONTH_HEADERS.map((_, i) => {
        const ym = `${year}-${String(i + 1).padStart(2, '0')}`;
        const status = computeMonthStatus({ liability: l, payments, month: ym, today });
        return { ym, status };
      });
      return { liability: l, months };
    });
  }, [trackable, payments, year, today]);

  // Totals across the year (for the "N receipts missing · N unpaid months" subhead).
  const missingCount = grid.reduce((n, row) => n + row.months.filter(m => m.status === 'paid-missing-receipt').length, 0);
  const unpaidMonths = grid.reduce((n, row) => n + row.months.filter(m => m.status === 'overdue').length, 0);

  const currentMonthIdx = today.slice(0, 4) === year ? Number(today.slice(5, 7)) - 1 : -1;
  const selectedMonthIdx = selectedMonth.slice(0, 4) === year ? Number(selectedMonth.slice(5, 7)) - 1 : -1;

  if (trackable.length === 0) return null;

  return (
    <section className="bg-white rounded-3xl shadow-xl border border-primary-100 overflow-hidden">
      <div className="p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-primary-100">
        <div>
          <h2 className="text-lg font-bold text-primary-900">Year view · {year}</h2>
          <p className="text-primary-400 text-xs mt-1">Pick a month to jump to it. Gaps show up as warning marks.</p>
        </div>
        <p className="text-xs font-bold text-primary-500 tabular-nums">
          {missingCount} receipt{missingCount !== 1 ? 's' : ''} missing · {unpaidMonths} unpaid month{unpaidMonths !== 1 ? 's' : ''}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="text-[10px] font-bold text-primary-400 uppercase tracking-wider border-b border-primary-100 bg-primary-50/60">
              <th className="text-left p-3 sticky left-0 bg-primary-50/95 z-10 w-48">Loan</th>
              {MONTH_HEADERS.map((m, i) => (
                <th
                  key={m}
                  className={`p-2 text-center ${i === selectedMonthIdx ? 'bg-primary-100 text-primary-700' : ''}`}
                >
                  <button
                    onClick={() => onPickMonth(`${year}-${String(i + 1).padStart(2, '0')}`)}
                    aria-label={`Jump to ${m} ${year}`}
                    className="min-h-11 min-w-11 rounded-lg hover:bg-primary-100 px-2"
                  >
                    {m.toUpperCase()}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-primary-100">
            {grid.map(row => (
              <tr key={row.liability.id} className="hover:bg-primary-50/30">
                <td className="p-3 sticky left-0 bg-white z-10">
                  <div className="font-bold text-primary-900 whitespace-nowrap">{row.liability.name || 'Unnamed'}</div>
                  {row.liability.lender && (
                    <div className="text-xs text-primary-400 whitespace-nowrap">{row.liability.lender}</div>
                  )}
                </td>
                {row.months.map((cell, i) => (
                  <td
                    key={cell.ym}
                    className={`p-1 text-center ${i === selectedMonthIdx ? 'bg-primary-100/50' : ''}`}
                  >
                    <StatusDot
                      status={cell.status}
                      label={`${row.liability.name || 'Unnamed'} — ${MONTH_HEADERS[i]} ${year} — ${STATIC_STATUS_LABEL[cell.status]}`}
                      onClick={() => onPickMonth(cell.ym)}
                      highlighted={i === currentMonthIdx}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <div className="p-6 border-t border-primary-100 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium text-primary-600">
        <LegendItem status="paid"                 label="Paid, receipt attached" />
        <LegendItem status="paid-missing-receipt" label="Paid, receipt missing" />
        <LegendItem status="overdue"              label="Overdue, nothing logged" />
        <LegendItem status="upcoming"             label="Upcoming" />
        <LegendItem status="not-applicable"       label="No instalment due" />
      </div>
    </section>
  );
};

const LegendItem: React.FC<{ status: MonthStatus; label: string }> = ({ status, label }) => (
  <span className="inline-flex items-center gap-2">
    <StatusDot status={status} label={label} />
    <span>{label}</span>
  </span>
);

function mimeTag(mime: string): string {
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'image/png') return 'PNG';
  if (mime === 'image/jpeg') return 'JPG';
  return 'FILE';
}
