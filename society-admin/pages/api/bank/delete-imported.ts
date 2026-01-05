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

  const { societyId, billingCycleId } = req.body as {
    societyId: string;
    billingCycleId?: string;
  };

  if (!societyId) {
    res.status(400).json({ error: 'societyId is required' });
    return;
  }

  let query = supabase
    .from('imported_bank_rows')
    .delete()
    .eq('society_id', societyId)
    .eq('status', 'pending');

  if (billingCycleId) {
    query = query.eq('billingcycle_id', billingCycleId);
  }

  const { error, count } = await query.select('id', { count: 'exact' });

  if (error) {
    res.status(500).json({ error: error.message });
    return;
  }

  res.status(200).json({ deleted: count || 0 });
}
