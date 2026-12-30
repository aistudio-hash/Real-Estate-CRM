import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { sendQueuedInvites } from '../src/jobs/invites';
import { admin, call, env, IDS } from './support/local';
import { totp } from './support/totp';

const sb = inject('supabase');
const app = createApp();
let adminToken = '';
const email = `invite-${Date.now()}@example.com`;
const asAdmin = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};
const dropFactors = async () => {
  const { data } = await admin.auth.admin.mfa.listFactors({ userId: IDS.adminA });
  for (const f of data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.adminA, id: f.id });
};

beforeAll(async () => {
  await dropFactors();
  const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: 'admin.a@demo.local', password: 'demo-pass-2026' });
  const { data: enrolled, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `test-${Date.now()}` });
  if (error) throw error;
  adminToken = (await client.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) })).data!.access_token;
});
afterAll(async () => {
  const { data } = await admin.from('team_invites').select('user_id').eq('email', email);
  for (const r of data ?? []) if (r.user_id) await admin.auth.admin.deleteUser(r.user_id);
  await admin.from('team_invites').delete().eq('email', email);
  await dropFactors();
});

describe('team invites (queued; sent by the background job)', () => {
  it('queues an invite from the business admin and shows it on the team as invited', async () => {
    expect((await call('manager.a', 'POST', '/workspace/invites', { name: 'Neha Joshi', email, role: 'sales_executive' })).status).toBe(403);
    const r = await asAdmin('POST', '/workspace/invites', { name: 'Neha Joshi', email, role: 'sales_executive' });
    expect(r.status).toBe(201);
    expect(r.json.data).toMatchObject({ name: 'Neha Joshi', email, role: 'sales_executive', status: 'invited' });
    const again = await asAdmin('POST', '/workspace/invites', { name: 'Neha Joshi', email, role: 'sales_executive' });
    expect(again.json.error).toMatchObject({ field: 'email' });
    const taken = await asAdmin('POST', '/workspace/invites', { name: 'Arjun', email: 'exec1.a@demo.local', role: 'sales_executive' });
    expect(taken.json.error?.message).toMatch(/can’t be invited|can't be invited/);
    const team = await asAdmin('GET', '/workspace/team');
    expect(team.json.data.members).toContainEqual(expect.objectContaining({ email, status: 'invite_waiting' }));
  });

  it('the job sends it through Supabase (local mail catcher only) and adds the person to the team', async () => {
    const result = await sendQueuedInvites(admin, 'http://localhost:4173');
    expect(result.sent).toBeGreaterThanOrEqual(1);
    const { data } = await admin.from('team_invites').select('status, user_id').eq('email', email).single();
    expect(data).toMatchObject({ status: 'sent' });
    const { data: profile } = await admin.from('profiles').select('business_id, role, full_name').eq('id', data!.user_id).single();
    expect(profile).toEqual({ business_id: IDS.businessA, role: 'sales_executive', full_name: 'Neha Joshi' });
    const team = await asAdmin('GET', '/workspace/team');
    expect(team.json.data.members.filter((m: { email: string }) => m.email === email)).toEqual([expect.objectContaining({ status: 'invited' })]); // until first sign-in
    expect((await sendQueuedInvites(admin, 'http://localhost:4173')).sent).toBe(0);
  });
});
