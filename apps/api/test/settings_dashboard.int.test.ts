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
async function call(as: string, method: string, path: string, body?: unknown) {
  if (as !== 'admin.a') return callAs(as, method, path, body);
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
}

const settings = { displayName: 'Aaranya Developers', legalName: 'Aaranya Developers Pvt Ltd', gstin: '27abcde1234f1z5', supportPhone: '98765 43210',
  officeStart: '09:30', officeEnd: '19:00', quietStart: '21:00', quietEnd: '09:00', languages: ['English', 'Marathi'], notifyNewLead: true, notifyVisitBooked: false, dailySummary: true };

afterAll(async () => {
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: IDS.adminA });
  for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.adminA, id: f.id });
  await admin.from('businesses').update({ name: 'Aaranya Developers', legal_name: null, gstin: '', support_phone: '', office_start: '10:00', office_end: '19:00', quiet_start: '21:00', quiet_end: '09:00', languages: ['English', 'Hindi'],
    notify_new_lead: true, notify_visit_booked: true, daily_summary: false }).eq('id', IDS.businessA);
  await admin.from('leads').delete().like('customer_name', 'Dash API%');
});

describe('business settings', () => {
  it('everyone in the business reads them', async () => {
    const r = await call('exec1.a', 'GET', '/workspace/settings');
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ officeStart: '10:00', quietStart: '21:00' });
  });

  it('only the business admin saves them, cleaned up the way the form shows them', async () => {
    expect((await call('manager.a', 'PUT', '/workspace/settings', settings)).status).toBe(403);
    const r = await call('admin.a', 'PUT', '/workspace/settings', settings);
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ gstin: '27ABCDE1234F1Z5', supportPhone: '+919876543210', officeStart: '09:30', languages: ['English', 'Marathi'] });
  });

  it('saves a new name while the GSTIN and the support number are empty', async () => {
    const r = await call('admin.a', 'PUT', '/workspace/settings', { ...settings, displayName: 'Aaranya Homes', gstin: '', supportPhone: '' });
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ displayName: 'Aaranya Homes', gstin: '', supportPhone: '' });
  });

  it('checks the quiet-hours rule on the server', async () => {
    const r = await call('admin.a', 'PUT', '/workspace/settings', { ...settings, quietStart: '22:00' });
    expect(r.status).toBe(422);
    expect(r.json.error?.field).toBe('quietStart');
  });
});

describe('Home numbers', () => {
  it('counts the whole business and lists what needs attention', async () => {
    const { data: project } = await admin.from('projects').select('id').eq('business_id', IDS.businessA).limit(1).single();
    const { data: lead } = await admin.from('leads').insert({ business_id: IDS.businessA, project_id: project!.id, customer_name: 'Dash API One', phone_e164: '+919870000201',
      source: 'Walk-in', owner_id: null, stage: 'booking', qualification: 'qualified' }).select('id').single();
    const exec = await call('exec1.a', 'GET', '/dashboard');
    expect(exec.status).toBe(200);
    expect(exec.json.data.summary).toMatchObject({ siteVisits: expect.any(Number), aiCalls: null });
    expect(exec.json.data.summary.newLeads).toBeGreaterThanOrEqual(1);
    expect(exec.json.data.summary.stageCounts.booking).toBeGreaterThanOrEqual(1);
    const mgr = await call('manager.a', 'GET', '/dashboard');
    expect(mgr.json.data.attention).toContainEqual(expect.objectContaining({ leadId: lead!.id, urgency: 'new', kind: 'lead', customerName: 'Dash API One' }));
  });
});
