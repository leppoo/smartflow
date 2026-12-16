import React from 'react';
import { MonthStatus } from '../utils/tracker';

// Semantic status colors are intentionally fixed across themes (spec says
// "green/amber/red only for status") so a glance always reads the same way.
// Every chip pairs a shape/icon with text — colour is never the only signal.
const STYLE: Record<MonthStatus, {
  chip: string;
  dot: string;
  dotFg: string;
  icon: 'check' | 'warn' | 'ring' | 'x' | 'dash';
}> = {
  'paid': {
    chip: 'bg-emerald-50 text-emerald-700',
    dot: 'bg-emerald-600',
    dotFg: 'text-white',
    icon: 'check',
  },
  'paid-missing-receipt': {
    chip: 'bg-amber-50 text-amber-800',
    dot: 'bg-amber-500',
    dotFg: 'text-white',
    icon: 'warn',
  },
  'upcoming': {
    chip: 'bg-primary-50 text-primary-600',
    dot: 'bg-transparent border border-primary-300',
    dotFg: 'text-primary-400',
    icon: 'ring',
  },
  'overdue': {
    chip: 'bg-red-50 text-red-700',
    dot: 'bg-red-600',
    dotFg: 'text-white',
    icon: 'x',
  },
  'not-applicable': {
    chip: 'bg-transparent text-primary-300',
    dot: 'bg-transparent',
    dotFg: 'text-primary-300',
    icon: 'dash',
  },
};

const IconGlyph: React.FC<{ kind: 'check' | 'warn' | 'ring' | 'x' | 'dash' }> = ({ kind }) => {
  if (kind === 'check') {
    return <svg viewBox="0 0 24 24" className="w-2.5 h-2.5" fill="none" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M5 13l4 4L19 7" /></svg>;
  }
  if (kind === 'warn') {
    return <svg viewBox="0 0 24 24" className="w-2.5 h-2.5" fill="none" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M12 7v6m0 3.5h.01" /></svg>;
  }
  if (kind === 'x') {
    return <svg viewBox="0 0 24 24" className="w-2.5 h-2.5" fill="none" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M6 18L18 6M6 6l12 12" /></svg>;
  }
  if (kind === 'dash') {
    return <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeWidth="3" d="M6 12h12" /></svg>;
  }
  // ring = no fill, border already drawn by parent
  return null;
};

interface Props {
  status: MonthStatus;
  label: string;
}

export const StatusChip: React.FC<Props> = ({ status, label }) => {
  const s = STYLE[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full text-xs font-bold ${s.chip} whitespace-nowrap`}
      role="status"
      aria-label={label}
    >
      <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full flex-shrink-0 ${s.dot} ${s.dotFg}`} aria-hidden="true">
        <IconGlyph kind={s.icon} />
      </span>
      <span>{label}</span>
    </span>
  );
};
