import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, cleanLeads, env, freshMobile, IDS } from './support/local';

// The panel chatbot's calls answer flat JSON (not the usual envelope), so they are posted directly.
let hook = '';
const chat = async (path: string, body: unknown, address = hook) => {
  const res = await createApp().request(`${address}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as Record<string, any> };
};
let sourceId = '';

beforeAll(async () => {
  const wa = await call('admin.a', 'PUT', '/workspace/messaging/whatsapp', { token: 'tok_0123456789', apiUrl: 'https://wa.invalid/v1', phoneNumberId: '123456' });
  hook = `/api/v1${wa.json.data.address.replace('/api/v1', '')}`;
  sourceId = (await call('admin.a', 'POST', '/sources', { name: '3D website', projectId: IDS.projectA })).json.data.id;
});
afterAll(async () => {
  await admin.from('site_visits').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await cleanLeads();
  await admin.from('lead_sources').delete().in('name', ['WhatsApp', '3D website']).eq('business_id', IDS.businessA);
  await call('admin.a', 'DELETE', '/workspace/messaging/whatsapp');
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
