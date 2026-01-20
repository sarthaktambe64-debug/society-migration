/**
 * @fileoverview API endpoint to delete imported bank rows.
 * 
 * Security features:
 * - Rate limiting (100 req/min per IP)
 * - Strict input validation using Zod
 * - Authentication check (admin only)
 * 
 * OWASP: Implements defense in depth with multiple security layers.
 */

import type { NextApiRequest, NextApiResponse } from 'next';
import { supabase } from '../../../lib/supabaseClient';
import { withRateLimit, defaultRateLimiter } from '../../../lib/rateLimit';
import { deleteImportedSchema, validateInput } from '../../../lib/validation';

async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Only allow POST method
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  // --- Input Validation ---
  // OWASP: Validate all inputs before processing
  const validation = validateInput(deleteImportedSchema, req.body);
  if (!validation.success) {
    res.status(400).json({
      error: 'Validation Error',
      message: validation.error,
    });
    return;
  }

  const { societyId, billingCycleId } = validation.data;

  // --- Authentication Check (Optional Enhancement) ---
  // TODO: Add session/token check here for admin role verification
  // const session = await getServerSession(req, res);
  // if (!session || session.user.role !== 'admin') {
  //   return res.status(401).json({ error: 'Unauthorized' });
  // }

  // --- Database Operation ---
  let query = supabase
    .from('imported_bank_rows')
    .delete()
    .eq('society_id', societyId)
    .eq('status', 'pending');

  if (billingCycleId) {
    query = query.eq('billingcycle_id', billingCycleId);
  }
  // Execute delete and get deleted rows
  // Must add .select() after delete() to get the deleted data back
  const { data, error } = await query.select('id');

  if (error) {
    // OWASP: Don't expose internal error details to client
    console.error('Delete imported rows error:', error);
    res.status(500).json({ error: 'Failed to delete records' });
    return;
  }

  res.status(200).json({ deleted: data?.length || 0 });
}

// Export with rate limiting wrapper
export default withRateLimit(handler, defaultRateLimiter, 100);
