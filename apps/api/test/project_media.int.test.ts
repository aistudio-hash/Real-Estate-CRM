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
const folder = `${IDS.businessA}/${IDS.projectA}`;
const clean = async () => {
  await admin.from('projects').update({ media_link: null }).eq('id', IDS.projectA);
  const { data } = await admin.storage.from('project-media').list(folder);
  if (data?.length) await admin.storage.from('project-media').remove(data.map((f) => `${folder}/${f.name}`));
};

beforeAll(async () => {
  await clean();
  const { data, error } = await createClient(sb.url, sb.anon, { auth: { persistSession: false } }).auth.signInWithPassword({ email: 'admin.a@demo.local', password: 'demo-pass-2026' });
  if (error) throw error;
  token = data.session!.access_token;
});
afterAll(clean);

describe('project photos and videos', () => {
  it('a business admin keeps a Google Drive link, the team reads it, another business does not', async () => {
    const link = 'https://drive.google.com/drive/folders/abc?usp=sharing', set = `/projects/${IDS.projectA}/media-link`;
    expect((await asAdmin('PUT', set, { url: ` ${link} ` })).status).toBe(200);
    expect((await call('exec1.a', 'GET', path)).json.data).toEqual({ link, files: [] });
    expect((await call('exec.b', 'GET', path)).status).toBe(404);
    expect((await call('manager.a', 'PUT', set, { url: '' })).status).toBe(403);
    for (const url of ['http://drive.google.com/x', 'https://drive.google.com.example.com/x', 'javascript:alert(1)', 5]) expect((await asAdmin('PUT', set, { url })).status).toBe(422);
    expect((await asAdmin('GET', path)).json.data.link).toBe(link);
    expect((await asAdmin('PUT', set, { url: '' })).status).toBe(200);
    expect((await asAdmin('GET', path)).json.data.link).toBeNull();
  });

  it('files uploaded before the link are still shown, and only the admin removes them', async () => {
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]), name = `${crypto.randomUUID()}.jpg`;
    const { error } = await admin.storage.from('project-media').upload(`${folder}/${name}`, photo, { contentType: 'image/jpeg' });
    expect(error).toBeNull();
    const [file] = (await call('exec1.a', 'GET', path)).json.data.files;
    expect(file).toMatchObject({ id: name, kind: 'photo' });
    expect(new Uint8Array(await (await fetch(file.url)).arrayBuffer())).toEqual(photo);
    expect((await call('manager.a', 'DELETE', `${path}/${name}`)).status).toBe(403);
    expect((await asAdmin('DELETE', `${path}/${name}`)).status).toBe(200);
    expect((await asAdmin('GET', path)).json.data.files).toEqual([]);
  });
});
