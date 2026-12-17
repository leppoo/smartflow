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

// --- Gallery (calendar) -----------------------------------------------------

interface GalleryItem {
  payment: FinancialPayment;
  receipt: FinancialReceipt;
  liability: FinancialLiability | undefined;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const currentMonth = () => new Date().toISOString().substring(0, 7);

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface CalendarCell {
  iso: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

// 6-week grid covering the target month, Monday-start, with leading / trailing
// days from adjacent months shown muted so weeks always span 7 real dates.
function buildCalendarGrid(ym: string, todayIso: string): CalendarCell[][] {
  const [y, m] = ym.split('-').map(Number);
  const firstOfMonth = new Date(y, m - 1, 1);
  // getDay(): 0=Sun..6=Sat. Shift so Monday=0..Sunday=6.
  const firstWeekday = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(y, m - 1, 1 - firstWeekday);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    const iso = toIso(d);
    cells.push({
      iso,
      day: d.getDate(),
      inMonth: d.getMonth() === m - 1,
      isToday: iso === todayIso,
    });
  }
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

const Gallery: React.FC<{
  payments: FinancialPayment[];
  receipts: FinancialReceipt[];
  liabilityById: Map<string, FinancialLiability>;
  receiptById: Map<string, FinancialReceipt>;
  currency: string;
  liabilityFilter: string;
  onViewReceipt: (receiptId: string) => void;
}> = ({ payments, liabilityById, receiptById, currency, liabilityFilter, onViewReceipt }) => {
  const [month, setMonth] = useState<string>(currentMonth);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const todayIso = toIso(new Date());

  // Opening payments carry a synthetic date and aren't real upload events,
  // so they're excluded from the calendar.
  const items: GalleryItem[] = useMemo(() => {
    return payments
      .filter(p => p.kind === 'regular' && p.receiptId && receiptById.has(p.receiptId))
      .filter(p => !liabilityFilter || p.liabilityId === liabilityFilter)
      .map(p => ({
        payment: p,
        receipt: receiptById.get(p.receiptId!)!,
        liability: liabilityById.get(p.liabilityId),
      }));
  }, [payments, receiptById, liabilityById, liabilityFilter]);

  // Plot by payment.date (date paid) rather than forMonth — the calendar
  // shows "when the receipt was captured", not "which bill it was for".
  const itemsByDate = useMemo(() => {
    const map = new Map<string, GalleryItem[]>();
    for (const item of items) {
      const arr = map.get(item.payment.date) ?? [];
      arr.push(item);
      map.set(item.payment.date, arr);
    }
    return map;
  }, [items]);

  const grid = useMemo(() => buildCalendarGrid(month, todayIso), [month, todayIso]);

  const monthLabelText = monthLabel(month);
  const monthItems = items.filter(item => item.payment.date.startsWith(month));

  const dayDetail = openDay ? { iso: openDay, items: itemsByDate.get(openDay) ?? [] } : null;

  return (
    <section className="bg-white rounded-3xl border border-primary-100 overflow-hidden">
      <div className="p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-primary-100">
        <div>
          <h2 className="text-lg font-bold text-primary-900">{monthLabelText}</h2>
          <p className="text-primary-400 text-xs mt-1">
            {monthItems.length === 0
              ? 'No receipts captured this month.'
              : `${monthItems.length} receipt${monthItems.length !== 1 ? 's' : ''} captured this month. Tap a day for details.`}
          </p>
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
            <span className="px-3 font-bold text-primary-900 text-sm min-w-[8.5rem] text-center tabular-nums">{monthLabelText}</span>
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
            className="px-3 py-2 rounded-xl border border-primary-200 bg-white text-primary-700 text-xs font-bold hover:bg-primary-50 min-h-11"
          >
            This month
          </button>
        </div>
      </div>

      <div className="p-4 sm:p-6">
        <div className="grid grid-cols-7 gap-1 sm:gap-2 mb-2">
          {WEEKDAYS.map(d => (
            <div key={d} className="text-[10px] font-bold text-primary-400 uppercase tracking-wider text-center">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {grid.flat().map(cell => (
            <DayCell
              key={cell.iso}
              cell={cell}
              items={itemsByDate.get(cell.iso) ?? []}
              onViewReceipt={onViewReceipt}
              onOpenDay={() => setOpenDay(cell.iso)}
            />
          ))}
        </div>
      </div>

      {dayDetail && (
        <Modal
          isOpen={!!dayDetail}
          onClose={() => setOpenDay(null)}
          title={formatDayHeading(dayDetail.iso)}
          subtitle={`${dayDetail.items.length} receipt${dayDetail.items.length !== 1 ? 's' : ''} captured`}
        >
          <div className="p-6 space-y-3">
            {dayDetail.items.length === 0 ? (
              <p className="text-primary-400 text-sm text-center py-6">Nothing captured on this day.</p>
            ) : (
              dayDetail.items.map(item => (
                <button
                  key={item.payment.id}
                  onClick={() => { onViewReceipt(item.receipt.id); setOpenDay(null); }}
                  className="flex items-center gap-3 p-3 rounded-xl border border-primary-100 hover:border-primary-300 hover:bg-primary-50/40 w-full text-left transition-colors"
                >
                  <div className="w-14 h-14 flex-shrink-0 rounded-lg overflow-hidden bg-primary-50 border border-primary-100">
                    <ThumbnailImage
                      receiptId={item.receipt.id}
                      diskName={item.receipt.fileName}
                      mimeType={item.receipt.mimeType}
                      alt={item.receipt.originalName ?? item.receipt.fileName}
                      className="w-full h-full"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-primary-900 truncate">{item.liability?.name ?? 'Unknown loan'}</p>
                    {item.liability?.lender && <p className="text-xs text-primary-400 truncate">{item.liability.lender}</p>}
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-50 text-red-700">{mimeTag(item.receipt.mimeType)}</span>
                      <span className="text-xs text-primary-500 truncate">{item.receipt.fileName}</span>
                    </div>
                  </div>
                  <p className="text-sm font-bold text-primary-900 whitespace-nowrap tabular-nums">{formatCurrency(item.payment.amount, currency)}</p>
                </button>
              ))
            )}
          </div>
        </Modal>
      )}
    </section>
  );
};

const DayCell: React.FC<{
  cell: CalendarCell;
  items: GalleryItem[];
  onViewReceipt: (receiptId: string) => void;
  onOpenDay: () => void;
}> = ({ cell, items, onViewReceipt, onOpenDay }) => {
  const MAX_DESKTOP = 3;
  const MAX_MOBILE = 2;
  const hasItems = items.length > 0;

  // Outer MUST be a div (not a button) because the thumbnails inside are
  // real <button> elements. Nesting buttons is invalid HTML and React 19
  // flags it with a validateDOMNesting error on every render, which cascades
  // into reconciliation churn — the actual cause of the viewer flicker.
  // role + tabIndex + Enter/Space handler preserves keyboard a11y.
  const handleKeyDown = hasItems
    ? (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenDay();
        }
      }
    : undefined;

  return (
    <div
      role={hasItems ? 'button' : undefined}
      tabIndex={hasItems ? 0 : undefined}
      onClick={hasItems ? onOpenDay : undefined}
      onKeyDown={handleKeyDown}
      aria-label={hasItems ? `${items.length} receipt${items.length !== 1 ? 's' : ''} on this day` : undefined}
      className={`relative text-left rounded-lg border transition-colors
        min-h-[4.5rem] sm:min-h-[5.5rem] p-1.5 sm:p-2
        ${hasItems ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500' : ''}
        ${cell.inMonth ? 'bg-white border-primary-100' : 'bg-primary-50/30 border-transparent opacity-50'}
        ${cell.isToday ? 'ring-2 ring-primary-400 border-primary-200' : ''}
        ${hasItems && cell.inMonth ? 'hover:border-primary-300 hover:bg-primary-50/50' : ''}`}
    >
      <div className="flex items-start justify-between">
        <span className={`text-[11px] font-bold tabular-nums ${cell.inMonth ? 'text-primary-700' : 'text-primary-300'}`}>
          {cell.day}
        </span>
        {hasItems && (
          <span className="text-[9px] font-bold text-primary-400 tabular-nums">
            {items.length}
          </span>
        )}
      </div>
      {hasItems && (
        <>
          {/* Mobile: up to 2 thumbs. Hidden on sm+. */}
          <div className="flex gap-0.5 mt-1 sm:hidden">
            {items.slice(0, MAX_MOBILE).map(item => (
              <ThumbButton key={item.payment.id} item={item} onViewReceipt={onViewReceipt} />
            ))}
            {items.length > MAX_MOBILE && <OverflowBadge count={items.length - MAX_MOBILE} />}
          </div>
          {/* Desktop: up to 3 thumbs. */}
          <div className="hidden sm:flex gap-0.5 mt-1">
            {items.slice(0, MAX_DESKTOP).map(item => (
              <ThumbButton key={item.payment.id} item={item} onViewReceipt={onViewReceipt} />
            ))}
            {items.length > MAX_DESKTOP && <OverflowBadge count={items.length - MAX_DESKTOP} />}
          </div>
        </>
      )}
    </div>
  );
};

const ThumbButton: React.FC<{
  item: GalleryItem;
  onViewReceipt: (receiptId: string) => void;
}> = ({ item, onViewReceipt }) => (
  <button
    onClick={e => { e.stopPropagation(); onViewReceipt(item.receipt.id); }}
    className="w-6 h-6 sm:w-7 sm:h-7 rounded border border-primary-200 bg-white overflow-hidden hover:border-primary-400 flex-shrink-0"
    title={`${item.liability?.name ?? 'Unknown loan'} · ${item.receipt.fileName} · ${formatReceiptSize(item.receipt.size)}`}
    aria-label={`View receipt ${item.receipt.fileName}`}
  >
    <ThumbnailImage
      receiptId={item.receipt.id}
      diskName={item.receipt.fileName}
      mimeType={item.receipt.mimeType}
      alt={item.receipt.originalName ?? item.receipt.fileName}
      className="w-full h-full"
    />
  </button>
);

const OverflowBadge: React.FC<{ count: number }> = ({ count }) => (
  <span className="inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded bg-primary-100 text-[10px] font-bold text-primary-600 flex-shrink-0">
    +{count}
  </span>
);

function formatDayHeading(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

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
