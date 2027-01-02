import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, env, IDS } from './support/local';

const sb = inject('supabase');
const app = createApp();
const path = `/projects/${IDS.projectA}/media`;
let token = '';
const asAdmin = async (method: string, to: string, body?: unknown) => {
  const res = await app.request(`/api/v1${to}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { message: string } } };
};
const clean = async () => {
  await admin.from('projects').update({ media_link: null }).eq('id', IDS.projectA);
};

beforeAll(async () => {
  await clean();
  const { data, error } = await createClient(sb.url, sb.anon, { auth: { persistSession: false } }).auth.signInWithPassword({ email: 'admin.a@demo.local', password: 'demo-pass-2026' });
  if (error) throw error;
  token = data.session!.access_token;
});
afterAll(clean);

describe('the Google Drive link of a project', () => {
  it('a business admin keeps a Google Drive link, the team reads it, another business does not', async () => {
    const link = 'https://drive.google.com/drive/folders/abc?usp=sharing', set = `/projects/${IDS.projectA}/media-link`;
    expect((await asAdmin('PUT', set, { url: ` ${link} ` })).status).toBe(200);
    expect((await call('exec1.a', 'GET', path)).json.data).toEqual({ link });
    expect((await call('exec.b', 'GET', path)).status).toBe(404);
    expect((await call('manager.a', 'PUT', set, { url: '' })).status).toBe(403);
    for (const url of ['http://drive.google.com/x', 'https://drive.google.com.example.com/x', 'javascript:alert(1)', 5]) expect((await asAdmin('PUT', set, { url })).status).toBe(422);
    expect((await asAdmin('GET', path)).json.data.link).toBe(link);
    expect((await asAdmin('PUT', set, { url: '' })).status).toBe(200);
    expect((await asAdmin('GET', path)).json.data.link).toBeNull();
  });
});
