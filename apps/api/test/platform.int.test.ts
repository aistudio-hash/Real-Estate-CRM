import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, cleanLeads, env, IDS, leadInput } from './support/local';
import { totp } from './support/totp';

const sb = inject('supabase');
const app = createApp();
let superToken = '';
const asSuper = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}`, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};

/** The Super Admin, signed in with password and authenticator (a fresh one each run). */
beforeAll(async () => {
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: IDS.super });
  for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.super, id: f.id });
  const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: 'super@demo.local', password: 'demo-pass-2026' });
  const { data: enrolled, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `test-${Date.now()}` });
  if (error) throw error;
  const { data, error: vErr } = await client.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) });
  if (vErr) throw vErr;
  superToken = data.access_token;
});
afterAll(async () => {
  await asSuper('DELETE', '/acting');
  await cleanLeads();
  await admin.from('businesses').delete().like('name', 'Test %');
});

describe('Super Admin: businesses and people', () => {
  it('lists every business with its numbers', async () => {
    const r = await asSuper('GET', '/platform/businesses');
    expect(r.status).toBe(200);
    expect(r.json.data.find((b: any) => b.id === IDS.businessA)).toMatchObject({ name: 'Aaranya Developers', users: 4, projects: 1, status: 'active' });
  });

  it('adds a business, then suspends it only with a reason', async () => {
    const r = await asSuper('POST', '/platform/businesses', { name: 'Test Builders', city: 'Pune', legalName: 'Test Builders LLP', plan: 'Growth', ownerName: 'T Owner', ownerEmail: 'owner@test.local', languages: ['English', 'Marathi'] });
    expect(r.status).toBe(201);
    expect(r.json.data).toMatchObject({ name: 'Test Builders', plan: 'Growth', ownerEmail: 'owner@test.local', status: 'active' });
    const noReason = await asSuper('POST', `/platform/businesses/${r.json.data.id}/status`, { status: 'suspended' });
    expect(noReason.status).toBe(422);
    const ok = await asSuper('POST', `/platform/businesses/${r.json.data.id}/status`, { status: 'suspended', reason: 'Unpaid invoice' });
    expect(ok.json.data).toMatchObject({ status: 'suspended', healthNote: 'Unpaid invoice' });
  });

  it('lists people and the audit log', async () => {
    const people = await asSuper('GET', `/platform/users?businessId=${IDS.businessA}`);
    expect(people.json.data.map((u: any) => u.email).sort()).toEqual(['admin.a@demo.local', 'exec1.a@demo.local', 'exec2.a@demo.local', 'manager.a@demo.local']);
    const audit = await asSuper('GET', '/platform/audit');
    expect(audit.json.data.some((e: any) => e.action === 'Suspended business')).toBe(true);
  });

  it('is refused to everyone else', async () => {
    expect((await call('exec1.a', 'GET', '/platform/businesses')).status).toBe(403);
    expect((await call('manager.a', 'POST', '/acting', { businessId: IDS.businessB, reason: 'Just looking' })).status).toBe(403);
  });
});

describe('Super Admin inside a business', () => {
  it('reads one business at a time, read-only', async () => {
    const inB = (await call('exec.b', 'POST', '/leads', leadInput({ projectId: IDS.projectB, ownerId: IDS.execB }))).json.data.id;
    const inA = (await call('exec1.a', 'POST', '/leads', leadInput({ ownerId: IDS.exec1A }))).json.data.id;
    const r = await asSuper('GET', '/leads', undefined, { 'X-Business-Id': IDS.businessB });
    expect(r.status).toBe(200);
    const ids = r.json.data.map((l: any) => l.id);
    expect(ids).toContain(inB);
    expect(ids).not.toContain(inA);
    const blocked = await asSuper('POST', '/leads', leadInput({ projectId: IDS.projectB }), { 'X-Business-Id': IDS.businessB });
    expect(blocked.status).toBe(403);
    expect(blocked.json.error?.code).toBe('ACT_ON_BEHALF_REQUIRED');
  });

  it('acts on behalf with a reason, under their own name, then stops', async () => {
    expect((await asSuper('POST', '/acting', { businessId: IDS.businessA, reason: '' })).status).toBe(422);
    const start = await asSuper('POST', '/acting', { businessId: IDS.businessA, reason: 'Help set up the pipeline' });
    expect(start.status).toBe(200);
    expect((await asSuper('GET', '/me')).json.data).toMatchObject({ realRole: 'super_admin', role: 'business_admin', businessId: IDS.businessA });
    const lead = await asSuper('POST', '/leads', leadInput());
    expect(lead.status).toBe(201);
    const history = await asSuper('GET', `/leads/${lead.json.data.id}/timeline`);
    expect(history.json.data[0].actor).toBe('Platform Owner');
    const elsewhere = await asSuper('GET', '/leads', undefined, { 'X-Business-Id': IDS.businessB });
    expect(elsewhere.status).toBe(409);
    expect(elsewhere.json.error?.code).toBe('ACTING_ELSEWHERE');
    expect((await asSuper('GET', '/platform/audit')).status).toBe(409);
    await asSuper('DELETE', '/acting');
    expect((await asSuper('GET', '/me')).json.data).toMatchObject({ role: 'super_admin', businessId: null, actingUntil: null });
  });
});
