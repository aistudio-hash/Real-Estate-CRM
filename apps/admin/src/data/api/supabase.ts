import { env } from '@/lib/env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;
/** Created on first use, so the demo (mock) build never needs Supabase settings. The anon key is public by design. */
export function supabase(): SupabaseClient {
  client ??= createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { storage: sessionStorage, persistSession: true }, // closing the tab signs out, as in the prototype
  });
  return client;
}

export const accessToken = async () => (await supabase().auth.getSession()).data.session?.access_token ?? null;
