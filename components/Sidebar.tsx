import React, { useEffect, useState } from 'react';
import { View } from '../types';
import { ThemeSwitcher } from './ThemeSwitcher';
import { WallpaperPicker } from './WallpaperPicker';
import { BackupNudge, backupNudge, relativeTimeSince } from '../utils/meta';
import { estimateStorage, StorageEstimate } from '../utils/storage';
import { isIOSLike } from '../utils/platform';
import { useFolder, FolderStatus } from './FolderContext';

interface NavItem {
  key: string;
  label: string;
  // Views that should mark this item as active (groups the invoice sub-flow).
  matches: View[];
  // Where clicking the item navigates.
  target: View;
  icon: React.ReactNode;
}

interface Props {
  currentView: View;
  onNavigate: (view: View) => void;
  userName?: string;
  onOpenBackup?: () => void;
  lastBackupAt?: number | null;
  // Bumped by App.tsx whenever receipts change so the quota line re-polls.
  storageDirtyToken?: number;
}

const Logo: React.FC<{ onClick?: () => void }> = ({ onClick }) => (
  <button
    onClick={onClick}
    className="flex items-center gap-2 font-bold text-base text-primary-700 group min-h-11"
    aria-label="SmartFlow home"
  >
    <span className="bg-primary-100 p-2 rounded-lg group-hover:bg-primary-200 transition-colors">
      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h8m-8 6h16" />
      </svg>
    </span>
    <span>SmartFlow</span>
  </button>
);

const DashboardIcon = () => (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" /></svg>
);
const InvoicesIcon = () => (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
);
const BanksIcon = () => (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" /></svg>
);
const FinancialsIcon = () => (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
);
const MonthlyIcon = () => (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
);
const ReceiptsIcon = () => (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6M7 21l2-2 2 2 2-2 2 2 2-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14l2-2 2 2z" /></svg>
);
const ProfileIcon = () => (
  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
);

const NAV_ITEMS: NavItem[] = [
  { key: 'dashboard', label: 'Dashboard', matches: ['dashboard'], target: 'dashboard', icon: <DashboardIcon /> },
  { key: 'invoices', label: 'Invoices', matches: ['list', 'create', 'edit', 'view'], target: 'list', icon: <InvoicesIcon /> },
  { key: 'banks', label: 'Bank balances', matches: ['banks'], target: 'banks', icon: <BanksIcon /> },
  { key: 'financials', label: 'Financials', matches: ['financials'], target: 'financials', icon: <FinancialsIcon /> },
  { key: 'monthly', label: 'Monthly tracker', matches: ['monthly'], target: 'monthly', icon: <MonthlyIcon /> },
  { key: 'receipts', label: 'Receipts', matches: ['receipts'], target: 'receipts', icon: <ReceiptsIcon /> },
  { key: 'profile', label: 'Profile', matches: ['profile'], target: 'profile', icon: <ProfileIcon /> },
];

const firstName = (name: string) => {
  const parts = name.trim().split(/\s+/);
  return parts[0] || '';
};

export const Sidebar: React.FC<Props> = ({ currentView, onNavigate, userName, onOpenBackup, lastBackupAt, storageDirtyToken }) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (target: View) => {
    onNavigate(target);
    setMobileOpen(false);
  };

  const displayName = userName ? firstName(userName) : '';

  return (
    <>
      {/* Mobile top bar — visible below md */}
      <div className="md:hidden sticky top-0 z-30 bg-white border-b border-primary-100 h-14 flex items-center justify-between px-3 no-print">
        <button
          onClick={() => setMobileOpen(true)}
          className="p-2 rounded-lg hover:bg-primary-50 min-h-11 min-w-11 flex items-center justify-center"
          aria-label="Open navigation"
        >
          <svg className="w-6 h-6 text-primary-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <Logo onClick={() => handleNav('dashboard')} />
        <button
          onClick={() => handleNav('profile')}
          aria-label="Open profile"
          className="h-10 w-10 rounded-full bg-primary-50 flex items-center justify-center text-primary-500 border border-primary-200 hover:text-primary-700"
        >
          <ProfileIcon />
        </button>
      </div>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-black/40 no-print"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print bg-white border-r border-primary-100 flex flex-col
          fixed top-0 bottom-0 left-0 z-50 w-64
          transform transition-transform duration-200 ease-out
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          md:w-60 md:translate-x-0`}
        aria-label="Primary navigation"
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-primary-100 flex-shrink-0">
          <Logo onClick={() => handleNav('dashboard')} />
          <button
            onClick={() => setMobileOpen(false)}
            className="md:hidden p-2 rounded-lg hover:bg-primary-50 min-h-11 min-w-11 flex items-center justify-center"
            aria-label="Close navigation"
          >
            <svg className="w-5 h-5 text-primary-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map(item => {
            const active = item.matches.includes(currentView);
            return (
              <button
                key={item.key}
                onClick={() => handleNav(item.target)}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-bold text-left transition-colors min-h-11
                  ${active
                    ? 'bg-primary-100 text-primary-700'
                    : 'text-primary-500 hover:bg-primary-50 hover:text-primary-700'}`}
              >
                <span className="flex-shrink-0">{item.icon}</span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-primary-100 p-4 flex-shrink-0 space-y-3">
          {onOpenBackup && (
            <>
              <FolderBlock />
              <StorageLine dirtyToken={storageDirtyToken} />
              <BackupBlock
                lastBackupAt={lastBackupAt ?? null}
                onOpenBackup={onOpenBackup}
              />
            </>
          )}
          <div className="flex items-center gap-2">
            <WallpaperPicker />
            <ThemeSwitcher />
            {displayName && (
              <span className="text-xs font-bold text-primary-400 truncate ml-auto" title={userName}>
                {displayName}
              </span>
            )}
          </div>
        </div>
      </aside>
    </>
  );
};

const FOLDER_COPY: Record<FolderStatus, { line: string; tone: 'muted' | 'amber' | 'red' }> = {
  unsupported: { line: 'Receipts folder: not supported in this browser', tone: 'red' },
  'not-picked': { line: 'Receipts folder: not picked yet', tone: 'amber' },
  locked:      { line: 'Receipts folder: locked (needs permission)',    tone: 'amber' },
  ready:       { line: 'Receipts folder: unlocked',                     tone: 'muted' },
};

const FolderBlock: React.FC = () => {
  const folder = useFolder();
  const { line, tone } = FOLDER_COPY[folder.status];

  const supported = folder.status !== 'unsupported';
  const primary = folder.status === 'not-picked'
    ? { label: 'Pick folder', action: () => folder.pickNew() }
    : folder.status === 'locked'
    ? { label: 'Unlock', action: () => folder.ensureReady() }
    : null;

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2">
        <svg className={`w-4 h-4 mt-0.5 flex-shrink-0 ${tone === 'red' ? 'text-red-600' : tone === 'amber' ? 'text-amber-600' : 'text-primary-400'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </svg>
        <p className={`text-[11px] leading-snug ${tone === 'red' ? 'text-red-700 font-bold' : tone === 'amber' ? 'text-amber-700 font-bold' : 'text-primary-500 font-medium'}`}>
          {line}
          {folder.handle?.name && folder.status === 'ready' && (
            <> · <span className="font-bold text-primary-700" title={folder.handle.name}>{folder.handle.name}</span></>
          )}
        </p>
      </div>
      {primary && (
        <button
          onClick={primary.action}
          className="w-full px-3 py-2 rounded-xl text-xs font-bold min-h-11 bg-amber-500 text-white hover:bg-amber-600 flex items-center justify-center gap-2"
        >
          {primary.label}
        </button>
      )}
      {supported && folder.handle && folder.status === 'ready' && (
        <button
          onClick={() => folder.pickNew()}
          className="w-full px-3 py-2 rounded-xl text-xs font-bold min-h-11 border border-primary-200 bg-white text-primary-600 hover:bg-primary-50 flex items-center justify-center gap-2"
        >
          Change folder
        </button>
      )}
    </div>
  );
};

const StorageLine: React.FC<{ dirtyToken?: number }> = ({ dirtyToken }) => {
  const [estimate, setEstimate] = useState<StorageEstimate | null>(null);
  const [showIOSHint, setShowIOSHint] = useState(false);

  useEffect(() => {
    let cancelled = false;
    estimateStorage().then(e => { if (!cancelled) setEstimate(e); });
    setShowIOSHint(isIOSLike());
    return () => { cancelled = true; };
  }, [dirtyToken]);

  if (!estimate && !showIOSHint) return null;

  // Soft at 80%, hard at 95% — colour bumps up but copy stays matter-of-fact
  // so the line reads as info, not an alert.
  const percent = estimate?.percent ?? 0;
  const over80 = percent >= 80;
  const over95 = percent >= 95;
  const barColour = over95 ? 'bg-red-500' : over80 ? 'bg-amber-500' : 'bg-primary-500';
  const textColour = over95 ? 'text-red-700 font-bold' : over80 ? 'text-amber-700 font-bold' : 'text-primary-400 font-medium';

  return (
    <div className="space-y-2">
      {estimate && (
        <>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-primary-400 font-medium">Browser storage</span>
            <span className={`tabular-nums ${textColour}`}>{percent}% used</span>
          </div>
          <div className="w-full bg-primary-100 rounded-full h-1" aria-hidden="true">
            <div className={`${barColour} h-1 rounded-full transition-all`} style={{ width: `${Math.min(100, percent)}%` }} />
          </div>
        </>
      )}
      {showIOSHint && (
        <p className="text-[11px] leading-snug text-primary-500">
          iPhone Safari can clear site data after about a week unused — keep a recent backup.
        </p>
      )}
    </div>
  );
};

const NUDGE_COPY: Record<BackupNudge, { line: (rel: string) => string; tone: 'muted' | 'amber' }> = {
  never:   { line: ()  => 'No backup yet · export one soon',                 tone: 'amber' },
  fresh:   { line: rel => `Last backup: ${rel}`,                             tone: 'muted' },
  soon:    { line: rel => `Last backup: ${rel} · consider a fresh one`,      tone: 'amber' },
  overdue: { line: rel => `Last backup: ${rel} · please export soon`,        tone: 'amber' },
};

const BackupBlock: React.FC<{
  lastBackupAt: number | null;
  onOpenBackup: () => void;
}> = ({ lastBackupAt, onOpenBackup }) => {
  const nudge = backupNudge(lastBackupAt);
  const rel = lastBackupAt ? relativeTimeSince(lastBackupAt) : '';
  const { line, tone } = NUDGE_COPY[nudge];
  const lineText = line(rel);
  const isUrgent = tone === 'amber';
  return (
    <div className="space-y-2">
      <p
        className={`text-[11px] leading-snug ${isUrgent ? 'text-amber-700 font-bold' : 'text-primary-400 font-medium'}`}
        aria-live="polite"
      >
        {lineText}
      </p>
      <button
        onClick={onOpenBackup}
        className={`w-full px-3 py-2 rounded-xl text-xs font-bold min-h-11 flex items-center justify-center gap-2 transition-colors ${isUrgent
          ? 'bg-amber-500 text-white hover:bg-amber-600'
          : 'border border-primary-200 bg-white text-primary-700 hover:bg-primary-50'}`}
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" /></svg>
        Backup &amp; restore
      </button>
    </div>
  );
};
