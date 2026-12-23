import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call as callAs, env, IDS } from './support/local';
import { totp } from './support/totp';

// The business admin needs two-step verification; everyone else signs in with a password.
const sb = inject('supabase');
const app = createApp();
let adminToken = '';
beforeAll(async () => {
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: IDS.adminA });
  for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.adminA, id: f.id });
  const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: 'admin.a@demo.local', password: 'demo-pass-2026' });
  const { data: enrolled, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `test-${Date.now()}` });
  if (error) throw error;
  const { data } = await client.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) });
  adminToken = data!.access_token;
});
afterAll(async () => {
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: IDS.adminA });
  for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.adminA, id: f.id });
  await admin.from('leads').delete().like('customer_name', 'Capture %');
  await admin.from('lead_sources').delete().eq('business_id', IDS.businessA);
});
const request = async (path: string, init: { method: string; token?: string; body?: unknown }) => {
  const res = await app.request(`/api/v1${path}`, { method: init.method, headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};

describe('lead capture', () => {
  let source = { id: '', secret: '', address: '' };

  it('the business admin adds a source and sees its secret once', async () => {
    expect((await callAs('manager.a', 'POST', '/sources', { name: 'MagicBricks' })).status).toBe(403);
    const r = await request('/sources', { method: 'POST', token: adminToken, body: { name: 'MagicBricks' } });
    expect(r.status).toBe(201);
    expect(r.json.data.secret).toMatch(/^[0-9a-f]{64}$/);
    expect(r.json.data.address).toBe(`/api/v1/capture/${r.json.data.id}`);
    source = r.json.data;
  });

  it('a portal posts a lead with the secret and it arrives, without anyone signed in', async () => {
    const r = await request(`/capture/${source.id}`, { method: 'POST', token: source.secret, body: { name: 'Capture Test', phone: '98765 11111', project: 'Aaranya Residences', message: '3 BHK' } });
    expect(r.status).toBe(202);
    expect(r.json.data).toEqual({ accepted: true });
    const { count } = await admin.from('leads').select('id', { count: 'exact', head: true }).eq('customer_name', 'Capture Test');
    expect(count).toBe(1);
    // A repeat looks exactly the same from outside, so nobody can test which numbers are already customers.
    const again = await request(`/capture/${source.id}`, { method: 'POST', token: source.secret, body: { name: 'Capture Test', phone: '+919876511111' } });
    expect(again).toEqual(r);
  });

  it('accepts Google Ads lead forms in Google\'s own format, with the secret as the form\'s key', async () => {
    const google = (key: string, test = false) => request(`/capture/${source.id}`, { method: 'POST', body: { google_key: key, is_test: test, user_column_data: [
      { column_id: 'FULL_NAME', string_value: 'Capture Google' }, { column_id: 'PHONE_NUMBER', string_value: '+91 98765 44444' }] } });
    expect((await google('wrong')).status).toBe(401);
    expect((await google(source.secret, true)).status).toBe(200);
    expect((await admin.from('leads').select('id', { count: 'exact', head: true }).eq('customer_name', 'Capture Google')).count).toBe(0);
    expect((await google(source.secret)).status).toBe(200);
    expect((await admin.from('leads').select('id', { count: 'exact', head: true }).eq('customer_name', 'Capture Google')).count).toBe(1);
  });

  it('refuses a wrong secret, a missing one and a bad phone without saying which', async () => {
    expect((await request(`/capture/${source.id}`, { method: 'POST', token: 'nope', body: { name: 'Capture X', phone: '9876522222' } })).status).toBe(401);
    expect((await request(`/capture/${source.id}`, { method: 'POST', body: { name: 'Capture X', phone: '9876522222' } })).status).toBe(401);
    expect((await request('/capture/not-a-uuid', { method: 'POST', token: source.secret, body: {} })).status).toBe(401);
    const bad = await request(`/capture/${source.id}`, { method: 'POST', token: source.secret, body: { name: 'Capture Y', phone: '123' } });
    expect(bad.status).toBe(422);
  });

  it('the business admin turns a source off and its secret stops working', async () => {
    expect((await callAs('manager.a', 'DELETE', `/sources/${source.id}`)).status).toBe(403);
    expect((await request(`/sources/${source.id}`, { method: 'DELETE', token: adminToken })).status).toBe(200);
    expect((await request(`/capture/${source.id}`, { method: 'POST', token: source.secret, body: { name: 'Capture Z', phone: '9876533333' } })).status).toBe(401);
  });

  // Two leads came in through the MagicBricks address: the portal one and the Google-format one.
  it('lists every source with real numbers for people in the business', async () => {
    const r = await callAs('exec1.a', 'GET', '/sources');
    expect(r.status).toBe(200);
    expect(r.json.data).toContainEqual(expect.objectContaining({ name: 'MagicBricks', status: 'manual', channel: 'Portal', leads30d: 2 }));
  });
});

// Its own source, so the count of the MagicBricks one above stays right.
describe('an enquiry with odd fields is kept', () => {
  let source = { id: '', secret: '' };
  beforeAll(async () => { source = (await request('/sources', { method: 'POST', token: adminToken, body: { name: '99acres' } })).json.data; });
  const saved = async (name: string) => (await admin.from('leads').select('customer_name, email, requirements').eq('customer_name', name)).data;

  it('from a portal: an empty e-mail, a message over 2,000 letters and a broken character', async () => {
    const r = await request(`/capture/${source.id}`, { method: 'POST', token: source.secret, body: { name: 'Capture\u0000 Odd', phone: '98765 55555', email: null, message: 'm'.repeat(5000) } });
    expect(r.status).toBe(202);
    expect(await saved('Capture Odd')).toMatchObject([{ email: null, requirements: { notes: 'm'.repeat(1000) } }]);
  });

  it('from an imported file: only the row without a number is skipped', async () => {
    const r = await request(`/sources/${source.id}/import`, { method: 'POST', token: adminToken, body: { rows: [
      { name: 'Capture Row 1', phone: 9876555556, email: null, project: {} }, { name: 'Capture Row 2', phone: '98765 55557', message: 'm'.repeat(5000) }, { name: 'Capture Row 3', phone: null }] } });
    expect(r.json.data).toMatchObject({ created: 2, invalid: 1, invalidRows: [3] });
    expect(await saved('Capture Row 1')).toHaveLength(1);
  });
});
