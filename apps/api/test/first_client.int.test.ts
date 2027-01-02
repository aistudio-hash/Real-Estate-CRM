import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, env, IDS } from './support/local';
import { totp } from './support/totp';

const sb = inject('supabase'), app = createApp(), mark = Date.now();
let token = '';
const asSuper = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};
const dropFactors = async () => {
  const { data } = await admin.auth.admin.mfa.listFactors({ userId: IDS.super });
  for (const f of data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.super, id: f.id });
};
const act = (reason: string) => asSuper('POST', '/acting', { businessId: IDS.businessA, reason });

beforeAll(async () => {
  await dropFactors();
  const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: 'super@demo.local', password: 'demo-pass-2026' });
  const { data: enrolled, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `first-${mark}` });
  if (error) throw error;
  token = (await client.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) })).data!.access_token;
});
afterAll(async () => {
  await asSuper('DELETE', '/acting');
  await admin.from('team_invites').delete().like('email', `%${mark}@example.com`);
  await admin.from('businesses').delete().eq('name', `First Client ${mark}`);
  await admin.from('website_requests').delete().eq('project_id', IDS.projectA);
  await admin.from('projects').update({ website_url: null }).eq('id', IDS.projectA);
  await dropFactors();
});

describe('a new client', () => {
  it('invites the owner with the new business, and again when needed', async () => {
    const body = { name: `First Client ${mark}`, city: 'Pune', plan: 'Growth', languages: ['English'], ownerName: 'Owner One' };
    const taken = await asSuper('POST', '/platform/businesses', { ...body, ownerEmail: 'admin.a@demo.local' });
    expect(taken.json.error).toMatchObject({ code: 'INVALID', field: 'ownerEmail' });
    const made = await asSuper('POST', '/platform/businesses', { ...body, ownerEmail: `owner-${mark}@example.com` });
    expect(made.status).toBe(201);
    const path = `/platform/businesses/${made.json.data.id}/invites`;
    expect((await asSuper('GET', path)).json.data).toEqual([expect.objectContaining({ email: `owner-${mark}@example.com`, status: 'waiting' })]);
    expect((await asSuper('POST', path, { name: 'Second Admin', email: `second-${mark}@example.com` })).status).toBe(201);
    expect((await call('manager.a', 'GET', path)).status).toBe(403);
    expect((await call('manager.a', 'POST', path, { name: 'Spy', email: `spy-${mark}@example.com` })).status).toBe(403);
  });

  it('turns a person off and on, and passes their leads on', async () => {
    const path = `/workspace/team/${IDS.exec2A}/active`;
    expect((await call('manager.a', 'PUT', path, { active: false })).status).toBe(403);
    await act('Testing someone leaving');
    const { count } = await admin.from('leads').select('*', { count: 'exact', head: true }).eq('owner_id', IDS.exec2A);
    expect((await asSuper('PUT', path, { active: false, leadsTo: IDS.exec1A })).json.data).toEqual({ moved: count });
    expect((await call('exec2.a', 'GET', '/leads')).status).toBe(403);
    const team = await asSuper('GET', '/workspace/team');
    expect(team.json.data).toMatchObject({ places: 6 });
    expect(team.json.data.members).toContainEqual(expect.objectContaining({ id: IDS.exec2A, status: 'disabled' }));
    expect((await asSuper('PUT', path, { active: true })).status).toBe(200);
    expect((await call('exec2.a', 'GET', '/leads')).status).toBe(200);
  });

  it('turns on real messages only when something is connected', async () => {
    const r = await asSuper('PUT', '/workspace/sending', { mode: 'live', testNumbers: [] });
    expect(r.json.error?.message).toMatch(/Connect WhatsApp or e-mail/);
    expect((await asSuper('GET', '/workspace/sending')).json.data.mode).not.toBe('live');
    await asSuper('DELETE', '/acting');
  });

  it('takes a website request from New to Live', async () => {
    await admin.from('website_requests').insert({ project_id: IDS.projectA, kind: 'new' });
    expect((await call('manager.a', 'GET', '/platform/website-requests')).status).toBe(403);
    const mine = async () => (await asSuper('GET', '/platform/website-requests')).json.data.find((x: { projectId: string }) => x.projectId === IDS.projectA);
    const r = await mine();
    expect(r).toMatchObject({ kind: 'new', status: 'queued', business: 'Aaranya Developers', project: 'Aaranya Residences' });
    // What the page is built from: the project's facts and files, readable without acting for the business.
    expect((await asSuper('GET', `/projects/${IDS.projectA}/website-details`)).status).toBe(200);
    expect((await asSuper('GET', `/projects/${IDS.projectA}`)).status).toBe(200);
    const path = `/platform/website-requests/${r.id}`;
    expect((await asSuper('PUT', path, { status: 'working' })).status).toBe(200);
    expect((await asSuper('PUT', path, { status: 'done' })).json.error).toMatchObject({ field: 'url' });
    expect((await asSuper('PUT', path, { status: 'done', url: 'https://homes.example.com/aaranya' })).status).toBe(200);
    expect(await mine()).toMatchObject({ status: 'done', websiteUrl: 'https://homes.example.com/aaranya' });
  });
});
