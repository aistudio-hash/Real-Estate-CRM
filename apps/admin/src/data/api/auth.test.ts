import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RepositoryError } from '../repositories';
import { createApiClient, setAuthFailureHandler } from './client';
import { createApiAuthRepository } from './auth';
import * as actions from '@/server/auth-actions';

vi.mock('@/server/auth-actions', () => ({
  signInAction: vi.fn(), signOutAction: vi.fn(), verifyMfaAction: vi.fn(), startEnrollmentAction: vi.fn(),
  confirmEnrollmentAction: vi.fn(), requestPasswordResetAction: vi.fn(), updatePasswordAction: vi.fn(),
}));
const a = vi.mocked(actions);
const ok = { ok: true as const, data: undefined };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const me = (over: Record<string, unknown> = {}) => json(200, { success: true, data: { userId: 'u1', businessId: 'b1', role: 'sales_executive', name: 'Arjun', email: 'arjun@demo.local', aal: 'aal1', mfaRequired: false, hasFactor: false, mfaSatisfied: true, ...over } });

const repo = createApiAuthRepository(createApiClient('/api/v1', undefined, { quietAuth: true }));
const input = { email: 'arjun@demo.local', password: 'secret-pass', remember: true };
beforeEach(() => { vi.clearAllMocks(); a.signOutAction.mockResolvedValue(ok); });
afterEach(() => vi.unstubAllGlobals());

describe('real sign-in', () => {
  it('signs in and builds the session from the server', async () => {
    a.signInAction.mockResolvedValue(ok);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(me()));
    const r = await repo.signIn(input);
    expect(r).toMatchObject({ kind: 'signed_in', session: { userId: 'u1', role: 'sales_executive', simulated: false } });
  });

  it('says plainly when the email and password don’t match', async () => {
    a.signInAction.mockResolvedValue({ ok: false, message: 'That email and password don’t match. Check both and try again.' });
    await expect(repo.signIn(input)).rejects.toThrow('That email and password don’t match');
  });

  it('says when the email is not confirmed yet', async () => {
    a.signInAction.mockResolvedValue({ ok: false, message: 'This email isn’t confirmed yet. Ask your admin to confirm it.' });
    await expect(repo.signIn(input)).rejects.toThrow('isn’t confirmed yet');
  });

  it('ends the session at once for a suspended account and says why', async () => {
    a.signInAction.mockResolvedValue(ok);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(403, { success: false, error: { code: 'ACCOUNT_SUSPENDED', message: 'This account is suspended. Ask your admin.' } })));
    await expect(repo.signIn(input)).rejects.toThrow('This account is suspended');
    expect(a.signOutAction).toHaveBeenCalledOnce();
  });

  it('asks an admin without an authenticator to set one up', async () => {
    a.signInAction.mockResolvedValue(ok);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(me({ role: 'business_admin', mfaRequired: true, mfaSatisfied: false })));
    expect(await repo.signIn(input)).toMatchObject({ kind: 'enroll_mfa', maskedEmail: 'a•••@demo.local' });
  });

  it('asks anyone with an authenticator for its code', async () => {
    a.signInAction.mockResolvedValue(ok);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(me({ hasFactor: true, mfaSatisfied: false })));
    expect(await repo.signIn(input)).toMatchObject({ kind: 'mfa_required' });
  });

  it('shows a wrong authenticator code next to the code field', async () => {
    a.verifyMfaAction.mockResolvedValue({ ok: false, message: 'That code isn’t right. Codes change every 30 seconds.', field: 'code' });
    const err = await repo.verifyMfa('totp', '000000').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RepositoryError);
    expect(err).toMatchObject({ field: 'code' });
  });

  it('a recovery code leads to setting up a new authenticator, never straight in', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json(200, { success: true, data: { ok: true } })).mockResolvedValueOnce(me({ hasFactor: false, mfaSatisfied: false, role: 'business_admin' })));
    expect(await repo.useRecoveryCode('totp', 'aaaaa-bbbbb-ccccc-ddddd')).toMatchObject({ kind: 'enroll_mfa' });
  });
});

describe('session restore and expiry', () => {
  it('restores the person after a reload from the server session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(me()));
    expect(await repo.restore()).toMatchObject({ userId: 'u1' });
  });

  it('finds no session when the server says the session ended', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'Please sign in again' } })));
    expect(await repo.restore()).toBeNull();
  });

  it('does not restore a session that still owes the authenticator step', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(me({ mfaSatisfied: false })));
    expect(await repo.restore()).toBeNull();
  });

  it('reports an ended session from any data call, so the screens can sign the person out', async () => {
    const seen: string[] = [];
    setAuthFailureHandler((c) => seen.push(c));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(401, { success: false, error: { code: 'UNAUTHENTICATED', message: 'Please sign in again' } })));
    await createApiClient('/api/v1')('/leads').catch(() => {});
    expect(seen).toEqual(['UNAUTHENTICATED']);
  });

  it('signs out on the server, not just on the screen', async () => {
    await repo.signOut();
    expect(a.signOutAction).toHaveBeenCalledOnce();
  });
});

describe('password reset', () => {
  it('passes a refused new password back next to its field', async () => {
    a.updatePasswordAction.mockResolvedValue({ ok: false, message: 'Choose a stronger password.', field: 'password' });
    await expect(repo.resetPassword('session', 'weak')).rejects.toMatchObject({ field: 'password' });
  });

  it('asks for a reset link without revealing whether the address exists', async () => {
    a.requestPasswordResetAction.mockResolvedValue(ok);
    await expect(repo.requestPasswordReset('nobody@demo.local')).resolves.toBeUndefined();
  });
});
