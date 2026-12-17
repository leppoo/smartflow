import React, { useMemo, useState } from 'react';
import {
  FinancialLiability,
  FinancialPayment,
  FinancialReceipt,
} from '../types';
import { formatCurrency } from '../utils/invoice';
import { formatReceiptSize } from '../utils/receipts';
import { ThumbnailImage } from './ThumbnailImage';
import { Modal } from './Modal';

interface Props {
  liabilities: FinancialLiability[];
  payments: FinancialPayment[];
  receipts: FinancialReceipt[];
  currency: string;
  onBack: () => void;
  onViewReceipt: (receiptId: string) => void;
  onDeletePayment: (paymentId: string) => void;
}

type Tab = 'gallery' | 'history';
type ReceiptFilter = 'all' | 'has' | 'missing';

const monthLabel = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};

const shortDate = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
};

export const ReceiptsView: React.FC<Props> = ({
  liabilities,
  payments,
  receipts,
  currency,
  onBack,
  onViewReceipt,
  onDeletePayment,
}) => {
  const [tab, setTab] = useState<Tab>('gallery');
  const [liabilityFilter, setLiabilityFilter] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [receiptFilter, setReceiptFilter] = useState<ReceiptFilter>('all');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const pendingDeletePayment = pendingDeleteId
    ? payments.find(p => p.id === pendingDeleteId) ?? null
    : null;
  const pendingDeleteLiability = pendingDeletePayment
    ? liabilities.find(l => l.id === pendingDeletePayment.liabilityId)
    : null;
  const pendingDeleteReceipt = pendingDeletePayment?.receiptId
    ? receipts.find(r => r.id === pendingDeletePayment.receiptId)
    : null;
  // Shared receipt check: can only orphan-delete the receipt blob if no
  // other payment references it. The confirm copy adapts to this.
  const pendingDeleteReceiptIsShared = pendingDeletePayment?.receiptId
    ? payments.some(p => p.id !== pendingDeletePayment.id && p.receiptId === pendingDeletePayment.receiptId)
    : false;

  const liabilityById = useMemo(() => {
    const m = new Map<string, FinancialLiability>();
    for (const l of liabilities) m.set(l.id, l);
    return m;
  }, [liabilities]);

  const receiptById = useMemo(() => {
    const m = new Map<string, FinancialReceipt>();
    for (const r of receipts) m.set(r.id, r);
    return m;
  }, [receipts]);

  return (
    <div className="space-y-6 pb-16">
      <div className="space-y-2">
        <button onClick={onBack} className="text-sm text-primary-500 hover:text-primary-700 font-bold flex items-center gap-1 min-h-11">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
          Dashboard
        </button>
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-primary-900">Receipts</h1>
          <p className="text-primary-400 text-sm mt-1">Everything you've attached, and every payment logged.</p>
        </div>
      </div>

      <div className="flex gap-1 bg-primary-50 p-1 rounded-xl self-start inline-flex">
        <button
          onClick={() => setTab('gallery')}
          className={`px-4 py-2 rounded-lg text-sm font-bold transition-colors min-h-11 ${tab === 'gallery' ? 'bg-white text-primary-900 shadow-sm' : 'text-primary-500 hover:text-primary-700'}`}
        >
          Gallery
        </button>
        <button
          onClick={() => setTab('history')}
          className={`px-4 py-2 rounded-lg text-sm font-bold transition-colors min-h-11 ${tab === 'history' ? 'bg-white text-primary-900 shadow-sm' : 'text-primary-500 hover:text-primary-700'}`}
        >
          Payment history
        </button>
      </div>

      {/* Filters */}
      <section className="bg-white rounded-3xl p-5 border border-primary-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">Loan</label>
          <select
            value={liabilityFilter}
            onChange={e => setLiabilityFilter(e.target.value)}
            className="w-full rounded-xl border border-primary-200 p-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
          >
            <option value="">All loans</option>
            {liabilities.map(l => (
              <option key={l.id} value={l.id}>
                {l.name || 'Unnamed'}{l.lender ? ` · ${l.lender}` : ''}
              </option>
            ))}
          </select>
        </div>
        {tab === 'history' && (
          <>
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={e => setDateFrom(e.target.value)}
                className="w-full rounded-xl border border-primary-200 p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={e => setDateTo(e.target.value)}
                className="w-full rounded-xl border border-primary-200 p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">Receipt</label>
              <select
                value={receiptFilter}
                onChange={e => setReceiptFilter(e.target.value as ReceiptFilter)}
                className="w-full rounded-xl border border-primary-200 p-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
              >
                <option value="all">Any</option>
                <option value="has">Has receipt</option>
                <option value="missing">Missing receipt</option>
              </select>
            </div>
          </>
        )}
      </section>

      {tab === 'gallery' ? (
        <Gallery
          payments={payments}
          receipts={receipts}
          liabilityById={liabilityById}
          receiptById={receiptById}
          currency={currency}
          liabilityFilter={liabilityFilter}
          onViewReceipt={onViewReceipt}
        />
      ) : (
        <History
          payments={payments}
          liabilityById={liabilityById}
          receiptById={receiptById}
          currency={currency}
          liabilityFilter={liabilityFilter}
          dateFrom={dateFrom}
          dateTo={dateTo}
          receiptFilter={receiptFilter}
          onViewReceipt={onViewReceipt}
          onRequestDelete={setPendingDeleteId}
        />
      )}

      <Modal
        isOpen={!!pendingDeletePayment}
        onClose={() => setPendingDeleteId(null)}
        title="Delete payment"
        subtitle={pendingDeleteLiability?.name || 'Unknown loan'}
      >
        {pendingDeletePayment && (
          <>
            <div className="p-6 space-y-3 text-sm text-primary-700">
              <p>
                This removes the <span className="font-bold">{formatCurrency(pendingDeletePayment.amount, currency)}</span>
                {' '}payment logged on <span className="font-bold">{shortDate(pendingDeletePayment.date)}</span>
                {' '}covering <span className="font-bold">{monthLabel(pendingDeletePayment.forMonth)}</span>.
              </p>
              {pendingDeletePayment.kind === 'opening' && (
                <p className="p-3 rounded-xl bg-amber-50 text-amber-800 border border-amber-100 text-xs">
                  This is the <span className="font-bold">opening balance</span> carried over when payments were first enabled.
                  Deleting it drops the loan's "paid so far" by {formatCurrency(pendingDeletePayment.amount, currency)}.
                </p>
              )}
              {pendingDeleteReceipt && !pendingDeleteReceiptIsShared && (
                <p className="text-xs text-primary-500">
                  The attached receipt (<span className="font-bold">{pendingDeleteReceipt.fileName}</span>) will also
                  be removed from browser storage — no other payment references it.
                </p>
              )}
              {pendingDeleteReceipt && pendingDeleteReceiptIsShared && (
                <p className="text-xs text-primary-500">
                  The attached receipt (<span className="font-bold">{pendingDeleteReceipt.fileName}</span>) is shared
                  with another payment and will be kept.
                </p>
              )}
            </div>
            <div className="p-6 bg-primary-50 border-t border-primary-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                onClick={() => setPendingDeleteId(null)}
                className="px-6 py-3 rounded-xl text-primary-600 font-bold hover:bg-primary-100 transition-colors min-h-11"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  onDeletePayment(pendingDeletePayment.id);
                  setPendingDeleteId(null);
                }}
                className="px-6 py-3 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 transition-colors min-h-11"
              >
                Delete payment
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
};

// --- Gallery ----------------------------------------------------------------

const Gallery: React.FC<{
  payments: FinancialPayment[];
  receipts: FinancialReceipt[];
  liabilityById: Map<string, FinancialLiability>;
  receiptById: Map<string, FinancialReceipt>;
  currency: string;
  liabilityFilter: string;
  onViewReceipt: (receiptId: string) => void;
}> = ({ payments, liabilityById, receiptById, currency, liabilityFilter, onViewReceipt }) => {
  // Only payments that actually have a receipt attached land in the gallery.
  const items = useMemo(() => {
    return payments
      .filter(p => p.receiptId && receiptById.has(p.receiptId))
      .filter(p => !liabilityFilter || p.liabilityId === liabilityFilter)
      .map(p => ({
        payment: p,
        receipt: receiptById.get(p.receiptId!)!,
        liability: liabilityById.get(p.liabilityId),
      }));
  }, [payments, receiptById, liabilityById, liabilityFilter]);

  // Group by forMonth, newest month first.
  const grouped = useMemo(() => {
    const map = new Map<string, typeof items>();
    for (const item of items) {
      const arr = map.get(item.payment.forMonth) ?? [];
      arr.push(item);
      map.set(item.payment.forMonth, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [items]);

  if (items.length === 0) {
    return (
      <section className="bg-white rounded-3xl p-10 border border-primary-100 text-center">
        <p className="text-primary-400 font-medium">No receipts yet.</p>
        <p className="text-primary-400 text-sm">Upload one from the Monthly tracker and it'll show up here, grouped by month.</p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {grouped.map(([month, group]) => (
        <section key={month} className="bg-white rounded-3xl p-6 border border-primary-100 space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-bold text-primary-900">{monthLabel(month)}</h2>
            <p className="text-xs font-bold text-primary-400">{group.length} receipt{group.length !== 1 ? 's' : ''}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {group.map(({ payment, receipt, liability }) => (
              <button
                key={payment.id}
                onClick={() => onViewReceipt(receipt.id)}
                className="group text-left rounded-2xl border border-primary-100 bg-primary-50/30 hover:bg-primary-50 hover:border-primary-200 overflow-hidden transition-all"
                title={`${receipt.fileName} · ${formatReceiptSize(receipt.size)}`}
              >
                <div className="aspect-[3/4] bg-white border-b border-primary-100 overflow-hidden">
                  <ThumbnailImage
                    receiptId={receipt.id}
                    mimeType={receipt.mimeType}
                    alt={receipt.fileName}
                    className="w-full h-full"
                  />
                </div>
                <div className="p-3 space-y-1">
                  <p className="text-sm font-bold text-primary-900 truncate">{liability?.name ?? 'Unknown loan'}</p>
                  {liability?.lender && <p className="text-xs text-primary-400 truncate">{liability.lender}</p>}
                  <div className="flex items-center justify-between text-[10px] text-primary-500 pt-1">
                    <span className="font-black px-1.5 py-0.5 rounded bg-red-50 text-red-700">{mimeTag(receipt.mimeType)}</span>
                    <span className="font-bold tabular-nums">{formatCurrency(payment.amount, currency)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};

// --- History ----------------------------------------------------------------

const History: React.FC<{
  payments: FinancialPayment[];
  liabilityById: Map<string, FinancialLiability>;
  receiptById: Map<string, FinancialReceipt>;
  currency: string;
  liabilityFilter: string;
  dateFrom: string;
  dateTo: string;
  receiptFilter: ReceiptFilter;
  onViewReceipt: (receiptId: string) => void;
  onRequestDelete: (paymentId: string) => void;
}> = ({ payments, liabilityById, receiptById, currency, liabilityFilter, dateFrom, dateTo, receiptFilter, onViewReceipt, onRequestDelete }) => {
  // Opening payments are shown too — they're part of the history — but tagged so
  // the user can tell them apart from regular logged payments.
  const rows = useMemo(() => {
    return payments
      .filter(p => !liabilityFilter || p.liabilityId === liabilityFilter)
      .filter(p => !dateFrom || p.date >= dateFrom)
      .filter(p => !dateTo || p.date <= dateTo)
      .filter(p => {
        if (receiptFilter === 'has') return !!p.receiptId;
        if (receiptFilter === 'missing') return p.kind === 'regular' && !p.receiptId;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [payments, liabilityFilter, dateFrom, dateTo, receiptFilter]);

  if (rows.length === 0) {
    return (
      <section className="bg-white rounded-3xl p-10 border border-primary-100 text-center">
        <p className="text-primary-400 font-medium">No payments match these filters.</p>
      </section>
    );
  }

  return (
    <section className="bg-white rounded-3xl border border-primary-100 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm tabular-nums">
          <thead>
            <tr className="text-[10px] font-bold text-primary-400 uppercase tracking-wider border-b border-primary-100 bg-primary-50/60">
              <th className="text-left p-4">Date</th>
              <th className="text-left p-4">Loan</th>
              <th className="text-left p-4">Covers</th>
              <th className="text-right p-4">Amount</th>
              <th className="text-left p-4">Reference</th>
              <th className="text-right p-4">Receipt</th>
              <th className="p-4 w-10"><span className="sr-only">Delete</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-primary-100">
            {rows.map(p => {
              const liability = liabilityById.get(p.liabilityId);
              const receipt = p.receiptId ? receiptById.get(p.receiptId) : undefined;
              return (
                <tr key={p.id} className="hover:bg-primary-50/40">
                  <td className="p-4 whitespace-nowrap text-primary-700">{shortDate(p.date)}</td>
                  <td className="p-4">
                    <div className="font-bold text-primary-900 whitespace-nowrap">{liability?.name ?? 'Unknown'}</div>
                    {liability?.lender && <div className="text-xs text-primary-400 whitespace-nowrap">{liability.lender}</div>}
                    {p.kind === 'opening' && (
                      <span className="text-[10px] font-bold text-primary-400 uppercase tracking-wider">Opening balance</span>
                    )}
                  </td>
                  <td className="p-4 whitespace-nowrap text-primary-600">{monthLabel(p.forMonth)}</td>
                  <td className="p-4 text-right font-bold text-primary-900 whitespace-nowrap">{formatCurrency(p.amount, currency)}</td>
                  <td className="p-4 text-primary-500 max-w-[12rem] truncate" title={p.referenceNo || ''}>{p.referenceNo || '—'}</td>
                  <td className="p-4 text-right">
                    {receipt ? (
                      <button
                        onClick={() => onViewReceipt(receipt.id)}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-bold border border-primary-200 bg-white text-primary-700 hover:bg-primary-50 min-h-9"
                      >
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-50 text-red-700">{mimeTag(receipt.mimeType)}</span>
                        View
                      </button>
                    ) : p.kind === 'opening' ? (
                      <span className="text-xs text-primary-300">—</span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700">
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-500 text-white">
                          <svg viewBox="0 0 24 24" className="w-2.5 h-2.5" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M12 7v6m0 3.5h.01" /></svg>
                        </span>
                        Missing
                      </span>
                    )}
                  </td>
                  <td className="p-2 text-right">
                    <button
                      onClick={() => onRequestDelete(p.id)}
                      className="p-2 rounded-lg text-primary-300 hover:text-red-600 hover:bg-red-50 transition-colors min-h-9 min-w-9 inline-flex items-center justify-center"
                      aria-label={`Delete payment of ${formatCurrency(p.amount, currency)} on ${shortDate(p.date)}`}
                      title="Delete payment"
                    >
                      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};

function mimeTag(mime: string): string {
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'image/png') return 'PNG';
  if (mime === 'image/jpeg') return 'JPG';
  return 'FILE';
}
