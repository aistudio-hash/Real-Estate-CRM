/**
 * Where links in Supabase e-mails land: password reset, team invites (set a first password) and e-mail confirmation.
 * Supports both link styles: ?code= (opened in the same browser that asked) and ?token_hash=&type= (any device).
 */
import { NextResponse, type NextRequest } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';
import { isDemo } from '@/server/demo-api';
import { serverSupabase } from '@/server/supabase';
import { safeNext } from '@/lib/safeNext';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  // Back to the exact host the link was opened on (nextUrl may rewrite 127.0.0.1 to localhost, which loses the cookies).
  const origin = `${request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '')}://${request.headers.get('host') ?? url.host}`;
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));
  if (isDemo()) return to('/login');
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type') as EmailOtpType | null;
  const next = safeNext(url.searchParams.get('next'));

  const supabase = await serverSupabase();
  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && type ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type }) : { error: new Error('no code') };
  if (error) return to('/login?link_invalid=1');

  if (type === 'recovery' || type === 'invite' || next === '/reset-password') return to('/reset-password');
  // A confirmed address: sign in normally (two-step verification included) rather than riding the link's session.
  await supabase.auth.signOut({ scope: 'local' });
  return to('/login?confirmed=1');
}
