'use server';
/**
 * Every sign-in step runs on the server, so the session only ever lives in httpOnly cookies (see server/supabase.ts).
 * Each action answers in plain words; it never reveals whether an email address has an account.
 */
import { cookies, headers } from 'next/headers';
import { serverSupabase } from './supabase';

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; message: string; field?: string };

const done = <T>(data: T): ActionResult<T> => ({ ok: true, data });
const failed = (message: string, field?: string): ActionResult<never> => ({ ok: false, message, field });

const WRONG_CODE = 'That code isn’t right. Codes change every 30 seconds.';

export async function signInAction(email: string, password: string): Promise<ActionResult> {
  const supabase = await serverSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return done(undefined);
  if (error.code === 'email_not_confirmed') return failed('This email isn’t confirmed yet. Ask your admin to confirm it.');
  if (error.code === 'user_banned') return failed('This account is suspended. Ask your admin.');
  if (error.status === 429 || error.code?.startsWith('over_')) return failed('Too many tries. Wait a minute and try again.');
  return failed('That email and password don’t match. Check both and try again.');
}

/** Ends this session on Supabase's side too (its refresh token stops working), then clears the cookies. */
export async function signOutAction(): Promise<ActionResult> {
  const supabase = await serverSupabase();
  await supabase.rpc('stop_acting'); // a Super Admin's acting on behalf ends with the session (no-op for everyone else)
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (!error) return done(undefined);
  // The server didn't confirm (e.g. it couldn't be reached): forget the session on this device anyway, and say so.
  const jar = await cookies();
  for (const c of jar.getAll()) if (c.name.startsWith('sb-')) jar.delete(c.name);
  return failed('You’re signed out on this device, but the server didn’t confirm it. On a shared computer, change your password to be safe.');
}

/** The second step with an authenticator app: raises this session to aal2. */
export async function verifyMfaAction(code: string): Promise<ActionResult> {
  const supabase = await serverSupabase();
  const { data } = await supabase.auth.mfa.listFactors();
  const factor = data?.totp.find((f) => f.status === 'verified');
  if (!factor) return failed('Set up your authenticator app first.');
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
  if (error) return error.status === 429 ? failed('Too many tries. Wait a minute and try again.') : failed(WRONG_CODE, 'code');
  return done(undefined);
}

/** Starts setting up an authenticator: a QR code and the same secret as text. Leftover unfinished set-ups are removed first. */
export async function startEnrollmentAction(): Promise<ActionResult<{ factorId: string; qr: string; secret: string }>> {
  const supabase = await serverSupabase();
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Authenticator ${new Date().toISOString().slice(0, 16)}` });
  if (error || !data) return failed('Couldn’t start setting up the authenticator. Please try again.');
  return done({ factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
}

/** Confirms the new authenticator with its first code; the session is then at aal2. */
export async function confirmEnrollmentAction(factorId: string, code: string): Promise<ActionResult> {
  const supabase = await serverSupabase();
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
  if (error) return failed(WRONG_CODE, 'code');
  return done(undefined);
}

/** Sends a reset link if the address has an account; the answer is the same either way. */
export async function requestPasswordResetAction(email: string): Promise<ActionResult> {
  const supabase = await serverSupabase();
  const h = await headers();
  const origin = `${h.get('x-forwarded-proto') ?? 'http'}://${h.get('host')}`;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${origin}/auth/callback?next=/reset-password` });
  if (error?.status === 429) return failed('Too many requests. Wait a minute and try again.');
  return done(undefined);
}

/** Saves a new password for the person who opened a reset link, then ends every session so they sign in afresh. */
export async function updatePasswordAction(password: string, mfaCode?: string): Promise<ActionResult> {
  const supabase = await serverSupabase();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return failed('This reset link is invalid or has expired. Request a new one.');
  // Someone with an authenticator confirms with it too, so a stolen inbox alone can't take over the account.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp.find((f) => f.status === 'verified');
  const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (factor && level?.currentLevel !== 'aal2') {
    if (!mfaCode) return failed('Enter the 6-digit code from your authenticator app to confirm it’s you.', 'mfaCode');
    const { error: codeError } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: mfaCode.trim() });
    if (codeError) return failed(WRONG_CODE, 'mfaCode');
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === 'same_password') return failed('Choose a password you haven’t used here before.', 'password');
    if (error.code === 'weak_password') return failed('Choose a stronger password.', 'password');
    if (error.code === 'insufficient_aal') return failed('Enter your authenticator code first, then set the new password.');
    return failed('Couldn’t save the new password. Request a new link and try again.');
  }
  await supabase.auth.signOut({ scope: 'global' });
  return done(undefined);
}
