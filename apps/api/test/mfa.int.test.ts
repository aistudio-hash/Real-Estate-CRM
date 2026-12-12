import { createClient } from '@supabase/supabase-js';
import { inject, describe, expect, it, beforeAll } from 'vitest';
import { createApp } from '../src/app';
import { admin, env, IDS } from './support/local';
import { totp } from './support/totp';

const sb = inject('supabase');
const app = createApp();
const callWith = async (token: string, method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { success: boolean; data?: any; error?: { code: string; message: string } } };
};

/** Signs admin.a in with a password, removes any old authenticator, sets up a fresh one, and returns both tokens. */
async function adminSessions() {
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: IDS.adminA });
  for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.adminA, id: f.id });
  const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
  const { data } = await client.auth.signInWithPassword({ email: 'admin.a@demo.local', password: 'demo-pass-2026' });
  const aal1 = data.session!.access_token;
  const { data: enrolled, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `test-${Date.now()}` });
  if (error) throw error;
  const { data: verified, error: vErr } = await client.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) });
  if (vErr) throw vErr;
  return { aal1, aal2: verified.access_token, client };
}

describe('two-step verification on the API', () => {
  let s: Awaited<ReturnType<typeof adminSessions>>;
  beforeAll(async () => { s = await adminSessions(); });

  it('refuses business data to an admin who has only given a password', async () => {
    const r = await callWith(s.aal1, 'GET', '/leads');
    expect(r.status).toBe(403);
    expect(r.json.error?.code).toBe('MFA_REQUIRED');
  });

  it('still tells that admin who they are and what is missing', async () => {
    const r = await callWith(s.aal1, 'GET', '/me');
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ role: 'business_admin', aal: 'aal1', mfaRequired: true, mfaSatisfied: false, email: 'admin.a@demo.local' });
  });

  it('lets the admin in after the authenticator code', async () => {
    const r = await callWith(s.aal2, 'GET', '/leads');
    expect(r.status).toBe(200);
  });

  it('creates ten recovery codes only after the authenticator code', async () => {
    expect((await callWith(s.aal1, 'POST', '/auth/recovery-codes')).status).toBe(403);
    const r = await callWith(s.aal2, 'POST', '/auth/recovery-codes');
    expect(r.status).toBe(200);
    expect(r.json.data.codes).toHaveLength(10);
  });

  it('a recovery code removes the authenticator but never opens data by itself', async () => {
    const codes: string[] = (await callWith(s.aal2, 'POST', '/auth/recovery-codes')).json.data.codes;
    const bad = await callWith(s.aal1, 'POST', '/auth/recovery-codes/redeem', { code: 'aaaaa-bbbbb-ccccc-ddddd' });
    expect(bad.status).toBe(400);
    expect(bad.json.error?.code).toBe('INVALID_CODE');
    const good = await callWith(s.aal1, 'POST', '/auth/recovery-codes/redeem', { code: codes[0] });
    expect(good.status).toBe(200);
    const me = await callWith(s.aal1, 'GET', '/me');
    expect(me.json.data).toMatchObject({ hasFactor: false, mfaSatisfied: false });
    expect((await callWith(s.aal1, 'GET', '/leads')).status).toBe(403);
  });
});

describe('lookups for the lead form', () => {
  it('lists only the caller\'s own business projects and team', async () => {
    const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
    const { data } = await client.auth.signInWithPassword({ email: 'exec.b@demo.local', password: 'demo-pass-2026' });
    const token = data.session!.access_token;
    const projects = await callWith(token, 'GET', '/projects');
    expect(projects.status).toBe(200);
    expect(projects.json.data.map((p: { id: string }) => p.id)).toContain(IDS.projectB);
    expect(projects.json.data.map((p: { id: string }) => p.id)).not.toContain(IDS.projectA);
    const team = await callWith(token, 'GET', '/team');
    expect(team.json.data.map((p: { id: string }) => p.id)).toContain(IDS.execB);
    expect(team.json.data.map((p: { id: string }) => p.id)).not.toContain(IDS.exec1A);
    expect(team.json.data[0]).toEqual(expect.objectContaining({ id: expect.any(String), name: expect.any(String), role: expect.any(String) }));
  });
});

describe('password reset request', () => {
  it('answers the same for an unknown address, so it never reveals who has an account', async () => {
    const res = await app.request('/api/v1/auth/password-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'nobody@demo.local', redirectTo: 'http://localhost:5173/auth/callback' }) }, env);
    expect(res.status).toBe(200);
  });

  it('refuses to send a link that returns to another site', async () => {
    const res = await app.request('/api/v1/auth/password-reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin.a@demo.local', redirectTo: 'https://evil.example/steal' }) }, env);
    expect(res.status).toBe(400);
  });
});
