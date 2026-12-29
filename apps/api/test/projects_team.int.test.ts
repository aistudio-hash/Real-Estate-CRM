import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, cleanLeads, env, IDS, leadInput } from './support/local';
import { totp } from './support/totp';

const sb = inject('supabase');
const app = createApp();
let adminToken = '';
const asAdmin = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};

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
afterAll(async () => { await admin.from('projects').delete().like('name', 'Test %'); await admin.from('businesses').update({ assignment_rule: 'manual', max_open_leads: 50 }).eq('id', IDS.businessA); });

const project = { name: 'Test Heights', status: 'selling', reraId: 'P51700099999', possession: 'Dec 2028', locality: 'Kharghar', city: 'Navi Mumbai', pincode: '410210',
  unitTypes: [{ configuration: '2 BHK', carpetSqft: 650, priceLakh: 85, total: 40 }, { configuration: '3 BHK', carpetSqft: 980, priceLakh: 125, total: 20 }] };

describe('projects', () => {
  it('a business admin adds a project with its unit types, as the wizard sends it', async () => {
    const r = await asAdmin('POST', '/projects', project);
    expect(r.status).toBe(201);
    expect(r.json.data).toMatchObject({ name: 'Test Heights', status: 'selling', configurations: ['2 BHK', '3 BHK'], carpetSqft: [650, 980], startingPrice: 8500000, leads: 0 });
    const back = await call('exec1.a', 'GET', `/projects/${r.json.data.id}`);
    expect(back.json.data.unitTypes).toHaveLength(2);
  });

  it('counts every lead of the project, even for an executive who cannot open them all', async () => {
    const created = await asAdmin('POST', '/projects', { ...project, name: 'Test Counted' });
    const id = created.json.data.id;
    await admin.from('leads').insert([1, 2].map((n) => ({ business_id: IDS.businessA, project_id: id, customer_name: `Count ${n}`,
      phone_e164: `+9198700000${n}${n}`, source: 'Walk-in', owner_id: IDS.adminA, stage: n === 1 ? 'booking' : 'awareness' })));
    const r = await call('exec1.a', 'GET', `/projects/${id}`);
    expect(r.json.data).toMatchObject({ leads: 2, bookings: 1 });
    await admin.from('leads').delete().eq('project_id', id);
  });

  it('checks the wizard rules on the server too', async () => {
    const r = await asAdmin('POST', '/projects', { ...project, pincode: '12' });
    expect(r.status).toBe(422);
    expect(r.json.error?.field).toBe('pincode');
  });

  it('only a business admin adds projects', async () => {
    expect((await call('manager.a', 'POST', '/projects', project)).status).toBe(403);
  });

  it('lists projects with details for everyone in the business, and none of another', async () => {
    const r = await call('exec.b', 'GET', '/projects?detail=1');
    expect(r.json.data.map((p: any) => p.name)).not.toContain('Test Heights');
  });
});

describe('resale properties', () => {
  const flat = { configuration: '2 BHK', building: 'Sai Heights', name: 'Test resale flat', areaSqft: 690, floor: '7', condition: 'vacant', locality: 'Kharghar', city: 'Navi Mumbai', pincode: '410210', priceLakh: 82, ownerName: 'Test Owner', ownerPhone: '9800000101', ownerNote: 'Flat 704' };
  it('an admin adds one; a manager sees its owner, an executive does not, and no list carries it', async () => {
    const r = await asAdmin('POST', '/projects/resale', flat);
    expect(r.status).toBe(201);
    expect(r.json.data).toMatchObject({ kind: 'resale', status: 'selling', startingPrice: 8200000, pincode: '410210', resale: { building: 'Sai Heights', floor: '7', condition: 'vacant', owner: { name: 'Test Owner', note: 'Flat 704' } } });
    const path = `/projects/${r.json.data.id}`;
    expect((await call('manager.a', 'GET', path)).json.data.resale.owner.name).toBe('Test Owner');
    const seen = await call('exec1.a', 'GET', path);
    expect(seen.json.data.resale).toMatchObject({ building: 'Sai Heights' });
    expect(JSON.stringify(seen.json)).not.toMatch(/Test Owner|9800000101|Flat 704/);
    const list = await asAdmin('GET', '/projects?detail=1');
    expect(list.json.data.map((p: any) => p.id)).toContain(r.json.data.id);
    expect(JSON.stringify(list.json)).not.toMatch(/Test Owner|9800000101|Flat 704/);
    expect((await call('exec.b', 'GET', path)).status).toBe(404);
  });

  it('only an admin adds, changes or sells one, and a title is used once', async () => {
    expect((await call('manager.a', 'POST', '/projects/resale', { ...flat, name: 'Test manager flat' })).status).toBe(403);
    const { json } = await asAdmin('POST', '/projects/resale', { ...flat, name: 'Test second flat' });
    const path = `/projects/${json.data.id}/resale`;
    expect(await asAdmin('POST', '/projects/resale', { ...flat, name: 'test SECOND flat' })).toMatchObject({ json: { error: { field: 'name' } } });
    expect(await asAdmin('POST', '/projects/resale', { ...flat, name: 'Test bad flat', building: '' })).toMatchObject({ status: 422, json: { error: { field: 'building' } } });
    expect((await call('exec1.a', 'PUT', `${path}/status`, { status: 'sold_out' })).status).toBe(403);
    expect((await asAdmin('PUT', path, { ...flat, name: 'Test second flat', priceLakh: 80 })).json.data).toMatchObject({ startingPrice: 8000000 });
    expect((await asAdmin('PUT', `${path}/status`, { status: 'sold_out' })).json.data).toMatchObject({ status: 'sold_out' });
    const lead = await call('manager.a', 'POST', '/leads', leadInput());
    const visit = await call('manager.a', 'POST', '/site-visits', { leadId: lead.json.data.id, projectId: json.data.id, date: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10), time: '11:00' });
    await cleanLeads();
    expect(visit).toMatchObject({ status: 422, json: { error: { field: 'projectId' } } });
  });
});

describe('team', () => {
  it('tells each person the name of their own business', async () => {
    const r = await call('exec1.a', 'GET', '/business');
    expect(r.json.data).toMatchObject({ id: IDS.businessA, status: 'active' });
  });

  it('shows the admin their team and saves how leads are shared', async () => {
    const t = await asAdmin('GET', '/workspace/team');
    expect(t.json.data.members.map((m: any) => m.email)).toContain('exec1.a@demo.local');
    const s = await asAdmin('PUT', '/workspace/team/settings', { rule: 'round_robin', maxOpenLeads: 40 });
    expect(s.json.data).toEqual({ rule: 'round_robin', maxOpenLeads: 40 });
    expect((await asAdmin('GET', '/workspace/team')).json.data.settings).toEqual({ rule: 'round_robin', maxOpenLeads: 40 });
  });

  it('keeps executives out of team settings', async () => {
    expect((await call('exec1.a', 'GET', '/workspace/team')).status).toBe(403);
    expect((await call('exec1.a', 'PUT', '/workspace/team/settings', { rule: 'manual', maxOpenLeads: 50 })).status).toBe(403);
  });
});
