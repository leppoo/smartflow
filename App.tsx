
import React, { Suspense, lazy, useState, useEffect } from 'react';
import { Invoice, View, UserProfile, BankDetail, FinancialData, FinancialPayment, FinancialReceipt } from './types';
import { deleteReceiptIfOrphaned } from './utils/receipts';
import { Sidebar } from './components/Sidebar';
import { Dashboard } from './components/Dashboard';
import { InvoiceList } from './components/InvoiceList';
import { InvoiceForm } from './components/InvoiceForm';
import { InvoicePreview } from './components/InvoicePreview';
import { ProfileView } from './components/ProfileView';
import { BankManagementView } from './components/BankManagementView';
import { FinancialTrackingView } from './components/FinancialTrackingView';
import { MonthlyTrackerView } from './components/MonthlyTrackerView';
import { ReceiptsView } from './components/ReceiptsView';
import { BackupModal } from './components/BackupModal';
import { FirstUploadNudge } from './components/FirstUploadNudge';
import { FINANCIALS_SCHEMA_VERSION, emptyFinancials, migrateFinancials } from './utils/migrations';
import { readMeta, writeMeta } from './utils/meta';
import { requestPersist, isPersisted } from './utils/storage';
import { useFolder } from './components/FolderContext';

// Lazy so react-pdf + pdfjs don't land in the main bundle until a user opens
// a receipt for the first time.
const ReceiptViewer = lazy(() => import('./components/ReceiptViewer'));

const STORAGE_KEY = 'smartflow_invoices';
const PROFILE_KEY = 'smartflow_profile';
const FINANCIALS_KEY = 'smartflow_financials';

const App: React.FC = () => {
  const [view, setView] = useState<View>('dashboard');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [currentInvoice, setCurrentInvoice] = useState<Invoice | null>(null);
  const [profile, setProfile] = useState<UserProfile>({
    name: '',
    email: '',
    address: '',
    banks: []
  });
  const [financialData, setFinancialData] = useState<FinancialData>(emptyFinancials);

  // Load from local storage
  useEffect(() => {
    const savedInvoices = localStorage.getItem(STORAGE_KEY);
    if (savedInvoices) {
      try {
        setInvoices(JSON.parse(savedInvoices));
      } catch (e) {
        console.error("Failed to load invoices", e);
      }
    }

    const savedProfile = localStorage.getItem(PROFILE_KEY);
    if (savedProfile) {
      try {
        const parsed = JSON.parse(savedProfile);
        setProfile(parsed);
      } catch (e) {
        console.error("Failed to load profile", e);
      }
    }

    const savedFinancials = localStorage.getItem(FINANCIALS_KEY);
    if (savedFinancials) {
      try {
        const parsed = JSON.parse(savedFinancials);
        const migrated = migrateFinancials(parsed);
        setFinancialData(migrated);
        const prevVersion = typeof parsed?.schemaVersion === 'number' ? parsed.schemaVersion : 0;
        if (prevVersion !== migrated.schemaVersion) {
          localStorage.setItem(FINANCIALS_KEY, JSON.stringify(migrated));
        }
      } catch (e) {
        console.error("Failed to load financial data", e);
      }
    }
  }, []);

  const isProfileComplete = (p: UserProfile) => {
    const hasInfo = p.name.trim() !== '' && p.email.trim() !== '' && p.address.trim() !== '';
    const hasBank = p.banks.some(b => b.bankName.trim() !== '' && b.accountNo.trim() !== '');
    return hasInfo && hasBank;
  };

  const saveProfile = (newProfile: UserProfile) => {
    setProfile(newProfile);
    localStorage.setItem(PROFILE_KEY, JSON.stringify(newProfile));
    
    if (isProfileComplete(newProfile)) {
      setTimeout(() => setView('dashboard'), 1500);
    }
  };

  const handleSaveFinancials = (data: FinancialData) => {
    // Defensive: existing editors spread ...financialData so these fields survive,
    // but guard against callers that build FinancialData from scratch.
    const safe: FinancialData = {
      ...data,
      payments: data.payments ?? [],
      receipts: data.receipts ?? [],
      schemaVersion: FINANCIALS_SCHEMA_VERSION,
    };
    setFinancialData(safe);
    localStorage.setItem(FINANCIALS_KEY, JSON.stringify(safe));
  };

  const handleSavePayment = (payment: FinancialPayment, newReceipt: FinancialReceipt | null) => {
    setFinancialData(prev => {
      const next: FinancialData = {
        ...prev,
        payments: [...prev.payments, payment],
        receipts: newReceipt ? [...prev.receipts, newReceipt] : prev.receipts,
        lastUpdated: Date.now(),
      };
      localStorage.setItem(FINANCIALS_KEY, JSON.stringify(next));
      return next;
    });
    if (newReceipt) {
      setStorageDirty(t => t + 1);
      // User-gesture-triggered. Only ask for persistence once per session,
      // and only when we don't already have it. Browsers may deny it
      // anyway (iOS Safari almost always does) — that's fine, the
      // nudge dialog still recommends keeping a backup.
      isPersisted().then(ok => { if (!ok) requestPersist().catch(() => undefined); });

      const meta = readMeta();
      if (!meta.firstUploadNudgeShown) {
        writeMeta({ firstUploadNudgeShown: true });
        setShowFirstUploadNudge(true);
      }
    }
  };

  const [viewerReceiptId, setViewerReceiptId] = useState<string | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState<number | null>(() => readMeta().lastBackupAt);
  const [storageDirty, setStorageDirty] = useState(0);
  const [showFirstUploadNudge, setShowFirstUploadNudge] = useState(false);

  const folder = useFolder();

  const handleExported = () => {
    const now = Date.now();
    writeMeta({ lastBackupAt: now });
    setLastBackupAt(now);
  };
  // Memoize so the object identity is stable across App renders where neither
  // viewerReceiptId nor the receipts array changed — stops downstream props
  // on ReceiptViewer from churning.
  const viewerReceipt = React.useMemo(
    () => (viewerReceiptId ? financialData.receipts.find(r => r.id === viewerReceiptId) ?? null : null),
    [viewerReceiptId, financialData.receipts],
  );

  const handleViewerClose = React.useCallback(() => setViewerReceiptId(null), []);

  const handleDeletePayment = async (paymentId: string) => {
    const current = financialData;
    const target = current.payments.find(p => p.id === paymentId);
    if (!target) return;

    const updatedPayments = current.payments.filter(p => p.id !== paymentId);
    let updatedReceipts = current.receipts;

    // If the dropped payment had a receipt, see if any other payment still
    // references it. If not, the orphan-aware delete sweeps the blob.
    if (target.receiptId) {
      try {
        const result = await deleteReceiptIfOrphaned(
          target.receiptId,
          updatedPayments,
          current.receipts,
          folder.handle,
        );
        updatedReceipts = result.receipts;
      } catch (e) {
        console.warn('Failed to clean up receipt after payment delete', e);
      }
    }

    const next: FinancialData = {
      ...current,
      payments: updatedPayments,
      receipts: updatedReceipts,
      lastUpdated: Date.now(),
    };
    setFinancialData(next);
    localStorage.setItem(FINANCIALS_KEY, JSON.stringify(next));
    setStorageDirty(t => t + 1);
  };

  const handleDeleteReceipt = (receiptId: string) => {
    setFinancialData(prev => {
      const updatedPayments = prev.payments.map(p =>
        p.receiptId === receiptId ? { ...p, receiptId: undefined } : p
      );
      const updatedReceipts = prev.receipts.filter(r => r.id !== receiptId);
      const next: FinancialData = {
        ...prev,
        payments: updatedPayments,
        receipts: updatedReceipts,
        lastUpdated: Date.now(),
      };
      localStorage.setItem(FINANCIALS_KEY, JSON.stringify(next));
      // Now that metadata is gone, no payment still references it — safe to
      // drop the file + thumbnail. Best-effort; UI already updated.
      deleteReceiptIfOrphaned(receiptId, updatedPayments, updatedReceipts, folder.handle)
        .catch(e => console.warn('Failed to delete receipt file', e));
      return next;
    });
    setStorageDirty(t => t + 1);
  };

  const handleSaveBanks = (newBanks: BankDetail[]) => {
    const updatedProfile = { ...profile, banks: newBanks };
    saveProfile(updatedProfile);
    setView('profile');
  };

  const generateInvoiceNumber = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const prefix = `${year}${month}`;
    
    const sameMonthInvoices = invoices.filter(inv => inv.invoiceNumber.startsWith(prefix));
    let nextNum = 1;
    
    if (sameMonthInvoices.length > 0) {
      const sequences = sameMonthInvoices.map(inv => {
        const seqStr = inv.invoiceNumber.substring(6);
        return parseInt(seqStr, 10) || 0;
      });
      nextNum = Math.max(...sequences) + 1;
    }
    
    return `${prefix}${String(nextNum).padStart(3, '0')}`;
  };

  const handleCreateNew = (clientName?: string) => {
    let clientAddress = '';
    
    if (clientName) {
      const pastInvoicesForClient = invoices
        .filter(inv => inv.clientName.toLowerCase().trim() === clientName.toLowerCase().trim())
        .sort((a, b) => b.createdAt - a.createdAt);
      
      if (pastInvoicesForClient.length > 0) {
        clientAddress = pastInvoicesForClient[0].clientAddress;
      }
    }

    const newInvoice: Invoice = {
      id: crypto.randomUUID(),
      invoiceNumber: generateInvoiceNumber(),
      date: new Date().toISOString().split('T')[0],
      dueDate: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      senderName: profile.name,
      senderEmail: profile.email,
      senderAddress: profile.address,
      clientName: clientName || '',
      clientAddress: clientAddress,
      items: [{ id: crypto.randomUUID(), description: '', period: '', amount: 0 }],
      taxRate: 0,
      currency: 'MYR',
      notes: '',
      status: 'draft',
      createdAt: Date.now(),
      banks: profile.banks.map(b => ({ ...b }))
    };
    setCurrentInvoice(newInvoice);
    setView('create');
  };

  const handleSaveInvoice = (invoice: Invoice) => {
    const existingIndex = invoices.findIndex(i => i.id === invoice.id);
    let updatedInvoices: Invoice[];
    if (existingIndex > -1) {
      updatedInvoices = [...invoices];
      updatedInvoices[existingIndex] = invoice;
    } else {
      updatedInvoices = [invoice, ...invoices];
    }
    setInvoices(updatedInvoices);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedInvoices));
    setView('list');
    setCurrentInvoice(null);
  };

  const handleUpdateInvoiceStatus = (id: string, newStatus: Invoice['status']) => {
    const updatedInvoices = invoices.map(inv => 
      inv.id === id ? { ...inv, status: newStatus } : inv
    );
    setInvoices(updatedInvoices);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedInvoices));
  };

  const handleDeleteInvoice = (id: string) => {
    const updated = invoices.filter(i => i.id !== id);
    setInvoices(updated);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  };

  const handleEditInvoice = (invoice: Invoice) => {
    setCurrentInvoice(invoice);
    setView('edit');
  };

  const handleViewInvoice = (invoice: Invoice) => {
    setCurrentInvoice(invoice);
    setView('view');
  };

  const handlePrint = () => {
    const originalTitle = document.title;
    if (currentInvoice) {
      const safeName = currentInvoice.clientName.replace(/[^a-z0-9]/gi, '_').substring(0, 30);
      document.title = `${currentInvoice.invoiceNumber}_${safeName}`;
    }
    window.print();
    document.title = originalTitle;
  };

  return (
    <div className="min-h-screen">
      <Sidebar
        currentView={view}
        onNavigate={setView}
        userName={profile.name}
        onOpenBackup={() => setBackupOpen(true)}
        lastBackupAt={lastBackupAt}
        storageDirtyToken={storageDirty}
      />

      <div className="md:pl-60 min-h-screen flex flex-col">
      <main className="flex-grow container mx-auto px-4 py-8 max-w-6xl">
        {view === 'dashboard' && (
          <Dashboard
            invoices={invoices}
            financialData={financialData}
            onViewHistory={() => setView('list')}
            onCreateNew={handleCreateNew}
            onFinancials={() => setView('financials')}
            onMonthly={() => setView('monthly')}
          />
        )}

        {view === 'list' && (
          <div className="space-y-6">
            <button 
              onClick={() => setView('dashboard')}
              className="text-primary-400 hover:text-primary-600 flex items-center gap-2 font-medium transition-colors"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
              Back to Dashboard
            </button>
            <InvoiceList 
              invoices={invoices} 
              onCreate={() => handleCreateNew()} 
              onEdit={handleEditInvoice}
              onView={handleViewInvoice}
              onDelete={handleDeleteInvoice}
              onUpdateStatus={handleUpdateInvoiceStatus}
            />
          </div>
        )}

        {view === 'profile' && (
          <ProfileView 
            profile={profile}
            onSave={saveProfile}
            onManageBanks={() => setView('banks')}
            onBack={() => setView('dashboard')}
          />
        )}

        {view === 'banks' && (
          <BankManagementView
            banks={profile.banks}
            onSave={handleSaveBanks}
            onBack={() => setView('profile')}
          />
        )}

        {view === 'financials' && (
          <FinancialTrackingView
            financialData={financialData}
            invoices={invoices}
            onBack={() => setView('dashboard')}
            onSave={handleSaveFinancials}
            onMonthly={() => setView('monthly')}
          />
        )}

        {view === 'monthly' && (
          <MonthlyTrackerView
            liabilities={financialData.liabilities}
            payments={financialData.payments}
            receipts={financialData.receipts}
            currency={financialData.currency}
            onBack={() => setView('financials')}
            onSavePayment={handleSavePayment}
            onViewReceipt={setViewerReceiptId}
          />
        )}

        {view === 'receipts' && (
          <ReceiptsView
            liabilities={financialData.liabilities}
            payments={financialData.payments}
            receipts={financialData.receipts}
            currency={financialData.currency}
            onBack={() => setView('dashboard')}
            onViewReceipt={setViewerReceiptId}
            onDeletePayment={handleDeletePayment}
          />
        )}

        {(view === 'create' || view === 'edit') && currentInvoice && (
          <InvoiceForm 
            invoice={currentInvoice} 
            onSave={handleSaveInvoice} 
            onCancel={() => setView(view === 'create' ? 'dashboard' : 'list')}
          />
        )}

        {view === 'view' && currentInvoice && (
          <div className="flex flex-col gap-6">
            <div className="flex justify-between items-center no-print">
              <button 
                onClick={() => setView('list')}
                className="text-primary-500 hover:text-primary-700 flex items-center gap-2 font-medium"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 19l-7-7m0 0l7-7m-7 7h18"/></svg>
                Back to History
              </button>
              <button 
                onClick={handlePrint}
                className="bg-primary-600 text-white px-6 py-2.5 rounded-xl hover:bg-primary-700 transition-all flex items-center gap-2 shadow-lg shadow-primary-100 font-bold"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/></svg>
                Print / Save PDF
              </button>
            </div>
            
            {/* The single wrapper for the preview */}
            <div className="invoice-container overflow-hidden print:m-0 print:p-[15mm] border border-primary-100 print:border-none">
              <InvoicePreview invoice={currentInvoice} />
            </div>
          </div>
        )}
      </main>
      
      <footer className="py-8 text-center text-primary-400 text-sm no-print">
        &copy; {new Date().getFullYear()} SmartFlow Invoice. Professional Billing.
      </footer>
      </div>

      <Suspense fallback={null}>
        <ReceiptViewer
          // Drive open from the stable id state, not from the lookup result.
          // If the receipt briefly can't be found during a re-render the
          // viewer stays open on its last-seen receipt rather than tearing
          // the whole Modal down and back up.
          open={viewerReceiptId !== null}
          onClose={handleViewerClose}
          receipt={viewerReceipt}
          payments={financialData.payments}
          onDelete={handleDeleteReceipt}
        />
      </Suspense>

      <BackupModal
        open={backupOpen}
        onClose={() => setBackupOpen(false)}
        onExported={handleExported}
        onImported={() => { /* BackupModal triggers a page reload for us */ }}
      />

      <FirstUploadNudge
        open={showFirstUploadNudge}
        onClose={() => setShowFirstUploadNudge(false)}
        onOpenBackup={() => setBackupOpen(true)}
      />
    </div>
  );
};

export default App;
