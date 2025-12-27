// pages/admin/maintenance.tsx
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../lib/supabaseClient';
import { useAdminGuard } from '../../hooks/useAdminGuard';

type BillingCycle = {
  id: string;
  billing_month: string; // ISO date string
};

type Flat = {
  id: string;
  flat_number: string;
  owner_name: string;
  occupancy_status: string;
  legacy_balance_remaining: number;
};

type Invoice = {
  id: string;
  flat_id: string;
  billing_cycle_id: string;
  amount_due: number;
  status: string;
};

type InvoiceRow = {
  invoice: Invoice;
  flat: Flat;
  paid_for_invoice: number;
  due_for_invoice: number;
};

type PaymentHistoryItem = {
  id: string;
  payment_date: string;
  amount_paid: number;
  payment_mode: string;
  reference_number: string | null;
  received_by: string | null;
  billing_month: string | null;
};

type ImportedRow = {
  id: string;
  txn_date: string;
  amount: number;
  narration: string;
  match_confidence: 'confident' | 'possible' | 'unmatched';
  match_reason: string | null;
  matched_flat_id: string | null;
  matched_invoice_id: string | null;
  status: 'pending' | 'posted' | 'ignored';
  flats?: { flatnumber: string; ownername: string } | null;
};

// ---------- data helpers ----------

async function fetchBillingCycles(): Promise<BillingCycle[]> {
  const { data, error } = await supabase
    .from('billing_cycles')
    .select('id, billing_month')
    .order('billing_month', { ascending: false });

  if (error) throw error;
  return data || [];
}

async function fetchInvoiceRows(billingCycleId: string): Promise<InvoiceRow[]> {
  const { data: invoicesData, error: invErr } = await supabase
    .from('invoices')
    .select(
      `
      id,
      flat_id,
      billing_cycle_id,
      amount_due,
      status,
      flats (
        id,
        flat_number,
        owner_name,
        occupancy_status,
        legacy_balance_remaining
      )
    `
    )
    .eq('billing_cycle_id', billingCycleId);

  if (invErr) throw invErr;
  if (!invoicesData?.length) return [];

  const invoiceIds = invoicesData.map((inv: any) => inv.id as string);

  const { data: paymentsAgg, error: payErr } = await supabase
    .from('payments')
    .select('invoice_id, amount_paid')
    .in('invoice_id', invoiceIds);

  if (payErr) throw payErr;

  const paidMap = new Map<string, number>();
  (paymentsAgg || []).forEach((p: any) => {
    const prev = paidMap.get(p.invoice_id) || 0;
    paidMap.set(p.invoice_id, prev + Number(p.amount_paid || 0));
  });

  const rows: InvoiceRow[] = invoicesData.map((inv: any) => {
    const paid = paidMap.get(inv.id) || 0;
    const due = Math.max(Number(inv.amount_due || 0) - paid, 0);

    const flat: Flat = {
      id: inv.flats.id,
      flat_number: inv.flats.flat_number,
      owner_name: inv.flats.owner_name,
      occupancy_status: inv.flats.occupancy_status,
      legacy_balance_remaining: Number(inv.flats.legacy_balance_remaining || 0),
    };

    const invoice: Invoice = {
      id: inv.id,
      flat_id: inv.flat_id,
      billing_cycle_id: inv.billing_cycle_id,
      amount_due: Number(inv.amount_due || 0),
      status: inv.status,
    };

    return {
      invoice,
      flat,
      paid_for_invoice: paid,
      due_for_invoice: due,
    };
  });

  rows.sort((a, b) => a.flat.flat_number.localeCompare(b.flat.flat_number));
  return rows;
}

// ---------- main page ----------

export default function MaintenancePage() {
  const router = useRouter();
  const { loading: guardLoading, isAdmin } = useAdminGuard();

  const [cycles, setCycles] = useState<BillingCycle[]>([]);
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle | null>(null);
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedRow, setSelectedRow] = useState<InvoiceRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyFlat, setHistoryFlat] = useState<Flat | null>(null);

  const [reminderText, setReminderText] = useState('');

  const totalDue = rows.reduce((s, r) => s + r.invoice.amount_due, 0);
  const totalPaid = rows.reduce((s, r) => s + r.paid_for_invoice, 0);
  const totalRemaining = rows.reduce((s, r) => s + r.due_for_invoice, 0);

  useEffect(() => {
    (async () => {
      try {
        const c = await fetchBillingCycles();
        setCycles(c);
        if (c.length) setSelectedCycle(c[0]);
      } catch (e) {
        console.error(e);
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedCycle) return;
    setLoading(true);
    fetchInvoiceRows(selectedCycle.id)
      .then(setRows)
      .catch((e) => console.error(e))
      .finally(() => setLoading(false));
  }, [selectedCycle]);

  const handleCycleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    const cy = cycles.find((c) => c.id === id) || null;
    setSelectedCycle(cy);
  };

  const handleMarkPaymentClick = (row: InvoiceRow) => {
    setSelectedRow(row);
    setDialogOpen(true);
  };

  const reloadRowsForCurrentCycle = async () => {
    if (!selectedCycle) return;
    setLoading(true);
    const newRows = await fetchInvoiceRows(selectedCycle.id);
    setRows(newRows);
    setLoading(false);
  };

  const handlePaymentSaved = async () => {
    await reloadRowsForCurrentCycle();
    setDialogOpen(false);
    setSelectedRow(null);
  };

  const handleViewHistoryClick = (row: InvoiceRow) => {
    setHistoryFlat(row.flat);
    setHistoryOpen(true);
  };

  const handleCopyWhatsAppReminders = () => {
    if (!rows.length || !selectedCycle) return;

    const pendingRows = rows.filter((r) => r.invoice.status !== 'Paid');

    const monthLabel = new Date(
      selectedCycle.billing_month
    ).toLocaleString('en-IN', {
      month: 'short',
      year: 'numeric',
    });

    const upiId = 'yourupi@bank'; // TODO: change

    const messages = pendingRows.map((r) => {
      return (
        `Hi ${r.flat.owner_name},\n` +
        `Your maintenance for ${monthLabel} for Flat ${r.flat.flat_number} is due.\n` +
        `Current month: ₹${r.due_for_invoice.toFixed(0)}.\n` +
        `Old pending: ₹${r.flat.legacy_balance_remaining.toFixed(0)}.\n` +
        `Please pay to ${upiId}.\n` +
        `- Aditi Amber Society`
      );
    });

    setReminderText(messages.join('\n\n---\n\n'));
  };

  const handleDownloadCsv = () => {
    if (!rows.length || !selectedCycle) {
      alert('No data to export for this month.');
      return;
    }

    const monthLabel = new Date(
      selectedCycle.billing_month
    ).toLocaleString('en-IN', {
      month: 'short',
      year: 'numeric',
    });

    const headers = [
      'Flat',
      'Owner',
      'Occupancy',
      'Old pending',
      'Current due',
      'Current paid',
      'Current remaining',
      'Status',
    ];

    const csvRows = rows.map((r) => [
      r.flat.flat_number,
      r.flat.owner_name,
      r.flat.occupancy_status,
      r.flat.legacy_balance_remaining.toFixed(0),
      r.invoice.amount_due.toFixed(0),
      r.paid_for_invoice.toFixed(0),
      r.due_for_invoice.toFixed(0),
      r.invoice.status,
    ]);

    const escape = (value: string) => {
      const v = value.replace(/"/g, '""');
      return `"${v}"`;
    };

    const lines = [
      headers.map(escape).join(','),
      ...csvRows.map((row) => row.map((v) => escape(String(v))).join(',')),
    ];

    const csvContent = lines.join('\r\n');

    const blob = new Blob([csvContent], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    const safeMonth = monthLabel.replace(/[^a-zA-Z0-9_-]/g, '-');
    link.download = `maintenance-${safeMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  if (guardLoading) {
    return <div style={{ padding: 16 }}>Checking access...</div>;
  }

  if (!isAdmin) {
    return null;
  }

  // NOTE: for now, hardcode societyId once you know it
  const currentSocietyId = 'YOUR-SOCIETY-ID-HERE'; // TODO replace

  return (
    <div style={{ padding: 16, maxWidth: 1100, margin: '0 auto' }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
        }}
      >
        <div>
          <h1 style={{ margin: 0 }}>ADITI AMBAR SOCIETY</h1>
          <h2 style={{ margin: 0 }}>Monthly Maintenance</h2>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => router.push('/change-password')}>
            Change password
          </button>
          <button onClick={handleLogout}>Logout</button>
        </div>
      </header>

      <div style={{ marginBottom: 12 }}>
        <label>
          Month:{' '}
          <select
            value={selectedCycle?.id || ''}
            onChange={handleCycleChange}
          >
            <option value="">Select month</option>
            {cycles.map((c) => {
              const label = new Date(c.billing_month).toLocaleString(
                'en-IN',
                {
                  month: 'short',
                  year: 'numeric',
                }
              );
              return (
                <option key={c.id} value={c.id}>
                  {label}
                </option>
              );
            })}
          </select>
        </label>
      </div>

      <div style={{ marginBottom: 12, display: 'flex', gap: 8 }}>
        <button onClick={handleCopyWhatsAppReminders}>
          Copy WhatsApp reminders (pending only)
        </button>
        <button onClick={handleDownloadCsv}>
          Download CSV for this month
        </button>
      </div>

      {reminderText && (
        <div style={{ marginBottom: 12 }}>
          <textarea
            value={reminderText}
            readOnly
            style={{ width: '100%', height: 200 }}
            onFocus={(e) => e.target.select()}
          />
        </div>
      )}

      <div style={{ marginBottom: 8, fontSize: 14 }}>
        <span>Total due: ₹{totalDue.toFixed(0)} </span> |{' '}
        <span>Collected: ₹{totalPaid.toFixed(0)} </span> |{' '}
        <span>Pending: ₹{totalRemaining.toFixed(0)}</span>
      </div>

      {loading && <div>Loading...</div>}
      {!loading && !rows.length && <div>No data for this month.</div>}
      {!loading && rows.length > 0 && (
        <table className="maintenance-table">
          <thead>
            <tr>
              <th>Flat</th>
              <th>Owner</th>
              <th>Occupancy</th>
              <th>Old pending</th>
              <th>Current due</th>
              <th>Current paid</th>
              <th>Current remaining</th>
              <th>Status</th>
              <th>Mark</th>
              <th>History</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.invoice.id}>
                <td>{r.flat.flat_number}</td>
                <td>{r.flat.owner_name}</td>
                <td>{r.flat.occupancy_status}</td>
                <td>₹{r.flat.legacy_balance_remaining.toFixed(0)}</td>
                <td>₹{r.invoice.amount_due.toFixed(0)}</td>
                <td>₹{r.paid_for_invoice.toFixed(0)}</td>
                <td>₹{r.due_for_invoice.toFixed(0)}</td>
                <td>{r.invoice.status}</td>
                <td>
                  <button onClick={() => handleMarkPaymentClick(r)}>
                    Mark Payment
                  </button>
                </td>
                <td>
                  <button
                    onClick={() => handleViewHistoryClick(r)}
                    style={{ marginLeft: 4 }}
                  >
                    Payment History
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Bank CSV import panel */}
      <BankImportPanel
        societyId={currentSocietyId}
        billingCycleId={selectedCycle?.id || null}
        onPosted={reloadRowsForCurrentCycle}
      />

      <MarkPaymentDialog
        open={dialogOpen}
        row={selectedRow}
        billingCycle={selectedCycle}
        onClose={() => setDialogOpen(false)}
        onSaved={handlePaymentSaved}
      />

      <PaymentHistoryDialog
        open={historyOpen}
        flat={historyFlat}
        onClose={() => setHistoryOpen(false)}
      />
    </div>
  );
}

// ---------- MarkPaymentDialog ----------

type MarkPaymentDialogProps = {
  open: boolean;
  row: InvoiceRow | null;
  billingCycle: BillingCycle | null;
  onClose: () => void;
  onSaved: () => void;
};

function MarkPaymentDialog({
  open,
  row,
  billingCycle,
  onClose,
  onSaved,
}: MarkPaymentDialogProps) {
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [paymentMode, setPaymentMode] = useState('UPI');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [receivedBy, setReceivedBy] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open || !row || !billingCycle) return null;

  const handleSubmit = async () => {
    const amt = parseFloat(amountPaid);
    if (isNaN(amt) || amt <= 0) {
      alert('Enter a valid amount');
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.rpc('record_payment', {
      in_p_flat_id: row.flat.id,
      in_p_billing_cycle_id: billingCycle.id,
      in_p_amount_paid: amt,
      in_p_payment_date: paymentDate,
      in_p_payment_mode: paymentMode,
      in_p_reference_number: referenceNumber || null,
      in_p_received_by: receivedBy || null,
    });

    setSubmitting(false);

    if (error) {
      console.error(error);
      alert('Error recording payment');
    } else {
      onSaved();
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          background: '#111',
          color: '#eee',
          padding: 16,
          minWidth: 320,
          borderRadius: 8,
          boxShadow: '0 8px 24px rgba(0,0,0,0.8)',
        }}
      >
        <h3>Mark Payment</h3>
        <div>
          <strong>Flat:</strong> {row.flat.flat_number} – {row.flat.owner_name}
        </div>
        <div>
          <strong>Current due:</strong> ₹{row.due_for_invoice.toFixed(0)}
        </div>
        <div>
          <strong>Old pending:</strong> ₹
          {row.flat.legacy_balance_remaining.toFixed(0)}
        </div>

        <label style={{ display: 'block', marginTop: 8 }}>
          Amount paid
          <input
            type="number"
            value={amountPaid}
            onChange={(e) => setAmountPaid(e.target.value)}
            style={{ width: '100%', marginTop: 4 }}
          />
        </label>

        <label style={{ display: 'block', marginTop: 8 }}>
          Payment date
          <input
            type="date"
            value={paymentDate}
            onChange={(e) => setPaymentDate(e.target.value)}
            style={{ width: '100%', marginTop: 4 }}
          />
        </label>

        <label style={{ display: 'block', marginTop: 8 }}>
          Payment mode
          <select
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value)}
            style={{ width: '100%', marginTop: 4 }}
          >
            <option value="UPI">UPI</option>
            <option value="Cash">Cash</option>
            <option value="BankTransfer">Bank Transfer</option>
            <option value="Cheque">Cheque</option>
            <option value="Other">Other</option>
          </select>
        </label>

        <label style={{ display: 'block', marginTop: 8 }}>
          Reference number
          <input
            type="text"
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            style={{ width: '100%', marginTop: 4 }}
          />
        </label>

        <label style={{ display: 'block', marginTop: 8 }}>
          Received by
          <input
            type="text"
            value={receivedBy}
            onChange={(e) => setReceivedBy(e.target.value)}
            style={{ width: '100%', marginTop: 4 }}
          />
        </label>

        <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
          <button onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button onClick={handleSubmit} disabled={submitting}>
            Save payment
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- PaymentHistoryDialog ----------

type PaymentHistoryDialogProps = {
  open: boolean;
  flat: Flat | null;
  onClose: () => void;
};

function PaymentHistoryDialog({
  open,
  flat,
  onClose,
}: PaymentHistoryDialogProps) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<PaymentHistoryItem[]>([]);

  useEffect(() => {
    if (!open || !flat) return;

    setLoading(true);

    supabase
      .from('payments')
      .select(
        `
        id,
        amount_paid,
        payment_date,
        payment_mode,
        reference_number,
        received_by,
        invoices (
          billing_cycles (
            billing_month
          )
        )
      `
      )
      .eq('flat_id', flat.id)
      .order('payment_date', { ascending: false })
      .then(({ data, error }) => {
        if (error) {
          console.error(error);
          setItems([]);
        } else {
          const mapped = (data || []).map((p: any) => ({
            id: p.id,
            payment_date: p.payment_date,
            amount_paid: Number(p.amount_paid || 0),
            payment_mode: p.payment_mode,
            reference_number: p.reference_number,
            received_by: p.received_by,
            billing_month: p.invoices?.billing_cycles?.billing_month || null,
          }));
          setItems(mapped);
        }
      })
      .finally(() => setLoading(false));
  }, [open, flat]);

  if (!open || !flat) return null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          background: '#111',
          color: '#eee',
          padding: 16,
          minWidth: 320,
          borderRadius: 8,
          boxShadow: '0 8px 24px rgba(0,0,0,0.8)',
        }}
      >
        <h3>
          Payment history – Flat {flat.flat_number} ({flat.owner_name})
        </h3>

        {loading && <div>Loading...</div>}
        {!loading && !items.length && <div>No payments recorded.</div>}

        {!loading && items.length > 0 && (
          <table
            border={1}
            cellPadding={4}
            cellSpacing={0}
            style={{ width: '100%', marginTop: 8 }}
          >
            <thead>
              <tr>
                <th>Date</th>
                <th>Month</th>
                <th>Amount</th>
                <th>Mode</th>
                <th>Ref</th>
                <th>Received by</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => {
                const monthLabel = it.billing_month
                  ? new Date(it.billing_month).toLocaleString('en-IN', {
                      month: 'short',
                      year: 'numeric',
                    })
                  : '-';

                return (
                  <tr key={it.id}>
                    <td>{it.payment_date}</td>
                    <td>{monthLabel}</td>
                    <td>₹{it.amount_paid.toFixed(0)}</td>
                    <td>{it.payment_mode}</td>
                    <td>{it.reference_number || '-'}</td>
                    <td>{it.received_by || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        <div style={{ marginTop: 12 }}>
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

// ---------- BankImportPanel ----------

type BankImportPanelProps = {
  societyId: string;
  billingCycleId: string | null;
  onPosted: () => Promise<void> | void;
};

function BankImportPanel({
  societyId,
  billingCycleId,
  onPosted,
}: BankImportPanelProps) {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ImportedRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);

  const loadRows = async () => {
    if (!societyId) return;
    setLoading(true);

    let query = supabase
      .from('imported_bank_rows')
      .select(
        `
        id,
        txn_date,
        amount,
        narration,
        match_confidence,
        match_reason,
        matched_flat_id,
        matched_invoice_id,
        status,
        flats!imported_bank_rows_matched_flat_id_fkey (
          flatnumber,
          ownername
        )
      `
      )
      .eq('society_id', societyId)
      .eq('status', 'pending')
      .order('txn_date', { ascending: true });

    if (billingCycleId) {
      query = query.eq('billingcycle_id', billingCycleId);
    }

    const { data, error } = await query;
    if (!error && data) setRows(data as any);
    setLoading(false);
  };

  useEffect(() => {
    loadRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [societyId, billingCycleId]);

  const handleUpload = async () => {
    if (!file || !societyId) return;
    const formData = new FormData();
    formData.append('file', file);
    const url = `/api/bank/import?societyId=${societyId}${
      billingCycleId ? `&billingCycleId=${billingCycleId}` : ''
    }`;
    const res = await fetch(url, {
      method: 'POST',
      body: formData,
    });
    if (res.ok) {
      await loadRows();
      setFile(null);
    } else {
      alert('CSV upload failed');
    }
  };

  const handlePostSelected = async () => {
    const ids = rows
      .filter((r) => r.status === 'pending' && r.matched_flat_id)
      .map((r) => r.id);
    if (!ids.length) {
      alert('No matched rows to post');
      return;
    }
    setPosting(true);
    const res = await fetch('/api/bank/post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rowIds: ids }),
    });
    setPosting(false);
    if (res.ok) {
      await loadRows();
      await onPosted();
    } else {
      alert('Posting payments failed');
    }
  };

  return (
    <div style={{ marginTop: 32 }}>
      <h3>Bank CSV import (auto entry)</h3>
      <p style={{ fontSize: 13 }}>
        Upload your bank statement CSV. The system will try to match credits to
        flats and current-month invoices. You can then post all matched rows as
        payments in one click.
      </p>

      <div style={{ marginBottom: 8, display: 'flex', gap: 8 }}>
        <input
          type="file"
          accept=".csv"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
        />
        <button onClick={handleUpload} disabled={!file}>
          Upload CSV
        </button>
        <button onClick={loadRows} disabled={loading}>
          Refresh imported rows
        </button>
        <button onClick={handlePostSelected} disabled={posting || !rows.length}>
          Post matched rows
        </button>
      </div>

      {loading && <div>Loading imported rows…</div>}

      {!loading && !rows.length && (
        <div style={{ fontSize: 13 }}>No pending imported rows.</div>
      )}

      {!loading && rows.length > 0 && (
        <table
          border={1}
          cellPadding={4}
          cellSpacing={0}
          style={{ width: '100%', fontSize: 12, marginTop: 8 }}
        >
          <thead>
            <tr>
              <th>Date</th>
              <th>Amount</th>
              <th>Narration</th>
              <th>Match</th>
              <th>Flat</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.txn_date
                    ? new Date(r.txn_date).toLocaleDateString('en-IN')
                    : '-'}
                </td>
                <td>₹{r.amount.toFixed(0)}</td>
                <td>{r.narration}</td>
                <td>
                  {r.match_confidence}{' '}
                  {r.match_reason ? `(${r.match_reason})` : ''}
                </td>
                <td>
                  {r.flats
                    ? `${r.flats.flatnumber} – ${r.flats.ownername}`
                    : 'Unmatched'}
                </td>
                <td>{r.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
