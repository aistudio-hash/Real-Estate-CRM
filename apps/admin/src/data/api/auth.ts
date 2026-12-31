import type { AuthRepository } from '../repositories';
import { RepositoryError } from '../errors';
import type { ID, Role, Session } from '../types';
import { signInSchema } from '../schemas';
import * as actions from '@/server/auth-actions';
import type { ActionResult } from '@/server/auth-actions';
import type { ApiFetch } from './client';

type Me = { userId: ID; businessId: ID | null; role: Role; name: string; email: string; aal: 'aal1' | 'aal2'; mfaRequired: boolean; hasFactor: boolean; mfaSatisfied: boolean; realRole?: Role; actingUntil?: string | null; access?: Session['access'] | null; clientIds?: ID[] };

const unwrap = async <T>(p: Promise<ActionResult<T>>): Promise<T> => {
  const r = await p;
  if (!r.ok) throw new RepositoryError(r.message, r.field);
  return r.data;
};
// A Super Admin acting on behalf is still the Super Admin to the screens; the business they act for is the workspace.
const toSession = (me: Me): Session => ({ userId: me.userId, businessId: (me.realRole ?? me.role) === 'super_admin' ? null : me.businessId, role: me.realRole ?? me.role, name: me.name, email: me.email, issuedAt: new Date().toISOString(), simulated: false, ...(me.access && { access: me.access, clientIds: me.clientIds ?? [] }) });
const mask = (email: string) => { const [name, domain] = email.split('@'); return `${name?.[0] ?? ''}•••@${domain ?? ''}`; };

/**
 * Real sign-in: every step runs as a server action, so the session only ever lives in httpOnly cookies.
 * `api` must be quiet about auth failures (sign-in screens handle them themselves).
 */
export function createApiAuthRepository(api: ApiFetch): AuthRepository {
  const me = () => api<Me>('/me');
  // A fresh sign-in starts read-only: end any acting on behalf left over from another session (the screens start without it).
  const signedIn = async () => {
    const who = await me();
    if (who.actingUntil) await api('/acting', { method: 'DELETE' }).catch(() => {});
    return toSession(who);
  };
  return {
    signIn: async (raw) => {
      const parsed = signInSchema.safeParse(raw);
      if (!parsed.success) throw new RepositoryError(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
      await unwrap(actions.signInAction(parsed.data.email, parsed.data.password));
      let who: Me;
      try { who = await me(); } catch (e) {
        // Suspended people and businesses can still have a valid password: end that session at once.
        await actions.signOutAction();
        throw e;
      }
      if (who.mfaSatisfied) return { kind: 'signed_in', session: toSession(who) };
      if (who.hasFactor) return { kind: 'mfa_required', challengeId: 'totp', maskedEmail: mask(who.email) };
      return { kind: 'enroll_mfa', maskedEmail: mask(who.email) };
    },
    verifyMfa: async (_challengeId, code) => {
      await unwrap(actions.verifyMfaAction(code));
      return signedIn();
    },
    useRecoveryCode: async (_challengeId, code) => {
      await api('/auth/recovery-codes/redeem', { method: 'POST', body: { code } });
      // The lost authenticator is gone; the person sets up a new one before seeing any data.
      return { kind: 'enroll_mfa', maskedEmail: mask((await me()).email) };
    },
    requestPasswordReset: (email) => unwrap(actions.requestPasswordResetAction(email)),
    resetPassword: (_token, password, mfaCode) => unwrap(actions.updatePasswordAction(password, mfaCode)),
    signOut: () => unwrap(actions.signOutAction()),
    restore: async () => {
      try { const who = await me(); return who.mfaSatisfied ? toSession(who) : null; } catch { return null; }
    },
    startEnrollment: () => unwrap(actions.startEnrollmentAction()),
    confirmEnrollment: async (factorId, code) => {
      await unwrap(actions.confirmEnrollmentAction(factorId, code));
      const { codes } = await api<{ codes: string[] }>('/auth/recovery-codes', { method: 'POST' });
      return { session: toSession(await me()), recoveryCodes: codes };
    },
  };
}
