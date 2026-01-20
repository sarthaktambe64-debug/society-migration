/**
 * @fileoverview Supabase client configuration.
 * 
 * SECURITY NOTES (OWASP):
 * - NEXT_PUBLIC_SUPABASE_URL: Safe to expose - it's a public endpoint.
 * - NEXT_PUBLIC_SUPABASE_ANON_KEY: Safe to expose - it's the "anon" key with
 *   limited permissions defined by Row Level Security (RLS) policies.
 * 
 * IMPORTANT: The Service Role key (SUPABASE_SERVICE_ROLE_KEY) must NEVER be
 * exposed to the client. It should only be used in server-side code (API routes,
 * server components) and stored in non-NEXT_PUBLIC_ environment variables.
 * 
 * For admin operations requiring elevated privileges, create separate API routes
 * that run on the server and use the service role key there.
 */
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/**
 * Supabase client for client-side usage.
 * Uses the anon key - all operations are subject to RLS policies.
 */
export const supabase = createClient(supabaseUrl, supabaseAnonKey);
