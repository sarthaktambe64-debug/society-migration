import type { NextApiRequest, NextApiResponse } from 'next';
import { supabase } from '../../../lib/supabaseClient';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.status(405).end();
    return;
  }

  const { rowIds } = req.body as { rowIds: string[] };

  if (!Array.isArray(rowIds) || !rowIds.length) {
    res.status(400).json({ error: 'rowIds array is required' });
    return;
  }

  // load imported rows
  const { data: rows, error } = await supabase
    .from('imported_bank_rows')
    .select('*')
    .in('id', rowIds)
    .eq('status', 'pending');

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  if (!rows || !rows.length) {
    res.status(200).json({ posted: 0 });
    return;
  }

  // for each row, call record_payment
  const results: { id: string; ok: boolean; err?: string }[] = [];

  for (const r of rows as any[]) {
    if (!r.matched_flat_id || !r.matched_invoice_id) {
      results.push({
        id: r.id,
        ok: false,
        err: 'Missing matched flat or invoice',
      });
      continue;
    }

    // find billing cycle for that invoice
    const { data: inv, error: invErr } = await supabase
      .from('invoices')
      .select('id, flatid, billingcycleid')
      .eq('id', r.matched_invoice_id)
      .single();

    if (invErr || !inv) {
      results.push({
        id: r.id,
        ok: false,
        err: 'Invoice not found',
      });
      continue;
    }

    const rpcRes = await supabase.rpc('record_payment', {
      in_p_flat_id: inv.flatid,
      in_p_billing_cycle_id: inv.billingcycleid,
      in_p_amount_paid: r.amount,
      in_p_payment_date: r.txn_date,
      in_p_payment_mode: 'BankTransfer',
      in_p_reference_number: r.utr || r.bank_reference || null,
      in_p_received_by: 'Auto-import',
    });

    if (rpcRes.error) {
      results.push({
        id: r.id,
        ok: false,
        err: rpcRes.error.message,
      });
      continue;
    }

    // mark imported row as posted
    const { error: updErr } = await supabase
      .from('imported_bank_rows')
      .update({
        status: 'posted',
        posted_at: new Date().toISOString(),
      })
      .eq('id', r.id);

    if (updErr) {
      results.push({ id: r.id, ok: false, err: updErr.message });
      continue;
    }

    results.push({ id: r.id, ok: true });
  }

  const postedCount = results.filter((r) => r.ok).length;
  res.status(200).json({ posted: postedCount, results });
}
