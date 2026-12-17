import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FinancialLiability,
  FinancialPayment,
  FinancialReceipt,
} from '../types';
import { Modal } from './Modal';
import {
  ALLOWED_RECEIPT_TYPES,
  checkReceiptDuplicate,
  DuplicateCheck,
  formatReceiptSize,
  MAX_RECEIPT_SIZE,
  storeNewReceipt,
} from '../utils/receipts';
import { loadPdfDocument, renderPdfPageToCanvas } from '../utils/pdf';
import { buildReceiptFilename } from '../utils/filename';
import { listFileNames } from '../utils/fsa';
import { useFolder } from './FolderContext';

interface Props {
  open: boolean;
  onClose: () => void;
  liabilities: FinancialLiability[];
  receipts: FinancialReceipt[];
  currency: string;
  initialLiabilityId?: string;
  initialMonth?: string;
  // Called after Save completes. `newReceipt` is non-null only when a brand
  // new blob was written (not when the user reused an existing one via dedupe).
  onSave: (payment: FinancialPayment, newReceipt: FinancialReceipt | null) => void;
}

type Step = 1 | 2;

const todayISO = () => new Date().toISOString().substring(0, 10);
const todayMonth = () => new Date().toISOString().substring(0, 7);

function monthLabel(ym: string): string {
  if (!ym) return '';
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

const ACCEPT = ALLOWED_RECEIPT_TYPES.join(',');

export const AddPaymentModal: React.FC<Props> = ({
  open,
  onClose,
  liabilities,
  receipts,
  currency,
  initialLiabilityId,
  initialMonth,
  onSave,
}) => {
  const [step, setStep] = useState<Step>(1);
  const [file, setFile] = useState<File | null>(null);
  const [dedupe, setDedupe] = useState<DuplicateCheck | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const [liabilityId, setLiabilityId] = useState('');
  const [forMonth, setForMonth] = useState('');
  const [datePaid, setDatePaid] = useState('');
  const [amount, setAmount] = useState<string>('');
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const folder = useFolder();

  // Reset state whenever the modal opens so prefill from prior opens doesn't leak.
  useEffect(() => {
    if (!open) return;
    setStep(initialLiabilityId || initialMonth ? 2 : 1);
    setFile(null);
    setDedupe(null);
    setDropActive(false);
    setFileError(null);
    setLiabilityId(initialLiabilityId ?? (liabilities[0]?.id ?? ''));
    setForMonth(initialMonth ?? todayMonth());
    setDatePaid(todayISO());
    setAmount('');
    setReferenceNo('');
    setNote('');
    setFormError(null);
    setSaving(false);
  }, [open, initialLiabilityId, initialMonth, liabilities]);

  const acceptFile = useCallback(async (f: File) => {
    setFileError(null);
    try {
      const check = await checkReceiptDuplicate(f, receipts);
      setFile(f);
      setDedupe(check);
      setStep(2);
    } catch (e) {
      setFileError(e instanceof Error ? e.message : 'Could not read file.');
    }
  }, [receipts]);

  const onFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) acceptFile(f);
    e.target.value = '';
  }, [acceptFile]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDropActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) acceptFile(f);
  }, [acceptFile]);

  const prefillAmountFromInstalment = () => {
    const l = liabilities.find(x => x.id === liabilityId);
    if (l?.monthlyInstalment && !amount) setAmount(String(l.monthlyInstalment));
  };

  // When the user picks a liability on step 2, offer its instalment as a one-shot default.
  useEffect(() => {
    if (step !== 2) return;
    const l = liabilities.find(x => x.id === liabilityId);
    if (l?.monthlyInstalment && amount === '') {
      setAmount(String(l.monthlyInstalment));
    }
    // We deliberately omit `amount` from deps so edits aren't clobbered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, liabilityId, liabilities]);

  const handleSave = async () => {
    if (saving) return;
    setFormError(null);
    if (!liabilityId) { setFormError('Pick a loan.'); return; }
    if (!forMonth) { setFormError('Pick the month this payment covers.'); return; }
    if (!datePaid) { setFormError('Pick the date paid.'); return; }
    const amt = parseFloat(amount);
    if (!Number.isFinite(amt) || amt <= 0) { setFormError('Enter an amount greater than zero.'); return; }

    setSaving(true);
    try {
      let receiptId: string | undefined;
      let newReceipt: FinancialReceipt | null = null;
      if (file && dedupe) {
        if (dedupe.existing) {
          receiptId = dedupe.existing.id;
        } else {
          // Writing to disk — make sure we have a folder and permission.
          // ensureReady() opens the picker (if no handle) or the permission
          // prompt (if handle exists but is locked). Called synchronously
          // inside this click handler to keep transient activation alive.
          const ready = await folder.ensureReady();
          if (!ready) {
            setFormError(
              folder.status === 'unsupported'
                ? 'Receipts need to be stored in a folder on disk. Your browser does not support that — use Chrome, Edge, or Opera on desktop.'
                : 'Access to your receipts folder was not granted. Pick a folder and allow access to save this receipt.',
            );
            return;
          }
          const handle = folder.handle!;
          const liability = liabilities.find(l => l.id === liabilityId);
          const existingNames = new Set(await listFileNames(handle));
          const diskName = buildReceiptFilename({
            date: datePaid,
            loanName: liability?.name,
            lenderName: liability?.lender,
            originalName: file.name,
          }, existingNames);
          const stored = await storeNewReceipt(file, dedupe.sha256, diskName, handle);
          receiptId = stored.id;
          newReceipt = stored;
        }
      }
      const payment: FinancialPayment = {
        id: crypto.randomUUID(),
        liabilityId,
        kind: 'regular',
        date: datePaid,
        forMonth,
        amount: amt,
        referenceNo: referenceNo.trim() || undefined,
        note: note.trim() || undefined,
        receiptId,
      };
      onSave(payment, newReceipt);
      onClose();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Could not save the payment.');
    } finally {
      setSaving(false);
    }
  };

  const selectedLiability = useMemo(
    () => liabilities.find(l => l.id === liabilityId),
    [liabilityId, liabilities],
  );
  const monthReadable = useMemo(() => monthLabel(forMonth), [forMonth]);
  const liabilityReadable = selectedLiability
    ? `${selectedLiability.name}${selectedLiability.lender ? ` · ${selectedLiability.lender}` : ''}`
    : '';

  const subtitle = step === 1
    ? 'Step 1 of 2 · Pick the receipt file'
    : 'Step 2 of 2 · Check the receipt against the details, then save';

  return (
    <Modal isOpen={open} onClose={onClose} title="Add payment" subtitle={subtitle}>
      {step === 1 && (
        <StepPickFile
          dropActive={dropActive}
          onDragOver={e => { e.preventDefault(); setDropActive(true); }}
          onDragLeave={() => setDropActive(false)}
          onDrop={onDrop}
          onFileInput={onFileInput}
          onSkip={() => { setFile(null); setDedupe(null); setStep(2); }}
          fileError={fileError}
          allowSkip={!initialLiabilityId}
        />
      )}
      {step === 2 && (
        <StepReview
          file={file}
          dedupe={dedupe}
          onReplace={() => { setStep(1); setFile(null); setDedupe(null); }}
          liabilities={liabilities}
          liabilityId={liabilityId}
          setLiabilityId={setLiabilityId}
          forMonth={forMonth}
          setForMonth={setForMonth}
          datePaid={datePaid}
          setDatePaid={setDatePaid}
          amount={amount}
          setAmount={setAmount}
          referenceNo={referenceNo}
          setReferenceNo={setReferenceNo}
          note={note}
          setNote={setNote}
          currency={currency}
          monthReadable={monthReadable}
          liabilityReadable={liabilityReadable}
          saving={saving}
          formError={formError}
          onCancel={onClose}
          onSave={handleSave}
          onPrefillAmount={prefillAmountFromInstalment}
        />
      )}
    </Modal>
  );
};

// --- Step 1 -----------------------------------------------------------------

const StepPickFile: React.FC<{
  dropActive: boolean;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (e: React.DragEvent) => void;
  onFileInput: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSkip: () => void;
  fileError: string | null;
  allowSkip: boolean;
}> = ({ dropActive, onDragOver, onDragLeave, onDrop, onFileInput, onSkip, fileError, allowSkip }) => (
  <div className="p-6 space-y-4">
    <div
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`relative rounded-2xl border-2 border-dashed p-8 sm:p-12 text-center transition-colors ${dropActive ? 'border-primary-500 bg-primary-50' : 'border-primary-200 bg-primary-50/40'}`}
    >
      <svg className="w-10 h-10 mx-auto text-primary-400 mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 0115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
      </svg>
      <p className="font-bold text-primary-900">Drag a receipt here, or</p>
      <label className="inline-block mt-3">
        <input type="file" accept={ACCEPT} className="hidden" onChange={onFileInput} />
        <span className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary-600 text-white text-sm font-bold hover:bg-primary-700 shadow-lg shadow-primary-100 cursor-pointer min-h-11">
          Choose file
        </span>
      </label>
      <p className="text-xs text-primary-400 mt-3">PDF, JPG or PNG · up to {Math.round(MAX_RECEIPT_SIZE / (1024 * 1024))} MB</p>
    </div>

    {fileError && (
      <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm font-medium border border-red-100">
        {fileError}
      </div>
    )}

    {allowSkip && (
      <div className="text-center">
        <button
          onClick={onSkip}
          className="text-primary-500 hover:text-primary-700 text-sm font-bold underline-offset-2 hover:underline min-h-11"
        >
          Continue without a receipt
        </button>
        <p className="text-xs text-primary-400 mt-1">You can add it later from the Monthly tracker.</p>
      </div>
    )}
  </div>
);

// --- Step 2 -----------------------------------------------------------------

const StepReview: React.FC<{
  file: File | null;
  dedupe: DuplicateCheck | null;
  onReplace: () => void;
  liabilities: FinancialLiability[];
  liabilityId: string;
  setLiabilityId: (s: string) => void;
  forMonth: string;
  setForMonth: (s: string) => void;
  datePaid: string;
  setDatePaid: (s: string) => void;
  amount: string;
  setAmount: (s: string) => void;
  referenceNo: string;
  setReferenceNo: (s: string) => void;
  note: string;
  setNote: (s: string) => void;
  currency: string;
  monthReadable: string;
  liabilityReadable: string;
  saving: boolean;
  formError: string | null;
  onCancel: () => void;
  onSave: () => void;
  onPrefillAmount: () => void;
}> = ({
  file, dedupe, onReplace,
  liabilities, liabilityId, setLiabilityId,
  forMonth, setForMonth, datePaid, setDatePaid,
  amount, setAmount, referenceNo, setReferenceNo, note, setNote,
  currency, monthReadable, liabilityReadable,
  saving, formError, onCancel, onSave, onPrefillAmount,
}) => (
  <div className="flex flex-col">
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-6">
      {/* Preview */}
      <div className="space-y-3">
        {file ? (
          <>
            <ReceiptPreview file={file} />
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2">
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-50 text-red-700 flex-shrink-0">
                  {mimeTag(file.type)}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-primary-900 truncate">{file.name}</p>
                  <p className="text-xs text-primary-400">{formatReceiptSize(file.size)}</p>
                </div>
              </div>
              <button
                onClick={onReplace}
                className="px-3 py-2 rounded-lg border border-primary-200 bg-white text-primary-700 text-xs font-bold hover:bg-primary-50 min-h-9 flex-shrink-0"
              >
                Replace file
              </button>
            </div>
            {dedupe?.existing ? (
              <div className="flex items-start gap-2 text-sm font-medium text-amber-800 bg-amber-50 border border-amber-100 rounded-xl p-3">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500 text-white flex-shrink-0">
                  <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M12 7v6m0 3.5h.01" /></svg>
                </span>
                <span>
                  This file matches an existing receipt (<span className="font-bold">{dedupe.existing.fileName}</span>).
                  The existing receipt will be reused — no duplicate blob is stored.
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-2 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-100 rounded-xl p-3">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white flex-shrink-0">
                  <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="4" d="M5 13l4 4L19 7" /></svg>
                </span>
                <span>Not a duplicate. This file hasn't been uploaded before.</span>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-2xl border-2 border-dashed border-primary-200 bg-primary-50/40 p-8 text-center space-y-2">
            <p className="font-bold text-primary-700">No receipt attached</p>
            <p className="text-xs text-primary-400">You can log the payment now and add a receipt later.</p>
            <button
              onClick={onReplace}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-primary-200 bg-white text-primary-700 text-sm font-bold hover:bg-primary-50 min-h-11"
            >
              Attach a receipt
            </button>
          </div>
        )}
      </div>

      {/* Form */}
      <div className="space-y-4">
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">Loan</label>
          <select
            value={liabilityId}
            onChange={e => setLiabilityId(e.target.value)}
            className="w-full rounded-xl border border-primary-200 p-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
          >
            {liabilities.length === 0 && <option value="">No liabilities configured</option>}
            {liabilities.map(l => (
              <option key={l.id} value={l.id}>
                {l.name || 'Unnamed'}{l.lender ? ` · ${l.lender}` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">Month it covers</label>
            <input
              type="month"
              value={forMonth}
              onChange={e => setForMonth(e.target.value)}
              className="w-full rounded-xl border border-primary-200 p-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">Date paid</label>
            <input
              type="date"
              value={datePaid}
              onChange={e => setDatePaid(e.target.value)}
              className="w-full rounded-xl border border-primary-200 p-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">Amount ({currency})</label>
            <input
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={e => setAmount(e.target.value)}
              onBlur={onPrefillAmount}
              placeholder="0.00"
              className="w-full rounded-xl border border-primary-200 p-3 text-sm font-bold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">Reference no.</label>
            <input
              value={referenceNo}
              onChange={e => setReferenceNo(e.target.value)}
              placeholder="From the receipt"
              className="w-full rounded-xl border border-primary-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
            />
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-bold text-primary-300 uppercase tracking-wider">Note (optional)</label>
          <input
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="e.g. paid late, penalty included"
            className="w-full rounded-xl border border-primary-200 p-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 min-h-11"
          />
        </div>
        {liabilityReadable && monthReadable && (
          <p className="text-xs text-primary-500">
            Saving marks <span className="font-bold">{monthReadable}</span> as paid for the <span className="font-bold">{liabilityReadable}</span>
            {file ? ' and attaches this receipt to it.' : '. No receipt is attached.'}
          </p>
        )}
      </div>
    </div>

    {formError && (
      <div className="mx-6 mb-4 p-3 rounded-xl bg-red-50 text-red-700 text-sm font-medium border border-red-100">
        {formError}
      </div>
    )}

    <div className="p-6 bg-primary-50 border-t border-primary-100 flex justify-end gap-3 flex-shrink-0">
      <button
        onClick={onCancel}
        disabled={saving}
        className="px-6 py-3 rounded-xl text-primary-600 font-bold hover:bg-primary-100 transition-colors min-h-11"
      >
        Cancel
      </button>
      <button
        onClick={onSave}
        disabled={saving}
        className="px-8 py-3 rounded-xl bg-primary-600 text-white font-bold shadow-lg shadow-primary-100 hover:bg-primary-700 transition-all min-h-11 disabled:opacity-60"
      >
        {saving ? 'Saving…' : 'Save payment'}
      </button>
    </div>
  </div>
);

// --- Preview ----------------------------------------------------------------

const ReceiptPreview: React.FC<{ file: File }> = ({ file }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    setRenderError(null);
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      setImageUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setImageUrl(null);
    let cancelled = false;
    (async () => {
      try {
        const doc = await loadPdfDocument(file);
        if (cancelled) { doc.cleanup().catch(() => undefined); return; }
        const canvas = canvasRef.current;
        if (canvas) {
          await renderPdfPageToCanvas(doc, 1, canvas, 480);
        }
        doc.cleanup().catch(() => undefined);
      } catch (e) {
        if (!cancelled) setRenderError('Could not render this PDF.');
      }
    })();
    return () => { cancelled = true; };
  }, [file]);

  return (
    <div className="rounded-2xl bg-primary-50/40 border border-primary-100 p-3 min-h-[12rem] flex items-center justify-center overflow-hidden">
      {renderError ? (
        <p className="text-sm text-primary-500">{renderError}</p>
      ) : file.type.startsWith('image/') ? (
        imageUrl && (
          <img
            src={imageUrl}
            alt={file.name}
            className="max-w-full max-h-96 object-contain rounded-lg"
            style={{ touchAction: 'pinch-zoom' }}
          />
        )
      ) : (
        <canvas ref={canvasRef} className="max-w-full h-auto rounded-lg shadow-sm" />
      )}
    </div>
  );
};

function mimeTag(mime: string): string {
  if (mime === 'application/pdf') return 'PDF';
  if (mime === 'image/png') return 'PNG';
  if (mime === 'image/jpeg') return 'JPG';
  return 'FILE';
}
