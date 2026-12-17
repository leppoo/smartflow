import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from './Modal';
import {
  buildBackup,
  commitImport,
  downloadBackup,
  estimateBackupSize,
  formatBytes,
  ImportPreview,
  parseBackupForPreview,
} from '../utils/backup';
import { useFolder } from './FolderContext';

interface Props {
  open: boolean;
  onClose: () => void;
  // Called after a successful export so the "Last backup" nudge can advance
  // (wired properly in the next commit; passing undefined here is harmless).
  onExported?: () => void;
  // Called after a successful import so App can rehydrate state from the
  // freshly-written localStorage.
  onImported: () => void;
}

export const BackupModal: React.FC<Props> = ({ open, onClose, onExported, onImported }) => {
  const [includeReceipts, setIncludeReceipts] = useState(true);
  const [estimate, setEstimate] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importDone, setImportDone] = useState(false);

  const folder = useFolder();

  useEffect(() => {
    if (!open) {
      setExportResult(null);
      setExportError(null);
      setImportFile(null);
      setPreview(null);
      setImportError(null);
      setImportDone(false);
      return;
    }
    setEstimate(estimateBackupSize(includeReceipts));
  }, [open, includeReceipts]);

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    setExportResult(null);
    try {
      // Reading the user's receipts folder requires permission. Ask inside
      // this click handler (user gesture) when receipts are included so
      // Chrome doesn't auto-deny the prompt.
      let handle: FileSystemDirectoryHandle | null = null;
      if (includeReceipts) {
        const ok = await folder.ensureReady();
        if (ok) handle = folder.handle;
      }
      const { zipBlob, summary } = await buildBackup(includeReceipts, handle);
      downloadBackup(zipBlob);
      onExported?.();
      const skippedNote = summary.skipped.length
        ? ` · ${summary.skipped.length} receipt${summary.skipped.length !== 1 ? 's' : ''} could not be read and were omitted`
        : '';
      const folderNote = includeReceipts && !handle
        ? ' · receipts skipped (folder access not granted)'
        : '';
      setExportResult(
        `Backup downloaded — ${formatBytes(summary.bytes)} · ${summary.receiptCount} receipt${summary.receiptCount !== 1 ? 's' : ''} included${skippedNote}${folderNote}`
      );
    } catch (e) {
      setExportError(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setImportFile(f);
    setPreview(null);
    setImportError(null);
    setImportDone(false);
    try {
      const p = await parseBackupForPreview(f);
      setPreview(p);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Could not read backup file.');
    }
  };

  const handleImport = async () => {
    if (!preview) return;
    setImporting(true);
    setImportError(null);
    try {
      // Writing receipt files to the user's folder requires permission.
      // If they skip the prompt, metadata still imports but files won't
      // land on disk — ReceiptViewer will mark those as "file not found,
      // re-upload to restore".
      let handle: FileSystemDirectoryHandle | null = null;
      if (preview.receiptBlobCount > 0) {
        const ok = await folder.ensureReady();
        if (ok) handle = folder.handle;
      }
      await commitImport(preview, handle);
      setImportDone(true);
      onImported();
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Import failed. Your previous data has been restored.');
    } finally {
      setImporting(false);
    }
  };

  const subtitle = useMemo(
    () => 'Download everything to a single ZIP, or restore from one.',
    []
  );

  return (
    <Modal isOpen={open} onClose={onClose} title="Backup & restore" subtitle={subtitle}>
      <div className="p-6 space-y-6">
        {/* Export section */}
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-black text-primary-900">Export</h3>
            <p className="text-xs text-primary-400">Everything saves to a <code className="text-primary-600">smartflow-backup-YYYY-MM-DD.zip</code>.</p>
          </div>
          <label className="flex items-start gap-3 p-3 rounded-xl border border-primary-200 bg-white cursor-pointer hover:bg-primary-50">
            <input
              type="checkbox"
              checked={includeReceipts}
              onChange={e => setIncludeReceipts(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-primary-600"
            />
            <div>
              <p className="text-sm font-bold text-primary-900">Include receipt files</p>
              <p className="text-xs text-primary-400">Without this, only payment metadata is saved. Receipts stay in this browser.</p>
            </div>
          </label>
          <div className="flex items-center justify-between text-xs text-primary-500 px-1">
            <span>Estimated size</span>
            <span className="font-bold text-primary-700 tabular-nums">{formatBytes(estimate)}</span>
          </div>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="w-full px-4 py-3 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 shadow-lg shadow-primary-100 min-h-11 disabled:opacity-60"
          >
            {exporting ? 'Building backup…' : 'Export backup'}
          </button>
          {exportResult && (
            <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-medium border border-emerald-100">
              {exportResult}
            </div>
          )}
          {exportError && (
            <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-medium border border-red-100">
              {exportError}
            </div>
          )}
        </section>

        <div className="border-t border-primary-100" />

        {/* Import section */}
        <section className="space-y-3">
          <div>
            <h3 className="text-sm font-black text-primary-900">Import</h3>
            <p className="text-xs text-primary-400">Replaces all app data. Previous data is kept only in memory during the write, and rolled back on failure.</p>
          </div>

          {!importDone && (
            <label className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-primary-300 bg-primary-50/40 cursor-pointer hover:bg-primary-50">
              <input type="file" accept=".zip,application/zip" className="hidden" onChange={handleFilePicked} />
              <span className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-primary-200 text-primary-700 text-sm font-bold min-h-11">
                Choose a .zip
              </span>
              <span className="text-xs text-primary-500 truncate min-w-0">
                {importFile?.name ?? 'No file selected'}
              </span>
            </label>
          )}

          {preview && !importDone && (
            <div className="space-y-3 p-4 rounded-xl border border-primary-100 bg-primary-50/40">
              <p className="text-xs font-bold text-primary-400 uppercase tracking-wider">This backup contains</p>
              <ul className="text-sm text-primary-800 space-y-1">
                <li className="flex justify-between"><span>Invoices</span><span className="font-bold tabular-nums">{preview.invoiceCount}</span></li>
                <li className="flex justify-between"><span>Payments</span><span className="font-bold tabular-nums">{preview.paymentCount}</span></li>
                <li className="flex justify-between">
                  <span>Receipts</span>
                  <span className="font-bold tabular-nums">
                    {preview.receiptMetaCount}
                    {preview.receiptMetaCount > 0 && (
                      <span className="text-primary-400 font-normal"> · {preview.receiptBlobCount} file{preview.receiptBlobCount !== 1 ? 's' : ''} verified</span>
                    )}
                  </span>
                </li>
                <li className="flex justify-between"><span>File size</span><span className="font-bold tabular-nums">{formatBytes(preview.totalBytes)}</span></li>
              </ul>
              {preview.mismatches.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 text-amber-800 text-xs border border-amber-100 space-y-1">
                  <p className="font-bold">
                    {preview.mismatches.length} receipt{preview.mismatches.length !== 1 ? 's' : ''} failed verification and will be skipped:
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {preview.mismatches.map(m => (
                      <li key={m.id}>
                        <span className="font-bold">{m.fileName}</span> — {m.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <button
                onClick={handleImport}
                disabled={importing}
                className="w-full px-4 py-3 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700 min-h-11 disabled:opacity-60"
              >
                {importing ? 'Importing…' : 'Replace all data'}
              </button>
              <p className="text-[11px] text-primary-400 text-center">The current data is replaced in-place. Rollback runs automatically if any step fails.</p>
            </div>
          )}

          {importDone && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100 space-y-3">
              <p className="text-sm font-bold text-emerald-800">Import complete.</p>
              <p className="text-xs text-emerald-700">
                The app needs a quick reload to pick up the restored data.
              </p>
              <button
                onClick={() => window.location.reload()}
                className="w-full px-4 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 min-h-11"
              >
                Reload now
              </button>
            </div>
          )}

          {importError && (
            <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-medium border border-red-100">
              {importError}
            </div>
          )}
        </section>
      </div>

      <div className="p-6 bg-primary-50 border-t border-primary-100 flex justify-end flex-shrink-0">
        <button
          onClick={onClose}
          className="px-6 py-3 rounded-xl text-primary-600 font-bold hover:bg-primary-100 transition-colors min-h-11"
        >
          Close
        </button>
      </div>
    </Modal>
  );
};
