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
const send = (url: string, type: string, body: Uint8Array<ArrayBuffer>) => fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body });
const clean = async () => {
  const folder = `${IDS.businessA}/${IDS.projectA}`;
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
  it('an admin adds a photo and a video, the team sees them, another business does not, and the admin removes one', async () => {
    const photo = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    for (const type of ['image/jpeg', 'video/mp4']) {
      const r = await asAdmin('POST', path, { type, size: photo.length });
      expect(r.status).toBe(201);
      expect((await send(r.json.data.uploadUrl, type, photo)).status).toBe(200);
    }
    const seen = await call('exec1.a', 'GET', path);
    expect(seen.json.data.map((m: { kind: string }) => m.kind).sort()).toEqual(['photo', 'video']);
    const first = seen.json.data.find((m: { kind: string }) => m.kind === 'photo');
    expect(new Uint8Array(await (await fetch(first.url)).arrayBuffer())).toEqual(photo);
    expect((await fetch(first.url.replace(/\?.*/, ''))).ok).toBe(false); // no link, no file

    expect((await call('exec.b', 'GET', path)).status).toBe(404);
    expect((await call('manager.a', 'DELETE', `${path}/${first.id}`)).status).toBe(403);
    expect((await asAdmin('DELETE', `${path}/${first.id}`)).status).toBe(200);
    expect((await asAdmin('GET', path)).json.data.map((m: { kind: string }) => m.kind)).toEqual(['video']);
  });

  it('only the admin gets an address to upload to, for allowed files only', async () => {
    expect((await call('manager.a', 'POST', path, { type: 'image/png', size: 10 })).status).toBe(403);
    expect((await asAdmin('POST', path, { type: 'image/svg+xml', size: 10 })).status).toBe(422);
    expect((await asAdmin('POST', path, { type: 'video/mp4', size: 51 * 1024 * 1024 })).status).toBe(422);
    const r = await asAdmin('POST', path, { type: 'image/png', size: 10 });
    expect((await send(r.json.data.uploadUrl, 'text/html', new Uint8Array([60]))).ok).toBe(false); // the bucket checks the real type
  });
});

describe('the Google Drive folder', () => {
  const to = `/projects/${IDS.projectA}/photos-folder`;
  const url = 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMn?usp=sharing';
  it('the admin sets it, the team reads it, nobody else', async () => {
    expect((await asAdmin('PUT', to, { url: 'https://example.com/photos' })).status).toBe(422);
    expect((await asAdmin('PUT', to, { url })).status).toBe(200);
    expect((await call('exec1.a', 'GET', to)).json.data).toEqual({ url });
    expect((await call('manager.a', 'PUT', to, { url: '' })).status).toBe(403);
    expect((await call('exec.b', 'GET', to)).status).toBe(404);
    expect((await asAdmin('PUT', to, { url: '' })).json.data).toEqual({ url: null });
  });
});
