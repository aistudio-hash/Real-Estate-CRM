import { createClient } from '@supabase/supabase-js';
import { emptyAnswers, linesOf, ONBOARDING, type OnboardingAnswers } from '@fms/shared/onboarding';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, env } from './support/local';

const sb = inject('supabase');
const app = createApp();
const NAME = 'Test Onboarding Builders';
let token = '';
const asSuper = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1/platform/onboarding${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { message: string } } };
};
const clean = async () => {
  await admin.from('businesses').delete().eq('name', NAME);
  if (token) for (const f of (await asSuper('GET', '')).json.data as { id: string; answers: OnboardingAnswers }[]) if (f.answers.v['biz.name'] === NAME) await asSuper('DELETE', `/${f.id}`);
};

beforeAll(async () => {
  const { data, error } = await createClient(sb.url, sb.anon, { auth: { persistSession: false } }).auth.signInWithPassword({ email: 'super@demo.local', password: 'demo-pass-2026' });
  if (error) throw error;
  token = data.session!.access_token;
  await clean();
});
afterAll(clean);

describe('client onboarding', () => {
  it('a client fills the form without signing in, sends it, and the Super Admin makes the business from it', async () => {
    const answers = emptyAnswers();
    Object.assign(answers.v, { 'biz.name': NAME, 'biz.city': 'Pune', 'biz.phone': '020 2555 0100', 'biz.lang': ['Marathi'], 'biz.open': '09:30', 'biz.close': '18:30', 'sell.share': 'In turns' });
    const first = await call(null, 'POST', '/onboarding/save', { answers });
    expect(first.status).toBe(200);
    const { code } = first.json.data;

    const pdf = new Uint8Array([37, 80, 68, 70]);
    const upload = await call(null, 'POST', '/onboarding/file', { code, name: 'Price sheet.PDF', size: pdf.length });
    expect(upload.status).toBe(201);
    expect((await fetch(upload.json.data.uploadUrl, { method: 'PUT', headers: { 'Content-Type': upload.json.data.type }, body: pdf })).status).toBe(200);
    answers.v['src.old'] = [{ f: upload.json.data.file, n: 'Price sheet.PDF' }];

    expect((await call(null, 'POST', '/onboarding/save', { code, answers, send: true })).status).toBe(422); // needed answers are empty
    for (const s of ONBOARDING) for (const l of linesOf(answers, s)) if (l.state === 'missing') { if (l.field.noLater) answers.v[l.key] = l.field.type === 'date' ? '2027-01-04' : 'Asha'; else answers.later[l.key] = true; }
    expect((await call(null, 'POST', '/onboarding/save', { code, answers })).status).toBe(200);
    const form = (await asSuper('GET', '')).json.data.find((f: { code: string }) => f.code === code);
    expect((await asSuper('POST', `/${form.id}/approve`, { plan: 'Growth' })).json.error!.message).toBe('The client has not sent the form yet');
    expect((await call(null, 'POST', '/onboarding/save', { code, answers, send: true })).json.data.sent).toBe(true);
    expect((await call(null, 'POST', '/onboarding/open', { code })).json.data.answers.v['biz.city']).toBe('Pune');

    const links = (await asSuper('GET', `/${form.id}/files`)).json.data;
    const file = await fetch(links[upload.json.data.file]);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(pdf);
    expect(file.headers.get('content-disposition')).toContain('Price');

    const made = await asSuper('POST', `/${form.id}/approve`, { plan: 'Growth' });
    expect(made.status).toBe(201);
    const { data: b } = await admin.from('businesses').select('city, plan, languages, support_phone, office_start, assignment_rule').eq('id', made.json.data.businessId).single();
    expect(b).toEqual({ city: 'Pune', plan: 'Growth', languages: ['Marathi'], support_phone: '', office_start: '09:30', assignment_rule: 'round_robin' });
    expect((await call(null, 'POST', '/onboarding/save', { code, answers })).status).toBe(409);
    expect((await call(null, 'POST', '/onboarding/file', { code, name: 'late.pdf', size: 4 })).status).toBe(403);
  });

  it('nobody else reads the forms, and a wrong code or file gets nothing', async () => {
    expect((await call('admin.a', 'GET', '/platform/onboarding')).status).toBe(403);
    expect((await call(null, 'GET', '/platform/onboarding')).status).toBe(401);
    const code = '0'.repeat(32);
    expect((await call(null, 'POST', '/onboarding/open', { code })).json.data).toEqual({ result: 'unknown' });
    expect((await call(null, 'POST', '/onboarding/save', { code, answers: emptyAnswers() })).status).toBe(404);
    expect((await call(null, 'POST', '/onboarding/file', { code, name: 'a.pdf', size: 4 })).status).toBe(403);
    expect((await call(null, 'POST', '/onboarding/file', { code, name: 'a.exe', size: 4 })).status).toBe(422);
    expect((await call(null, 'POST', '/onboarding/save', { answers: { v: { 'biz.name': { a: 1 } }, later: {}, ids: {} } })).status).toBe(422);
  });
});
