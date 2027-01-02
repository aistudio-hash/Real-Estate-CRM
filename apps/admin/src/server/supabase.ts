import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies, headers } from 'next/headers';
import { cookieOptions, isLocalHttp } from './cookies';
import { isDemo } from './demo-api';

/** The demo gets no database address, even when its host has one set by mistake. */
export const serverEnv = () => isDemo() ? { url: '', anonKey: '', allowedOrigins: [] } : ({
  url: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  anonKey: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  allowedOrigins: (process.env.API_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
});


/** Supabase Auth acting for the person in this request, reading and refreshing their session cookies. */
export async function serverSupabase() {
  const store = await cookies();
  const { url, anonKey } = serverEnv();
  const secure = !isLocalHttp((await headers()).get('host'));
  return createServerClient(url, anonKey, {
    cookieOptions: cookieOptions(secure),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (all) => { for (const { name, value, options } of all) store.set(name, value, { ...options, ...cookieOptions(secure) }); },
    },
  });
}
