// pages/status.tsx
'use client';

import { useState } from "react";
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

    // 1. Find flat by flatnumber and phone (ownerphone or tenantphone)
    const { data: flats, error: flatErr } = await supabase
      .from('flats')
      .select('id')
      .eq('flatnumber', flatNo.trim()) // was flat_number
      //.or(`ownerphone.eq.${phone.trim()}`); // was owner_phone

    if (flatErr || !flats || !flats.length) {
      setError("Flat not found. Check flat number or phone.");
      setLoading(false);
      return;
    }
    const flatId = flats[0].id;

    // 2. Fetch recent invoices
    const { data: invoiceRows, error: invErr } = await supabase
      .from("invoices")
      .select("amountdue, openingbalance, closingbalance, billingcycles(billingmonth)")
      .eq("flatid", flatId)
      .order("createdat", { ascending: false })
      .limit(6);

    if (invErr) {
      setError(invErr.message);
      setLoading(false);
      return;
    }

    const invView: InvoiceView[] =
      invoiceRows?.map((r: any) => ({
        billingmonth: r.billingcycles.billingmonth,
        amountdue: Number(r.amountdue || 0),
        openingbalance: Number(r.openingbalance || 0),
        closingbalance:
          r.closingbalance !== null ? Number(r.closingbalance) : null,
      })) ?? [];

    // 3. Fetch recent payments
    const { data: payRows, error: payErr } = await supabase
      .from("payments")
      .select("paymentdate, amountpaid, paymentmode, referencenumber")
      .eq("flatid", flatId)
      .order("paymentdate", { ascending: false })
      .limit(10);

    if (payErr) {
      setError(payErr.message);
      setLoading(false);
      return;
    }

    const payView: PaymentView[] =
      payRows?.map((p: any) => ({
        paymentdate: p.paymentdate,
        amountpaid: Number(p.amountpaid || 0),
        paymentmode: p.paymentmode,
        referencenumber: p.referencenumber,
      })) ?? [];

    setInvoices(invView);
    setPayments(payView);
    setLoading(false);
  };

  return (
    <div style={{ padding: 16, maxWidth: 600, margin: "20px auto" }}>
      <h2>Maintenance Status</h2>
      <form onSubmit={handleCheck} style={{ marginBottom: 16 }}>
        <div>
          <label>Flat number</label>
          <input
            value={flatNo}
            onChange={e => setFlatNo(e.target.value)}
            placeholder="e.g. 101"
          />
        </div>
        <div>
          <label>Registered phone</label>
          <input
            value={phone}
            onChange={e => setPhone(e.target.value)}
            placeholder="10-digit mobile"
          />
        </div>
        <button type="submit" disabled={loading}>
          {loading ? "Loading..." : "Check status"}
        </button>
      </form>
      {error && <p style={{ color: "red" }}>{error}</p>}

      {!!invoices.length && (
        <div>
          <h3>Recent bills</h3>
          <table border={1} cellPadding={4}>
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
                const monthLabel = new Date(
                  inv.billingmonth
                ).toLocaleString("en-IN", { month: "short", year: "numeric" });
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
        </div>
      )}

      {!!payments.length && (
        <div style={{ marginTop: 16 }}>
          <h3>Payment history</h3>
          <table border={1} cellPadding={4}>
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
        </div>
      )}
    </div>
  );
}
