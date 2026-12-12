import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export const serverEnv = () => ({
  url: process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  anonKey: process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  allowedOrigins: (process.env.API_ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
});

/** Session cookies page scripts can never read (httpOnly), so an injected script can't steal the session. */
export const cookieOptions = (secure: boolean) => ({ httpOnly: true, secure, sameSite: 'lax' as const, path: '/' });

/** Plain http only on this machine (local development); everywhere else cookies are Secure. */
export const isLocalHttp = (host: string | null) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? '');

/** Supabase Auth acting for the person in this request, reading and refreshing their session cookies. */
export async function serverSupabase() {
  const store = await cookies();
  const { url, anonKey } = serverEnv();
  const { headers } = await import('next/headers');
  const secure = !isLocalHttp((await headers()).get('host'));
  return createServerClient(url, anonKey, {
    cookieOptions: cookieOptions(secure),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (all) => { for (const { name, value, options } of all) store.set(name, value, { ...options, ...cookieOptions(secure) }); },
    },
  });
}
