import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, cleanLeads, env, IDS, leadInput } from './support/local';
import { totp } from './support/totp';

const sb = inject('supabase');
const app = createApp();
let adminToken = '', project = '';
const asAdmin = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};
const row = (unitNo: string, over = {}) => ({ tower: 'A', unitNo, floor: 1, configuration: '2 BHK', carpetSqft: 700, price: 8_000_000, facing: 'East', ...over });
const flat = async (as: string, unitNo: string) => (await call(as, 'GET', `/projects/${project}/flats`)).json.data.find((f: any) => f.unitNo === unitNo);
const lead = async (ownerId: string) => (await call('manager.a', 'POST', '/leads', leadInput({ ownerId }))).json.data.id as string;
const order = (leadId: string, over = {}) => ({ leadId, price: 7_900_000, soldBy: IDS.exec1A, received: 500_000, ...over });

beforeAll(async () => {
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: IDS.adminA });
  for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.adminA, id: f.id });
  const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: 'admin.a@demo.local', password: 'demo-pass-2026' });
  const { data: enrolled, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `test-${Date.now()}` });
  if (error) throw error;
  const { data } = await client.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) });
  adminToken = data!.access_token;
  project = (await asAdmin('POST', '/projects', { name: 'Test Flats', status: 'selling', reraId: 'P51700099998', possession: 'Dec 2028', locality: 'Kharghar', city: 'Navi Mumbai', pincode: '410210',
    unitTypes: [{ configuration: '2 BHK', carpetSqft: 650, priceLakh: 85, total: 40 }] })).json.data.id;
});
afterAll(async () => {
  const { data } = await admin.from('flats').select('id').eq('project_id', project);
  await admin.from('flat_bookings').delete().in('flat_id', (data ?? []).map((f) => f.id));
  await admin.from('flats').delete().eq('project_id', project);
  await cleanLeads();
  await admin.from('projects').delete().like('name', 'Test %');
});

describe('flats', () => {
  it('only the admin uploads the list; the project card follows it', async () => {
    const rows = [row('101'), row('102', { sold: true }), row('103'), row('104'), row('105', { configuration: '3 BHK', carpetSqft: 1000, price: 12_000_000 })];
    expect((await call('manager.a', 'POST', `/projects/${project}/flats`, { rows })).status).toBe(403);
    expect(await asAdmin('POST', `/projects/${project}/flats`, { rows: [row('101', { price: 5 })] })).toMatchObject({ status: 422 });
    expect((await asAdmin('POST', `/projects/${project}/flats`, { rows })).json.data).toEqual({ added: 5, updated: 0 });
    expect((await asAdmin('POST', `/projects/${project}/flats`, { rows: [row('101', { price: 8_200_000 })] })).json.data).toEqual({ added: 0, updated: 1 });
    expect(await flat('exec1.a', '101')).toMatchObject({ status: 'free', price: 8_200_000, floor: 1 });
    expect(await flat('exec1.a', '102')).toMatchObject({ status: 'sold' });
    const card = (await call('exec1.a', 'GET', `/projects/${project}`)).json.data;
    expect(card.unitTypes.map((u: any) => [u.configuration, u.total, u.available]).sort()).toEqual([['2 BHK', 4, 3], ['3 BHK', 1, 1]]);
    expect((await call('exec.b', 'GET', `/projects/${project}/flats`)).status).toBe(404);
    expect((await call(null, 'GET', `/projects/${project}/flats`)).status).toBe(401);
  });

  it('two people book the same flat at the same moment: one wins', async () => {
    const [a, b] = await Promise.all([lead(IDS.exec1A), lead(IDS.exec2A)]);
    const { id } = await flat('manager.a', '101');
    const both = await Promise.all([call('exec1.a', 'POST', `/flats/${id}/booking`, order(a)), call('exec2.a', 'POST', `/flats/${id}/booking`, order(b))]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)!.json.error).toMatchObject({ code: 'FLAT_TAKEN', message: 'This flat is already sold' });
    // The other salesperson sees that it is sold, never to whom.
    const [winner, loser] = both[0]!.status === 201 ? ['exec1.a', 'exec2.a'] : ['exec2.a', 'exec1.a'];
    expect((await flat(winner!, '101')).booking).toMatchObject({ price: 7_900_000, mayEdit: true });
    expect(await flat(loser!, '101')).not.toHaveProperty('booking');
  });

  it('a hold keeps the flat for one customer, and only its holder or a manager releases it', async () => {
    const [mine, theirs] = await Promise.all([lead(IDS.exec1A), lead(IDS.exec2A)]);
    const { id } = await flat('manager.a', '103');
    expect((await call('exec1.a', 'POST', `/flats/${id}/hold`, { leadId: theirs })).status).toBe(404);
    expect((await call('exec1.a', 'POST', `/flats/${id}/hold`, { leadId: mine })).status).toBe(200);
    expect((await flat('exec2.a', '103')).hold).toMatchObject({ customerName: null, leadId: null, mayRelease: false });
    expect((await call('exec2.a', 'POST', `/flats/${id}/booking`, order(theirs))).json.error?.code).toBe('FLAT_TAKEN');
    expect((await call('exec2.a', 'DELETE', `/flats/${id}/hold`)).status).toBe(403);
    expect((await call('manager.a', 'DELETE', `/flats/${id}/hold`)).status).toBe(200);
    expect((await flat('exec1.a', '103')).status).toBe('free');
  });

  it('booking, money, papers, dates, a kept lead, and a cancelled booking', async () => {
    const customer = await lead(IDS.exec1A);
    const { id } = await flat('manager.a', '104');
    expect((await call('exec1.a', 'POST', `/flats/${id}/booking`, order(customer, { received: 2_000_000 }))).json.error?.field).toBe('received');
    expect((await call('exec1.a', 'POST', `/flats/${id}/booking`, order(customer))).status).toBe(201);
    expect((await call('exec1.a', 'GET', `/leads/${customer}`)).json.data).toMatchObject({ stage: 'booking', projectId: project });
    let b = (await flat('exec1.a', '104')).booking;
    expect(b.instalments.reduce((a: number, i: any) => a + i.amount, 0)).toBe(7_900_000);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    expect((await call('exec2.a', 'POST', `/flat-bookings/${b.id}/payments`, { amount: 1, receivedOn: today, note: '' })).status).toBe(404);
    expect((await call('exec1.a', 'POST', `/flat-bookings/${b.id}/payments`, { amount: 9_000_000, receivedOn: today, note: '' })).json.error?.field).toBe('amount');
    expect((await call('exec1.a', 'POST', `/flat-bookings/${b.id}/payments`, { amount: 290_000, receivedOn: today, note: 'cheque' })).status).toBe(201);
    expect((await call('exec1.a', 'PUT', `/flat-bookings/${b.id}/documents`, { document: 'agreement', received: true })).status).toBe(200);
    expect((await call('exec1.a', 'PUT', `/flat-instalments/${b.instalments[2].id}/due`, { dueOn: '2027-06-01', all: true })).status).toBe(403);
    expect((await call('manager.a', 'PUT', `/flat-instalments/${b.instalments[2].id}/due`, { dueOn: '2027-06-01', all: true })).status).toBe(200);
    b = (await flat('manager.a', '104')).booking;
    expect(b).toMatchObject({ documents: ['agreement'], instalments: expect.arrayContaining([expect.objectContaining({ dueOn: '2027-06-01' })]) });
    expect(b.payments.map((p: any) => p.amount)).toEqual([500_000, 290_000]);
    expect((await call('exec1.a', 'DELETE', `/flat-payments/${b.payments[1].id}`)).status).toBe(403);
    expect((await call('manager.a', 'DELETE', `/flat-payments/${b.payments[1].id}`)).status).toBe(200);
    expect((await call('manager.a', 'GET', '/reports?range=30d')).json.data.bookingValue).toBeGreaterThanOrEqual(7_900_000);

    expect(await asAdmin('DELETE', `/leads/${customer}`)).toMatchObject({ status: 409, json: { error: { code: 'HAS_BOOKING' } } });
    expect((await call('exec1.a', 'POST', `/flat-bookings/${b.id}/cancel`, { reason: 'Loan refused' })).status).toBe(403);
    expect((await call('manager.a', 'POST', `/flat-bookings/${b.id}/cancel`, { reason: 'Loan refused' })).status).toBe(200);
    expect((await flat('exec1.a', '104')).status).toBe('free');
    expect((await call('exec1.a', 'GET', `/leads/${customer}`)).json.data.stage).toBe('negotiation');
    expect(await asAdmin('DELETE', `/flats/${id}`)).toMatchObject({ status: 409 });
  });
});
