import type { AuthRepository } from '../repositories';
import { RepositoryError } from '../repositories';
import type { ID, Role, Session } from '../types';
import { signInSchema } from '../schemas';
import type { ApiFetch } from './client';
import { supabase } from './supabase';

const later = () => Promise.reject(new RepositoryError('Not available yet'));

/** Real sign-in with Supabase Auth. Two-step codes, recovery codes and password reset arrive in the next plan. */
export function createApiAuthRepository(api: ApiFetch): AuthRepository {
  return {
    signIn: async (raw) => {
      const parsed = signInSchema.safeParse(raw);
      if (!parsed.success) throw new RepositoryError(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
      const { error } = await supabase().auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
      if (error?.code === 'email_not_confirmed') throw new RepositoryError('This email isn’t confirmed yet. Ask your admin to confirm it.');
      if (error) throw new RepositoryError('That email and password don’t match. Check both and try again.');
      const me = await api<{ userId: ID; businessId: ID | null; role: Role; name: string }>('/me');
      const session: Session = { ...me, email: parsed.data.email, issuedAt: new Date().toISOString(), simulated: false };
      return { kind: 'signed_in', session };
    },
    verifyMfa: later,
    useRecoveryCode: later,
    requestPasswordReset: later,
    resetPassword: later,
  };
}
