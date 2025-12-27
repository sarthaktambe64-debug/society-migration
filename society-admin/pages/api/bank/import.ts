import type { NextApiRequest, NextApiResponse } from 'next';
import Papa from 'papaparse';
import { supabase } from '../../../lib/supabaseClient';

export const config = {
  api: {
    bodyParser: false, // we read raw body ourselves
  },
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== 'POST') {
    res.status(405).end();
    return;
  }

  const societyId = req.query.societyId as string;
  const billingCycleId = (req.query.billingCycleId as string) || null;

  if (!societyId) {
    res.status(400).json({ error: 'societyId is required' });
    return;
  }

  // read whole request body (CSV file)
  const chunks: Uint8Array[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Uint8Array);
  }
  const buffer = Buffer.concat(chunks);
  const csvText = buffer.toString('utf8');

  // parse CSV with header row
  const parsed = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  if (parsed.errors.length) {
    res.status(400).json({ error: 'CSV parse error', details: parsed.errors });
    return;
  }

  const rows = parsed.data as any[];

  // preload flats and invoices for basic matching
  const { data: flats, error: flatsErr } = await supabase
    .from('flats')
    .select('id, flatnumber, societyid')
    .eq('societyid', societyId);

  if (flatsErr) {
    res.status(500).json({ error: flatsErr.message });
    return;
  }

  const { data: invoices, error: invErr } = billingCycleId
    ? await supabase
        .from('invoices')
        .select('id, flatid, billingcycleid, amountdue')
        .eq('billingcycleid', billingCycleId)
    : { data: [], error: null };

  if (invErr) {
    res.status(500).json({ error: invErr.message });
    return;
  }

  const flatByNumber = new Map<string, any>();
  (flats || []).forEach((f: any) =>
    flatByNumber.set((f.flatnumber || '').toString().trim().toUpperCase(), f)
  );

  const inserts: any[] = [];

  for (const r of rows) {
    // adjust these keys to your bank CSV format
    const narration = (r['Narration'] || r['Description'] || '').toString();
    const drCr = (r['Dr/Cr'] || r['CR/DR'] || 'CR').toString().toUpperCase();
    const amountRaw = r['Amount'] || r['Credit'] || r['Txn Amount'];
    const amount = Number(amountRaw || 0);

    if (!amount || drCr !== 'CR') continue; // only credits

    // ---- matching rules ----
    let matchedFlatId: string | null = null;
    let matchedInvoiceId: string | null = null;
    let matchConfidence: 'confident' | 'possible' | 'unmatched' = 'unmatched';
    let matchReason = '';

    // rule 1: narration contains flat number
    for (const [num, flat] of flatByNumber.entries()) {
      if (narration.toUpperCase().includes(num)) {
        matchedFlatId = flat.id;
        matchConfidence = 'possible';
        matchReason = `Flat ${num} in narration`;
        break;
      }
    }

    // rule 2: if billing cycle known, amount equals invoice amount
    if (matchedFlatId && billingCycleId && invoices && invoices.length) {
      const candidate = (invoices as any[]).find(
        (inv) =>
          inv.flatid === matchedFlatId &&
          Number(inv.amountdue || 0) === amount
      );
      if (candidate) {
        matchedInvoiceId = candidate.id;
        matchConfidence = 'confident';
        matchReason += matchReason ? '; ' : '';
        matchReason += 'amount matches current invoice';
      }
    }

    inserts.push({
      society_id: societyId,
      billingcycle_id: billingCycleId,
      txn_date: r['Txn Date'] || r['Value Date'] || new Date().toISOString(),
      value_date: r['Value Date'] || null,
      amount,
      dr_cr: drCr,
      narration,
      utr: r['UTR'] || r['Ref No'] || null,
      bank_reference: r['Cheque/Ref No'] || null,
      account_number: r['Account No'] || null,
      upi_vpa: r['UPI ID'] || null,
      raw_row: r,
      matched_flat_id: matchedFlatId,
      matched_invoice_id: matchedInvoiceId,
      match_confidence: matchConfidence,
      match_reason: matchReason || null,
      status: 'pending',
    });
  }

  if (!inserts.length) {
    res.status(200).json({ inserted: 0 });
    return;
  }

  const { error: insErr } = await supabase
    .from('imported_bank_rows')
    .insert(inserts);

  if (insErr) {
    res.status(500).json({ error: insErr.message });
    return;
  }

  res.status(200).json({ inserted: inserts.length });
}
