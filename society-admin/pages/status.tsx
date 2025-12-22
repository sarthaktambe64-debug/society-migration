// pages/status.tsx
'use client';

import React, { useState } from "react";
import { supabase } from "../lib/supabaseClient";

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

export default function StatusPage() {
  const [flatNo, setFlatNo] = useState("");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invoices, setInvoices] = useState<InvoiceView[]>([]);
  const [payments, setPayments] = useState<PaymentView[]>([]);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    setInvoices([]);
    setPayments([]);

  const { data: flats, error: flatErr } = await supabase
    .from("flats")
    .select("id")
    .eq("flat_number", flatNo.trim())
    .eq("owner_phone", phone.trim());

  console.log("flats result", { flats, flatErr });

    if (flatErr || !flats || !flats.length) {
      setError("Flat not found. Check flat number or phone.");
      setLoading(false);
      return;
    }
    const flatId = flats[0].id;

    const { data: invoiceRows, error: invErr } = await supabase
      .from("invoices")
      .select(
        "amount_due, opening_balance, closing_balance, created_at"
      )
      .eq("flat_id", flatId)
      .order("created_at", { ascending: false })
      .limit(6);

    if (invErr) {
      setError(invErr.message);
      setLoading(false);
      return;
    }

    const invView: InvoiceView[] =
      invoiceRows?.map((r: any) => ({
        billingmonth: r.created_at,
        amountdue: Number(r.amount_due || 0),
        openingbalance: Number(r.opening_balance || 0),
        closingbalance:
          r.closingbalance !== null ? Number(r.closing_balance) : null,
      })) ?? [];

    const { data: payRows, error: payErr } = await supabase
      .from("payments")
      .select("payment_date, amount_paid, payment_mode, reference_number")
      .eq("flat_id", flatId)
      .order("payment_date", { ascending: false })
      .limit(10);

    if (payErr) {
      setError(payErr.message);
      setLoading(false);
      return;
    }

    const payView: PaymentView[] =
      payRows?.map((p: any) => ({
        paymentdate: p.payment_date,
        amountpaid: Number(p.amount_paid || 0),
        paymentmode: p.payment_mode,
        referencenumber: p.reference_number,
      })) ?? [];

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
