import React from 'react';
import { MonthStatus } from '../utils/tracker';

// Small, shape-coded status cell used in the year grid and its legend.
// Shares the colour palette with StatusChip so recognition transfers between
// the two surfaces. Icon + colour together — colour is never the only signal.
const STYLE: Record<MonthStatus, { bg: string; fg: string; border: string }> = {
  'paid':                 { bg: 'bg-emerald-600', fg: 'text-white', border: '' },
  'paid-missing-receipt': { bg: 'bg-amber-500',   fg: 'text-white', border: '' },
  'upcoming':             { bg: 'bg-transparent', fg: 'text-primary-400', border: 'border border-primary-300' },
  'overdue':              { bg: 'bg-red-600',     fg: 'text-white', border: '' },
  'not-applicable':       { bg: 'bg-transparent', fg: 'text-primary-300', border: '' },
};

const Glyph: React.FC<{ status: MonthStatus }> = ({ status }) => {
  const stroke = 'currentColor';
  switch (status) {
    case 'paid':
      return <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke={stroke} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M5 13l4 4L19 7" /></svg>;
    case 'paid-missing-receipt':
      return <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke={stroke} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M12 7v6m0 3.5h.01" /></svg>;
    case 'overdue':
      return <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke={stroke} aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M6 18L18 6M6 6l12 12" /></svg>;
    case 'not-applicable':
      return <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke={stroke} aria-hidden="true"><path strokeLinecap="round" strokeWidth="3" d="M6 12h12" /></svg>;
    case 'upcoming':
    default:
      return null;
  }
};

interface Props {
  status: MonthStatus;
  label: string;
  onClick?: () => void;
  highlighted?: boolean;
}

export const StatusDot: React.FC<Props> = ({ status, label, onClick, highlighted }) => {
  const s = STYLE[status];
  const dot = (
    <span
      className={`inline-flex items-center justify-center w-7 h-7 rounded-full flex-shrink-0 ${s.bg} ${s.fg} ${s.border}`}
      aria-hidden="true"
    >
      <Glyph status={status} />
    </span>
  );
  if (onClick) {
    return (
      <button
        onClick={onClick}
        aria-label={label}
        title={label}
        className={`inline-flex items-center justify-center w-10 h-10 rounded-xl transition-colors ${highlighted ? 'bg-primary-100' : 'hover:bg-primary-50'}`}
      >
        {dot}
      </button>
    );
  }
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex">
      {dot}
    </span>
  );
};
