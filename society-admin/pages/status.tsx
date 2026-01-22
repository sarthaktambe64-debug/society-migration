// pages/status.tsx
'use client';

import React, { useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { checkStatusSchema, validateInput } from "../lib/validation";

type InvoiceView = {
  billingmonth: string;
  amountdue: number;
  openingbalance: number;
  closingbalance: number | null;
};

type PaymentView = {
  paymentdate: string;
  amountpaid: number;
  paymentmode: string;
  referencenumber: string | null;
};

type FlatDetails = {
  id: string;
  flat_number: string;
  owner_name: string;
  maintenance_due: number;
  amount_paid: number;
  total_payable: number;
  legacy_opening_balance: number;
};

export default function StatusPage() {
  const [flatNo, setFlatNo] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<InvoiceView[]>([]);
  const [payments, setPayments] = useState<PaymentView[]>([]);
  const [flatData, setFlatData] = useState<FlatDetails | null>(null);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    setInvoices([]);
    setPayments([]);
    setFlatData(null);

    // --- Input Validation ---
    // OWASP: Validate and sanitize all user inputs
    const validation = validateInput(checkStatusSchema, { flatNo, phone });
    if (!validation.success) {
      setError(validation.error);
      setLoading(false);
      return;
    }

    const { data: flats, error: flatErr } = await supabase
      .from("flats")
      .select("id, flat_number, owner_name, maintenance_due, amount_paid, total_payable, legacy_opening_balance")
      .eq("flat_number", validation.data.flatNo)
      .eq("owner_phone", validation.data.phone);

    console.log("flats result", { flats, flatErr });

    if (flatErr || !flats || !flats.length) {
      setError("Flat not found. Check flat number or phone.");
      setLoading(false);
      return;
    }
    const flat = flats[0];
    const flatId = flat.id;

    // Set flat details for display
    setFlatData({
      id: flat.id,
      flat_number: flat.flat_number,
      owner_name: flat.owner_name || '',
      maintenance_due: Number(flat.maintenance_due || 0),
      amount_paid: Number(flat.amount_paid || 0),
      total_payable: Number(flat.total_payable || 0),
      legacy_opening_balance: Number(flat.legacy_opening_balance || 0)
    });

    // ... (rest of invoice logic) ...
    // Inside return JSX (I will need to use multi_replace for this or ensure I capture enough context, 
    // but here I'm replacing the logic first. I should do the UI separately or grab more context).

    // Actually, let's just make the query change here, and I'll do a separate replace for the UI to be safe.
    // Waiting... I should probably do it in one go if possible or use multi-replace.
    // I'll stick to replacing the data fetching part first.

    // --- Dynamic Calculation Logic ---
    // 1. Fetch ALL invoices for this flat to sum up billing
    const { data: allInvoices, error: allInvErr } = await supabase
      .from("invoices")
      .select("amount_due, created_at")
      .eq("flat_id", flatId);

    if (allInvErr) {
      setError(allInvErr.message);
      setLoading(false);
      return;
    }

    // 2. Fetch ALL payments for this flat
    const { data: allPayments, error: allPayErr } = await supabase
      .from("payments")
      .select("amount_paid, payment_date")
      .eq("flat_id", flatId);

    if (allPayErr) {
      setError(allPayErr.message);
      setLoading(false);
      return;
    }

    // 3. Calculate Totals Live
    const totalBilled = (allInvoices || []).reduce((sum, inv) => sum + Number(inv.amount_due || 0), 0);
    const totalPaid = (allPayments || []).reduce((sum, pay) => sum + Number(pay.amount_paid || 0), 0);
    const legacyOpening = Number(flat.legacy_opening_balance || 0);

    // Formula: (Old Opening) + (All New Bills) - (All Payments)
    const liveTotalPayable = legacyOpening + totalBilled - totalPaid;

    // Set flat details for display
    setFlatData({
      id: flat.id,
      flat_number: flat.flat_number,
      owner_name: flat.owner_name || '',
      maintenance_due: totalBilled, // Showing total billed since migration as "Maintenance Due" (or we could show just current FY)
      amount_paid: totalPaid,
      total_payable: liveTotalPayable,
      legacy_opening_balance: legacyOpening
    });

    // --- Prepare Views (Limit recent history) ---

    // Recent Invoices (Last 6)
    // We already fetched all, so we can just sort and slice client-side or re-query if we wanted 'closing_balance' logic.
    // However, existing invoices table might not have correct 'closing_balance' until we run the rollover script.
    // For now, let's just show the raw invoice data from the 'allInvoices' fetch, but sorted.
    // To support 'opening/closing' visualization in the table, we need complex logic or just show the Amount Due.
    // Let's stick to the existing query for the Table View to keep specific column data if available, 
    // OR just simpler one. The user's previous code fetched specific columns. Let's re-fetch with limit for the UI table to match schema.

    const { data: invoiceRows } = await supabase
      .from("invoices")
      .select("amount_due, opening_balance, closing_balance, created_at")
      .eq("flat_id", flatId)
      .order("created_at", { ascending: false })
      .limit(6);

    const invView: InvoiceView[] =
      (invoiceRows || []).map((r: any) => ({
        billingmonth: r.created_at,
        amountdue: Number(r.amount_due || 0),
        openingbalance: Number(r.opening_balance || 0),
        closingbalance:
          r.closing_balance !== null ? Number(r.closing_balance) : null,
      }));

    // Recent Payments (Last 10)
    const { data: payRows } = await supabase
      .from("payments")
      .select("payment_date, amount_paid, payment_mode, reference_number")
      .eq("flat_id", flatId)
      .order("payment_date", { ascending: false })
      .limit(10);

    const payView: PaymentView[] =
      (payRows || []).map((p: any) => ({
        paymentdate: p.payment_date,
        amountpaid: Number(p.amount_paid || 0),
        paymentmode: p.payment_mode,
        referencenumber: p.reference_number,
      }));

    setInvoices(invView);
    setPayments(payView);
    setLoading(false);
  };

  return (
    <div className="status-page">
      <h1 className="status-title">Maintenance Status</h1>

      <form className="status-form" onSubmit={handleCheck}>
        <div className="form-row">
          <label htmlFor="flatNo">Flat number</label>
          <input
            id="flatNo"
            value={flatNo}
            onChange={(e) => setFlatNo(e.target.value)}
            placeholder="e.g. 101"
          />
        </div>
        <div className="form-row">
          <label htmlFor="phone">Registered phone</label>
          <input
            id="phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="10-digit mobile"
          />
        </div>
        <button className="primary-btn" type="submit" disabled={loading}>
          {loading ? "Loading..." : "Check status"}
        </button>
      </form>

      {error && <p className="error-text">{error}</p>}

      {flatData && (
        <section className="card">
          <h2>Flat Details: {flatData.flat_number}</h2>
          <div className="status-grid">
            <div className="stat-item">
              <span className="stat-label">Owner</span>
              <span className="stat-value">{flatData.owner_name}</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">Opening Bal (FY26)</span>
              <span className="stat-value">₹ {flatData.legacy_opening_balance.toLocaleString('en-IN')}</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">Total Billed</span>
              <span className="stat-value">₹ {flatData.maintenance_due.toLocaleString('en-IN')}</span>
            </div>
            <div className="stat-item">
              <span className="stat-label">Amt Paid (FY26)</span>
              <span className="stat-value">₹ {flatData.amount_paid.toLocaleString('en-IN')}</span>
            </div>
            <div className="stat-item highlight">
              <span className="stat-label">Total Payable</span>
              <span className="stat-value negative">₹ {flatData.total_payable.toLocaleString('en-IN')}</span>
            </div>
          </div>
        </section>
      )}

      {!!invoices.length && (
        <section className="card">
          <h2>Recent bills</h2>
          <table className="status-table">
            <thead>
              <tr>
                <th>Month</th>
                <th>Opening</th>
                <th>Current due</th>
                <th>Closing</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv, idx) => {
                const monthLabel = new Date(inv.billingmonth).toLocaleString(
                  "en-IN",
                  { month: "short", year: "numeric" }
                );
                return (
                  <tr key={idx}>
                    <td>{monthLabel}</td>
                    <td>{inv.openingbalance.toFixed(0)}</td>
                    <td>{inv.amountdue.toFixed(0)}</td>
                    <td>
                      {inv.closingbalance !== null
                        ? inv.closingbalance.toFixed(0)
                        : "-"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {!!payments.length && (
        <section className="card">
          <h2>Payment history</h2>
          <table className="status-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Amount</th>
                <th>Mode</th>
                <th>Ref</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p, idx) => (
                <tr key={idx}>
                  <td>
                    {new Date(p.paymentdate).toLocaleDateString("en-IN")}
                  </td>
                  <td>{p.amountpaid.toFixed(0)}</td>
                  <td>{p.paymentmode}</td>
                  <td>{p.referencenumber || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <style jsx>{`
        .status-page {
          max-width: 900px;
          margin: 32px auto;
          padding: 24px;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI",
            sans-serif;
        }

        .status-title {
          font-size: 28px;
          font-weight: 600;
          margin-bottom: 20px;
        }

        .status-form {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
          gap: 16px;
          align-items: end;
          margin-bottom: 20px;
        }

        .form-row {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        label {
          font-size: 14px;
          font-weight: 500;
        }

        input {
          padding: 8px 10px;
          border-radius: 4px;
          border: 1px solid #ccc;
          font-size: 14px;
        }

        .primary-btn {
          padding: 10px 16px;
          border-radius: 4px;
          border: none;
          background: #2563eb;
          color: white;
          font-weight: 500;
          cursor: pointer;
          height: 40px;
        }

        .primary-btn[disabled] {
          opacity: 0.6;
          cursor: default;
        }

        .error-text {
          color: #dc2626;
          margin-bottom: 12px;
        }

        .card {
          margin-top: 20px;
          padding: 16px;
          border-radius: 8px;
          border: 1px solid #e5e7eb;
          background: #f9fafb;
        }

        .card h2 {
          font-size: 18px;
          margin-bottom: 12px;
        }

        .status-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 14px;
        }

        .status-table th,
        .status-table td {
          padding: 8px 10px;
          border: 1px solid #e5e7eb;
          text-align: left;
        }

        .status-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 16px;
          margin-top: 10px;
        }

        .stat-item {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding: 12px;
          background: white;
          border: 1px solid #e5e7eb;
          border-radius: 6px;
        }

        .stat-item.highlight {
          background-color: #eff6ff;
          border-color: #bfdbfe;
        }

        .stat-label {
          font-size: 13px;
          color: #6b7280;
          font-weight: 500;
        }

        .stat-value {
          font-size: 18px;
          font-weight: 600;
          color: #1f2937;
        }

        .stat-value.negative {
          color: #dc2626;
        }

        .status-table th {
          background: #eff6ff;
          font-weight: 600;
        }

        .status-table tbody tr:nth-child(even) {
          background: #f3f4f6;
        }
      `}</style>
    </div>
  );
}
