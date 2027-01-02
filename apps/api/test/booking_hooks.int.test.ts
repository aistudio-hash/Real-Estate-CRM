import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, amuwaTokens, call, cleanLeads, env, freshMobile, IDS } from './support/local';

// The panel chatbot's calls answer flat JSON (not the usual envelope), so they are posted directly.
let hook = '';
const chat = async (path: string, body: unknown, address = hook) => {
  const res = await createApp().request(`${address}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as Record<string, any> };
};
let sourceId = '';
const account = { token: 'tok_0123456789', apiUrl: 'https://wa.invalid/v1', phoneNumberId: '123456', language: 'en' };
let amuwa: (method: string, path: string, body?: unknown) => Promise<{ status: number; json: { data?: any; error?: { field?: string; message: string } } }>;

beforeAll(async () => {
  const { token } = await amuwaTokens();
  amuwa = async (method, path, body) => {
    const res = await createApp().request(`/api/v1/platform/businesses/${IDS.businessA}/messaging${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
    return { status: res.status, json: (await res.json()) as { data?: any; error?: { field?: string; message: string } } };
  };
  await amuwa('DELETE', '/whatsapp');
  hook = (await amuwa('PUT', '/whatsapp', account)).json.data.replyPath;
  sourceId = (await call('admin.a', 'POST', '/sources', { name: '3D website', projectId: IDS.projectA })).json.data.id;
});
afterAll(async () => {
  await admin.from('site_visits').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await cleanLeads();
  await admin.from('lead_sources').delete().in('name', ['WhatsApp', '3D website']).eq('business_id', IDS.businessA);
  for (const channel of ['whatsapp', 'email']) await amuwa('DELETE', `/${channel}`);
  await amuwa('PUT', '/test-contacts', { numbers: [], emails: [] });
  const { data } = await admin.auth.admin.mfa.listFactors({ userId: IDS.super });
  for (const f of data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.super, id: f.id });
});

describe('a client’s accounts, connected by Amuwa', () => {
  it('a changed key keeps the address for replies, and no key comes back', async () => {
    expect(hook).toMatch(/^\/api\/v1\/hooks\/whatsapp\/[0-9a-f-]{36}\/[0-9a-f]{64}$/);
    expect((await amuwa('PUT', '/whatsapp', { ...account, token: 'tok_second_9876' })).json.data).toEqual({ replyPath: null });
    expect((await amuwa('PUT', '/whatsapp', { ...account, token: '' })).json.error).toMatchObject({ field: 'token' });
    expect((await amuwa('PUT', '/email', { key: 're_0123456789', from: 'Homes <hello@example.com>', replyTo: '' })).status).toBe(200);
    const all = (await amuwa('GET', '')).json.data;
    expect(all).toMatchObject({ whatsapp: { via: 'panel', phoneNumberId: '123456', keyEnd: '9876' }, email: { from: 'Homes <hello@example.com>', keyEnd: '6789' }, tests: { whatsapp: null } });
    expect(JSON.stringify(all)).not.toMatch(/tok_|re_0/);
  });
  it('a test goes to our own contacts only, and says in plain words what went wrong', async () => {
    expect((await amuwa('PUT', '/test-contacts', { numbers: ['12345'], emails: [] })).json.error).toMatchObject({ field: 'numbers' });
    expect((await amuwa('PUT', '/test-contacts', { numbers: ['+919830000001'], emails: [] })).status).toBe(200);
    expect((await amuwa('POST', '/tests', { channel: 'whatsapp', to: '+919830000002' })).json.error).toMatchObject({ field: 'to' });
    expect((await amuwa('POST', '/tests', { channel: 'whatsapp', to: '+919830000001' })).status).toBe(201);
    let t = (await amuwa('GET', '')).json.data.tests.whatsapp;
    for (let i = 0; i < 20 && t.status === 'sending'; i++) { await new Promise((r) => setTimeout(r, 500)); t = (await amuwa('GET', '')).json.data.tests.whatsapp; }
    expect(t).toMatchObject({ to: '+919830000001', status: 'failed', error: 'No answer from this address. Check the panel address' });
  });
  it('the client sees that it is connected, and has no way to change it', async () => {
    expect((await call('admin.a', 'GET', '/workspace/messaging')).json.data).toMatchObject({ whatsapp: { phoneNumberId: '123456' } });
    for (const [method, path] of [['PUT', 'whatsapp'], ['PUT', 'email'], ['DELETE', 'whatsapp']]) expect((await call('admin.a', method!, `/workspace/messaging/${path}`, method === 'PUT' ? account : undefined)).status).toBe(404);
  });
});

describe('WhatsApp chatbot booking (nothing is sent: Simulated mode)', () => {
  it('refuses a wrong secret and a body that is not JSON', async () => {
    expect((await chat('slots', {}, hook.replace(/[0-9a-f]{64}$/, '0'.repeat(64)))).status).toBe(401);
    const bad = await createApp().request(`${hook}/book`, { method: 'POST', body: 'not json' }, env);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ result: 'invalid', text: expect.any(String) });
  });

  it('lists free times, books one, records a chat result, and lets only one of two buyers take the last place', async () => {
    const slots = await chat('slots', { project: 'Aaranya Residences' });
    expect(slots.status).toBe(200);
    expect(slots.json).toMatchObject({ result: 'slots', project: 'Aaranya Residences', text: expect.stringContaining('1. ') });
    const slot = slots.json.slots[3].id as string;

    const phone = freshMobile();
    const booked = await chat('book', { phone, name: 'Test Chat Buyer', project: 'Aaranya Residences', slot });
    expect(booked.json).toMatchObject({ result: 'booked', text: expect.stringContaining('is booked for') });
    const result = await chat('result', { phone, result: 'call_back' });
    expect(result.json).toMatchObject({ result: 'applied' });

    // One place left in that hour: two buyers at the same moment, exactly one gets it.
    const both = await Promise.all([freshMobile(), freshMobile()].map((p, i) =>
      chat('book', { phone: p, name: `Test Chat Rush ${i}`, project: 'Aaranya Residences', slot })));
    expect(both.map((b) => b.json.result).sort()).toEqual(['booked', 'slot_full']);
    const { count } = await admin.from('site_visits').select('id', { count: 'exact', head: true }).eq('project_id', IDS.projectA).eq('at', slot);
    expect(count).toBe(2);
  });
});

describe('landing page booking', () => {
  it('gives free times with the project facts, then books', async () => {
    const slots = await call(null, 'GET', `/landing/${IDS.projectA}/slots`);
    expect(slots.status).toBe(200);
    expect(slots.json.data).toMatchObject({ result: 'slots', facts: { name: 'Aaranya Residences' } });
    const booked = await call(null, 'POST', `/landing/${IDS.projectA}/book`,
      { name: 'Test Landing Buyer', phone: freshMobile(), slot: slots.json.data.slots[5].id, home: '2 BHK' });
    expect(booked.status).toBe(200);
    expect(booked.json.data).toMatchObject({ result: 'booked' });
    expect((await call(null, 'POST', `/landing/${IDS.projectA}/book`, { name: 'Test Landing Buyer', phone: '123', slot: slots.json.data.slots[5].id })).status).toBe(422);
    expect((await call(null, 'GET', `/landing/${IDS.projectB}/slots`)).status).toBe(404);
    expect(sourceId).toBeTruthy();
  });
});
