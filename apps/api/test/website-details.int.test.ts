import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, env, IDS } from './support/local';
import { totp } from './support/totp';

const sb = inject('supabase');
const app = createApp();
let adminToken = '', project = '';
const asAdmin = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

beforeAll(async () => {
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: IDS.adminA });
  for (const f of factors?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.adminA, id: f.id });
  const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
  await client.auth.signInWithPassword({ email: 'admin.a@demo.local', password: 'demo-pass-2026' });
  const { data: enrolled, error } = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `test-${Date.now()}` });
  if (error) throw error;
  const { data } = await client.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code: totp(enrolled.totp.secret) });
  adminToken = data!.access_token;
  project = (await asAdmin('POST', '/projects', { name: 'Test Website', status: 'selling', reraId: 'P51700099997', possession: 'Dec 2028', locality: 'Kharghar', city: 'Navi Mumbai', pincode: '410210',
    unitTypes: [{ configuration: '2 BHK', carpetSqft: 650, priceLakh: 85, total: 40 }] })).json.data.id;
});
afterAll(async () => { await admin.from('projects').delete().like('name', 'Test %'); });

describe('website details', () => {
  it('saves, answers a wrong field by name, and only for the admin', async () => {
    expect((await asAdmin('PUT', `/projects/${project}/website-details`, { developer: ' Aaranya ', extra: 1 })).status).toBe(200);
    expect((await call('manager.a', 'GET', `/projects/${project}/website-details`)).json.data).toMatchObject({ details: { developer: 'Aaranya' }, files: [] });
    expect((await asAdmin('PUT', `/projects/${project}/website-details`, { mapUrl: 'http://x' })).json.error).toMatchObject({ code: 'INVALID', field: 'mapUrl' });
    expect((await call('manager.a', 'PUT', `/projects/${project}/website-details`, {})).status).toBe(403);
    expect((await call('exec.b', 'GET', `/projects/${project}/website-details`)).status).toBe(404);
  });

  it('a photo goes to the storage, opens only through its link, and is gone after removing it', async () => {
    const start = await asAdmin('POST', `/projects/${project}/website-files/upload`, { kind: 'main_photo', name: 'front.png', mimeType: 'image/png', sizeBytes: PNG.length });
    const { path, url } = start.json.data;
    // Not uploaded yet.
    expect((await asAdmin('POST', `/projects/${project}/website-files`, { path, kind: 'main_photo', name: 'front.png' })).status).toBe(422);
    expect((await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: PNG })).status).toBe(200);
    expect((await asAdmin('POST', `/projects/${project}/website-files`, { path, kind: 'main_photo', name: 'front.png' })).status).toBe(201);

    const [file] = (await call('manager.a', 'GET', `/projects/${project}/website-details`)).json.data.files;
    expect(file).toMatchObject({ kind: 'main_photo', name: 'front.png', mimeType: 'image/png', sizeBytes: PNG.length, source: '' });
    expect(Buffer.from(await (await fetch(file.url)).arrayBuffer()).equals(PNG)).toBe(true);
    expect((await fetch(`${sb.url}/storage/v1/object/public/project-media/${path}`)).ok).toBe(false);

    expect((await asAdmin('PUT', `/website-files/${file.id}`, { label: '', source: 'render' })).status).toBe(200);
    expect((await call('manager.a', 'DELETE', `/website-files/${file.id}`)).status).toBe(403);
    expect((await asAdmin('DELETE', `/website-files/${file.id}`)).status).toBe(200);
    expect((await fetch(file.url)).ok).toBe(false);
    expect((await asAdmin('GET', `/projects/${project}/website-details`)).json.data.files).toEqual([]);
  });

  it('refuses other file types, on our server and in the storage', async () => {
    expect((await asAdmin('POST', `/projects/${project}/website-files/upload`, { kind: 'photo', name: 'a.svg', mimeType: 'image/svg+xml', sizeBytes: 10 })).status).toBe(422);
    const { url } = (await asAdmin('POST', `/projects/${project}/website-files/upload`, { kind: 'photo', name: 'a.png', mimeType: 'image/png', sizeBytes: 10 })).json.data;
    expect((await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'text/html' }, body: '<script>1</script>' })).ok).toBe(false);
    expect((await call('manager.a', 'POST', `/projects/${project}/website-files/upload`, { kind: 'photo', name: 'a.png', mimeType: 'image/png', sizeBytes: 10 })).status).toBe(403);
  });

  it('shows a photo that was added before files had a description, and removes it', async () => {
    const name = `${IDS.businessA}/${project}/${crypto.randomUUID()}.png`;
    expect((await admin.storage.from('project-media').upload(name, PNG, { contentType: 'image/png' })).error).toBeNull();
    const [file] = (await asAdmin('GET', `/projects/${project}/website-details`)).json.data.files;
    expect(file).toMatchObject({ kind: 'photo', name: 'Photo', source: '' });
    expect((await asAdmin('PUT', `/website-files/${file.id}`, { label: 'Outside', source: 'real' })).status).toBe(200);
    expect((await asAdmin('GET', `/projects/${project}/website-details`)).json.data.files[0]).toMatchObject({ label: 'Outside', source: 'real' });
    expect((await asAdmin('DELETE', `/website-files/${file.id}`)).status).toBe(200);
    expect((await asAdmin('GET', `/projects/${project}/website-details`)).json.data.files).toEqual([]);
  });

  it('is sent only when complete; a correction after that is saved at once and noted as a request', async () => {
    const facts = { name: 'Test Website', status: 'selling', reraId: 'P51700099997', possession: 'Dec 2028', locality: 'Kharghar', city: 'Navi Mumbai', pincode: '410210', note: '' };
    expect((await asAdmin('POST', `/projects/${project}/website-request`)).json.error).toMatchObject({ code: 'INCOMPLETE' });
    await asAdmin('PUT', `/projects/${project}/website-details`, { developer: 'A', description: 'B', address: 'C', mapUrl: 'https://maps.app.goo.gl/x1', phone: '9812345670', whatsapp: '9812345670', reraPending: true, rightsConfirmed: true });
    for (const kind of ['main_photo', 'photo', 'photo', 'photo', 'photo', 'photo']) {
      const { path, url } = (await asAdmin('POST', `/projects/${project}/website-files/upload`, { kind, name: 'a.png', mimeType: 'image/png', sizeBytes: PNG.length })).json.data;
      await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: PNG });
      await asAdmin('POST', `/projects/${project}/website-files`, { path, kind, name: 'a.png' });
    }
    for (const f of (await asAdmin('GET', `/projects/${project}/website-details`)).json.data.files) await asAdmin('PUT', `/website-files/${f.id}`, { label: '', source: 'real' });
    expect((await call('manager.a', 'POST', `/projects/${project}/website-request`)).status).toBe(403);
    expect((await asAdmin('POST', `/projects/${project}/website-request`)).status).toBe(201);

    expect((await asAdmin('PUT', `/projects/${project}/facts`, { ...facts, possession: 'soon' })).json.error).toMatchObject({ field: 'possession' });
    expect((await call('manager.a', 'PUT', `/projects/${project}/facts`, facts)).status).toBe(403);
    expect((await asAdmin('PUT', `/projects/${project}/facts`, { ...facts, possession: 'Jun 2029', note: 'Delay' })).status).toBe(200);
    expect((await asAdmin('GET', `/projects/${project}`)).json.data).toMatchObject({ possession: 'Jun 2029' });
    const { requests } = (await asAdmin('GET', `/projects/${project}/website-details`)).json.data;
    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ kind: 'change', status: 'queued', note: 'Delay', changes: [{ field: 'possession', old: 'Dec 2028', new: 'Jun 2029' }] });
  });
});
