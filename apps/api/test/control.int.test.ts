import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, amuwaTokens, call, env, IDS, leadInput } from './support/local';

const app = createApp(), mark = Date.now().toString(36);
const as = (token: string) => async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};
const day = (n: number) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
let full: ReturnType<typeof as>, isha: ReturnType<typeof as>, ishaId = '';
const clean = async () => {
  for (const t of ['bill_entries', 'package_periods', 'packages', 'client_requests', 'project_updates']) await admin.from(t).delete().eq('business_id', IDS.businessA);
  await admin.from('work_tasks').delete().not('id', 'is', null);
  await admin.from('feature_rules').delete().not('feature', 'is', null);
  await admin.from('client_brands').update({ colour: null, logo: null }).eq('business_id', IDS.businessA);
};
beforeAll(async () => {
  await clean();
  full = as((await amuwaTokens()).token);
  const { data, error } = await admin.auth.admin.createUser({ email: `isha.${mark}@example.com`, password: 'demo-pass-2026', email_confirm: true });
  if (error) throw error;
  ishaId = data.user.id;
  await admin.from('profiles').insert({ id: ishaId, full_name: 'Isha', role: 'super_admin', amuwa_access: 'projects' });
  await admin.from('amuwa_clients').insert({ user_id: ishaId, business_id: IDS.businessA });
  isha = as((await amuwaTokens(`isha.${mark}@example.com`)).token);
});
afterAll(async () => {
  await clean();
  await admin.auth.admin.deleteUser(ishaId);
  const { data } = await admin.auth.admin.mfa.listFactors({ userId: IDS.super });
  for (const f of data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.super, id: f.id });
});
const task = { title: 'Connect WhatsApp', details: '', businessId: IDS.businessA as string | null, assigneeId: null as string | null, status: 'todo', priority: 'high', due: day(2) };

describe('Amuwa’s control over the shared app', () => {
  it('the bell carries a request to Amuwa and the answer back, also on a busy day of leads', async () => {
    const bell = async (who: (m: string, p: string) => Promise<{ json: { data?: any } }>) => (await who('GET', '/notifications')).json.data as { title: string; customerName: string; link?: string; leadId: string | null }[];
    const clientAdmin = (m: string, p: string) => call('admin.a', m, p);
    await call('admin.a', 'POST', '/workspace/requests', { kind: 'change', title: 'Bell request', details: '' });
    const asked = await bell(full);
    expect(asked[0]).toMatchObject({ title: 'New request: Bell request', link: '/admin/requests', leadId: null });
    expect(asked.every((n) => n.link)).toBe(true); // no client's leads
    const r = (await full('GET', '/platform/requests')).json.data.find((x: { title: string }) => x.title === 'Bell request');
    await full('POST', `/platform/requests/${r.id}/answer`, { answer: 'decline', price: null, reply: 'Not possible now', assigneeId: null });
    const lead = (await call('admin.a', 'POST', '/leads', leadInput({ customerName: 'Busy Day', phone: '9820011881' }))).json.data;
    const later = Array.from({ length: 25 }, (_, i) => ({ business_id: IDS.businessA, lead_id: lead.id, kind: 'created', actor_name: 'Website', title: `Busy day ${mark}`, at: new Date(Date.now() + i * 1000).toISOString() }));
    expect((await admin.from('timeline_events').insert(later)).error).toBeNull();
    const heard = await bell(clientAdmin);
    expect(heard).toHaveLength(21);
    expect(heard.find((n) => n.link)).toMatchObject({ customerName: 'Amuwa', title: 'Declined your request: Bell request', link: '/requests' });
    await admin.from('leads').delete().eq('id', lead.id);
    await admin.from('client_requests').delete().eq('id', r.id);
  });
  it('a projects person works on the tasks of their client', async () => {
    const people = (await isha('GET', '/platform/work/people')).json.data;
    expect(people.find((p: { id: string }) => p.id === ishaId)).toEqual({ id: ishaId, name: 'Isha', email: '', access: 'projects', status: 'active', clientIds: [IDS.businessA] });
    expect((await isha('POST', '/platform/tasks', { ...task, assigneeId: ishaId })).status).toBe(201);
    expect((await isha('POST', '/platform/tasks', { ...task, businessId: IDS.businessB })).status).toBe(403);
    expect((await isha('POST', '/platform/tasks', { ...task, title: 'x' })).json.error).toMatchObject({ code: 'INVALID', field: 'title' });
    expect((await full('POST', '/platform/tasks', { ...task, businessId: IDS.businessB, assigneeId: ishaId })).json.error).toMatchObject({ field: 'assigneeId' });
    const [t] = (await isha('GET', '/platform/tasks')).json.data;
    expect(t).toMatchObject({ ...task, assigneeId: ishaId, notes: [] });
    expect((await isha('PUT', `/platform/tasks/${t.id}/status`, { status: 'doing' })).status).toBe(200);
    expect((await isha('POST', `/platform/tasks/${t.id}/notes`, { text: 'Waiting for the code' })).status).toBe(201);
    expect((await isha('PUT', `/platform/tasks/${t.id}`, { ...task, assigneeId: ishaId, status: 'review', due: null })).status).toBe(200);
    expect((await full('GET', '/platform/tasks')).json.data[0]).toMatchObject({ status: 'review', due: null, notes: [{ by: 'Isha', text: 'Waiting for the code' }] });
    expect((await isha('POST', '/platform/project-updates', { businessId: IDS.businessA, health: 'at_risk', text: 'Waiting for the client' })).status).toBe(201);
    expect((await full('GET', '/platform/project-updates')).json.data[0]).toMatchObject({ health: 'at_risk', by: 'Isha', businessId: IDS.businessA });
  });
  it('a request gets a price, the client says yes, and there is one task and one bill', async () => {
    expect((await call('admin.a', 'POST', '/workspace/requests', { kind: 'addon', title: 'A website in Marathi', details: '' })).status).toBe(201);
    const [r] = (await full('GET', '/platform/requests')).json.data, price = { answer: 'price', price: 12_000, reply: 'In a week', assigneeId: ishaId };
    expect(r).toMatchObject({ stage: 'new', taskId: null });
    expect((await full('POST', `/platform/requests/${r.id}/answer`, price)).json.error).toMatchObject({ field: 'price', message: expect.stringMatching(/Start the package/) });
    await full('POST', `/platform/businesses/${IDS.businessA}/renewals`, { startsOn: day(0), endsOn: day(30), amount: 30_000, due: day(7) });
    expect((await full('POST', `/platform/requests/${r.id}/answer`, price)).status).toBe(200);
    expect((await isha('POST', `/workspace/requests/${r.id}/decision`, { yes: true })).status).toBe(403);
    expect((await call('manager.a', 'POST', `/workspace/requests/${r.id}/decision`, { yes: true })).status).toBe(403);
    const both = await Promise.all([1, 2].map(() => call('admin.a', 'POST', `/workspace/requests/${r.id}/decision`, { yes: true })));
    expect(both.map((x) => x.status).sort()).toEqual([200, 422]);
    expect((await call('admin.a', 'GET', '/workspace/requests')).json.data).toEqual([{ id: r.id, businessId: IDS.businessA, kind: 'addon', title: 'A website in Marathi', details: '', on: day(0), stage: 'working', price: 12_000, reply: 'In a week' }]);
    expect((await full('GET', '/platform/tasks')).json.data.filter((t: { requestId: string | null }) => t.requestId === r.id)).toHaveLength(1);
    expect((await full('GET', `/platform/businesses/${IDS.businessA}/bills`)).json.data.filter((e: { kind: string }) => e.kind === 'other')).toMatchObject([{ amount: 12_000, due: day(7), note: 'A website in Marathi' }]);
  });
  it('a switched-off feature: the client is told about itself only', async () => {
    expect((await call('exec1.a', 'GET', '/features')).json.data).toHaveLength(5);
    expect((await full('PUT', '/platform/features/inbox', { rollout: 'chosen', clientIds: [IDS.businessB] })).status).toBe(200);
    expect((await full('PUT', '/platform/features/leads', { rollout: 'amuwa', clientIds: [] })).status).toBe(404);
    const mine = (await call('exec1.a', 'GET', '/features')).json.data;
    expect(mine.find((f: { feature: string }) => f.feature === 'inbox')).toEqual({ feature: 'inbox', rollout: 'chosen', clientIds: [] });
    expect(JSON.stringify(mine)).not.toContain(IDS.businessB);
    expect((await call('exec.b', 'GET', '/features')).json.data.find((f: { feature: string }) => f.feature === 'inbox').rollout).toBe('everyone');
  });
  it('a client’s look is on its sign-in page, for whoever has the link', async () => {
    const logo = `data:image/png;base64,${'A'.repeat(400_000)}`; // the biggest a page lets through
    expect((await full('PUT', `/platform/businesses/${IDS.businessA}/brand`, { colour: '#8a3b12', logo })).status).toBe(200);
    const mine = (await call('exec1.a', 'GET', `/brand?businessId=${IDS.businessB}`)).json.data;
    expect(mine).toMatchObject({ name: 'Aaranya Developers', colour: '#8a3b12', link: expect.stringMatching(/^aaranya-developers-[0-9a-f]{8}$/) });
    const open = (await call(null, 'GET', `/brand/${mine.link}`)).json;
    expect(Object.keys(open.data).sort()).toEqual(['colour', 'link', 'logo', 'name']);
    expect((await call(null, 'GET', '/brand/aaranya-developers')).json).toMatchObject({ success: true, data: null });
    expect((await call(null, 'GET', '/brand')).status).toBe(401);
    expect((await call('admin.a', 'PUT', `/platform/businesses/${IDS.businessA}/brand`, { colour: null, logo: null })).status).toBe(403);
  });
});
