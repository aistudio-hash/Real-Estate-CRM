import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from './env';

/** A database client acting as the caller: every query runs under their token, so row level security applies. */
export function userDb(env: Env, token: string): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
