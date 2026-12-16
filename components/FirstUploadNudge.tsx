import React from 'react';
import { Modal } from './Modal';
import { isIOSLike } from '../utils/platform';

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenBackup: () => void;
}

// Shown once after the user's very first receipt upload. Sets expectations
// about where the file lives (this browser) and, on iOS specifically, warns
// about the ~7-day inactivity eviction. Dismissible; the smartflow_meta
// flag ensures it only appears a single time.
export const FirstUploadNudge: React.FC<Props> = ({ open, onClose, onOpenBackup }) => {
  const ios = isIOSLike();
  return (
    <Modal isOpen={open} onClose={onClose} title="Receipt saved" subtitle="One thing before you upload more">
      <div className="p-6 space-y-4 text-sm text-primary-700">
        <p>
          Your receipts live in <span className="font-bold">this browser only</span>. Nothing is sent to a server.
          Clearing site data, uninstalling the app, or losing the device means losing the files too.
        </p>
        {ios && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-100">
            <p className="text-amber-800 text-sm font-bold">You're on iPhone / iPad Safari</p>
            <p className="text-amber-700 text-xs mt-1">
              Safari can clear site storage after about seven days of not opening the site. Export a backup
              after each upload session, or keep this tab opened periodically.
            </p>
          </div>
        )}
        <p>
          Keep a recent backup on disk. One ZIP covers everything — invoices, payments, receipts.
        </p>
      </div>
      <div className="p-6 bg-primary-50 border-t border-primary-100 flex flex-col-reverse sm:flex-row sm:justify-end gap-3 flex-shrink-0">
        <button
          onClick={onClose}
          className="px-6 py-3 rounded-xl text-primary-600 font-bold hover:bg-primary-100 transition-colors min-h-11"
        >
          Got it
        </button>
        <button
          onClick={() => { onOpenBackup(); onClose(); }}
          className="px-6 py-3 rounded-xl bg-primary-600 text-white font-bold shadow-lg shadow-primary-100 hover:bg-primary-700 transition-colors min-h-11"
        >
          Export backup now
        </button>
      </div>
    </Modal>
  );
};
