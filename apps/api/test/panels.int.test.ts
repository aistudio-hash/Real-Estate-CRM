import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { describe, expect, inject, it } from 'vitest';
import { admin, call, IDS, tokenFor } from './support/local';

/** Every address of Amuwa's control panel, read from the routes, so a new one is covered the day it is added. */
const routes = [...readFileSync(new URL('../src/routes.ts', import.meta.url), 'utf8').matchAll(/app\.(get|post|put|delete|patch)\('\/api\/v1(\/(?:platform|acting)[^']*)'/g)]
  .map((m) => [m[1]!.toUpperCase(), m[2]!] as const).filter(([m, p]) => !(m === 'DELETE' && p === '/acting')); // stopping what never started is harmless
const body: Record<string, unknown> = {
  '/platform/tasks': { title: 'Nothing', details: '', businessId: null, assigneeId: null, status: 'todo', priority: 'low', due: null },
  '/platform/tasks/:id': { title: 'Nothing', details: '', businessId: null, assigneeId: null, status: 'todo', priority: 'low', due: null },
  '/platform/tasks/:id/status': { status: 'todo' },
  '/platform/tasks/:id/notes': { text: 'Nothing' },
  '/platform/project-updates': { businessId: '00000000-0000-0000-0000-0000000000a1', health: 'on_track', text: 'Nothing' },
  '/platform/requests/:id/answer': { answer: 'accept', price: null, reply: '', assigneeId: null },
  '/platform/features/:feature': { rollout: 'everyone', clientIds: [] },
  '/platform/businesses/:id/brand': { colour: null, logo: null },
  '/platform/businesses/:id/messaging/whatsapp': { token: 'tok_0123456789', apiUrl: 'https://wa.invalid/v1', phoneNumberId: '1', language: 'en' },
  '/platform/businesses/:id/messaging/email': { key: 're_0123456789', from: 'a@example.com', replyTo: '' },
  '/platform/businesses/:id/messaging/test-contacts': { numbers: [], emails: [] }, '/platform/businesses/:id/messaging/tests': { channel: 'email', to: 'a@example.com' },
  '/platform/businesses/:id/bills': { kind: 'other', amount: 1, due: '2027-01-01', credits: 0, note: 'Nothing' },
  '/platform/businesses/:id/payments': { amount: 1, on: '2026-12-01', method: 'UPI', reference: '', note: '' },
  '/platform/businesses/:id/renewals': { startsOn: '2027-01-01', endsOn: '2027-01-31', amount: 1, due: '2027-01-01' },
  '/platform/businesses/:id/package': { monthlyFee: 1, userLimit: 1, messages: 1, calls: 1, pages: 1, crocodialUsers: 1 },
  '/platform/bills/:id/due': { due: '2027-01-01' },
  '/platform/bills/:id/cancel': { reason: 'A mistake' }, '/platform/recharge-requests/:id/decline': { reason: 'not allowed' },
  '/platform/businesses': { name: 'Sneaky Co', city: 'Pune', languages: ['English'], ownerName: 'Sneaky One', ownerEmail: 's@demo.local' },
  '/platform/businesses/:id/status': { status: 'suspended', reason: 'not allowed' }, '/platform/businesses/:id/invites': { name: 'Sneaky One', email: 's@demo.local' },
  '/platform/onboarding/:id/approve': { plan: 'Standard' }, '/platform/website-requests/:id': { status: 'working' },
  '/platform/team': { name: 'Sneaky One', email: 's@demo.local', access: 'full', clientIds: [] }, '/platform/team/:id': { access: 'full', clientIds: [], active: true }, '/acting': { businessId: IDS.businessB, reason: 'not allowed' },
};

describe('Amuwa above, the clients below', () => {
  it('finds the control panel’s addresses', () => expect(routes.length).toBeGreaterThan(12));
  it.each(routes)('%s %s is refused to everyone at a client, the admin included', async (method, path) => {
    const at = path.replace(':id', IDS.businessB).replace(':feature', 'inbox').replace(':channel', 'email');
    expect((await call(null, method, at, method === 'GET' ? undefined : body[path] ?? {})).status).toBe(401);
    for (const who of ['exec1.a', 'manager.a', 'admin.a']) expect((await call(who, method, at, method === 'GET' ? undefined : body[path] ?? {})).status, who).toBe(403);
  });
  it('a client’s admin cannot raise its own limits, role or package in the database, nor read another client', async () => {
    const sb = inject('supabase');
    const db = createClient(sb.url, sb.anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${await tokenFor('admin.a')}` } } });
    for (const change of [{ user_limit: 99 }, { status: 'active' }, { plan: 'Enterprise' }, { sending_mode: 'live' }]) expect((await db.from('businesses').update(change).eq('id', IDS.businessA)).error?.code, JSON.stringify(change)).toBe('42501');
    expect((await db.from('profiles').update({ role: 'super_admin' }).eq('id', IDS.adminA)).error?.code).toBe('42501');
    expect((await db.rpc('set_sending_mode', { p_mode: 'live', p_numbers: [] })).error?.message).toMatch(/Only Amuwa/);
    for (const [table, key] of [['businesses', 'id'], ['profiles', 'business_id'], ['projects', 'business_id']] as const) {
      const { data } = await db.from(table).select(key);
      expect(new Set((data as unknown as Record<string, string>[]).map((r) => r[key])), table).toEqual(new Set([IDS.businessA]));
    }
    const { data } = await admin.from('businesses').select('status').eq('id', IDS.businessB).single();
    expect(data!.status).toBe('active');
  });
});
