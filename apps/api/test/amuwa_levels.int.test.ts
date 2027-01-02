import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, amuwaTokens, env, IDS } from './support/local';

const app = createApp(), mark = Date.now().toString(36);
const mail = (who: string) => `${who}.${mark}@example.com`;
const as = (token: string) => async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};
const people: string[] = [];
/** What the invite job does once Supabase has made the account: the person gets the level of the invite. Then they sign in for the first time. */
async function accept(who: string) {
  const { data, error } = await admin.auth.admin.createUser({ email: mail(who), password: 'demo-pass-2026', email_confirm: true });
  if (error) throw error;
  people.push(data.user.id);
  const { data: invite } = await admin.from('team_invites').select('id').eq('email', mail(who)).single();
  const done = await admin.rpc('finish_invite', { p_invite: invite!.id, p_user: data.user.id, p_error: null });
  if (done.error) throw done.error;
  return amuwaTokens(mail(who));
}
let full: ReturnType<typeof as>, passwordOnly = '', billing: ReturnType<typeof as>, projects: ReturnType<typeof as>;

beforeAll(async () => { const t = await amuwaTokens(); full = as(t.token); passwordOnly = t.passwordOnly; });
afterAll(async () => {
  for (const id of people) await admin.auth.admin.deleteUser(id);
  await admin.from('team_invites').delete().like('email', `%${mark}@example.com`);
  const { data } = await admin.auth.admin.mfa.listFactors({ userId: IDS.super });
  for (const f of data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.super, id: f.id });
});

describe('Amuwa’s own people', () => {
  it('need the second code: a password alone gets a clear answer and no data', async () => {
    const r = await as(passwordOnly)('GET', '/platform/businesses');
    expect([r.status, r.json.error?.code]).toEqual([403, 'MFA_REQUIRED']);
    expect((await as(passwordOnly)('GET', '/me')).json.data).toMatchObject({ realRole: 'super_admin', mfaRequired: true, mfaSatisfied: false });
    expect((await full('GET', '/me')).json.data).toMatchObject({ access: 'full', mfaSatisfied: true });
  });
  it('are invited with a level, and get exactly that', async () => {
    expect((await full('POST', '/platform/team', { name: 'Leena J', email: mail('leena'), access: 'billing', clientIds: [] })).status).toBe(201);
    expect((await full('POST', '/platform/team', { name: 'Isha D', email: mail('isha'), access: 'projects', clientIds: [IDS.businessA] })).status).toBe(201);
    expect((await full('POST', '/platform/team', { name: 'Isha D', email: mail('isha'), access: 'full', clientIds: [] })).json.error).toMatchObject({ field: 'email' });
    billing = as((await accept('leena')).token); projects = as((await accept('isha')).token);
    expect((await billing('GET', '/me')).json.data).toMatchObject({ access: 'billing', clientIds: [] });
    expect((await projects('GET', '/me')).json.data).toMatchObject({ access: 'projects', clientIds: [IDS.businessA] });
    expect((await full('GET', '/platform/team')).json.data).toEqual(expect.arrayContaining([expect.objectContaining({ email: mail('leena'), access: 'billing', status: 'active' }), expect.objectContaining({ email: mail('isha'), clientIds: [IDS.businessA] })]));
  });
  it('see what their level says', async () => {
    const clients = async (who: ReturnType<typeof as>) => ((await who('GET', '/platform/businesses')).json.data as { id: string }[]).map((b) => b.id);
    expect(await clients(billing)).toEqual(expect.arrayContaining([IDS.businessA, IDS.businessB]));
    expect(await clients(projects)).toEqual([IDS.businessA]);
    for (const path of ['/projects', '/leads', '/site-visits']) expect((await billing('GET', path)).json.data ?? [], path).toEqual([]);
    expect(((await projects('GET', '/projects')).json.data as { businessId: string }[]).every((p) => p.businessId === IDS.businessA)).toBe(true);
    expect((await projects('GET', `/projects/${IDS.projectB}`)).status).toBe(404);
    expect((await projects('GET', `/platform/businesses/${IDS.businessB}`)).status).toBe(404);
  });
  it('are refused everything above their level', async () => {
    const above: [string, string, unknown?][] = [['GET', '/platform/users'], ['GET', '/platform/audit'], ['GET', '/platform/team'], ['GET', `/platform/businesses/${IDS.businessA}/invites`],
      ['POST', `/platform/businesses/${IDS.businessA}/status`, { status: 'suspended', reason: 'not allowed' }], ['POST', '/acting', { businessId: IDS.businessB, reason: 'not allowed' }],
      ['POST', '/platform/team', { name: 'Sneaky', email: mail('sneaky'), access: 'full', clientIds: [] }], ['PUT', `/platform/team/${IDS.super}`, { access: 'billing', clientIds: [], active: false }]];
    for (const [method, path, body] of above) for (const who of [billing, projects]) expect((await who(method, path, body)).status, `${method} ${path}`).toBe(403);
    expect((await billing('GET', '/platform/website-requests')).status).toBe(403);
    // The onboarding form: billing people none, projects people only that of their own clients (none here). Approving is refused by the database (control.test.sql).
    expect((await billing('GET', '/platform/onboarding')).status).toBe(403);
    expect((await projects('GET', '/platform/onboarding')).json.data).toEqual([]);
    expect((await projects('GET', '/platform/website-requests')).status).toBe(200);
  });
  it('lose access at once, and one person always keeps full access', async () => {
    const team = (await full('GET', '/platform/team')).json.data as { id: string; email: string }[], isha = team.find((m) => m.email === mail('isha'))!;
    expect((await full('PUT', `/platform/team/${isha.id}`, { access: 'projects', clientIds: [IDS.businessB], active: true })).status).toBe(200);
    expect(((await projects('GET', '/platform/businesses')).json.data as { id: string }[]).map((b) => b.id)).toEqual([IDS.businessB]);
    expect((await full('PUT', `/platform/team/${isha.id}`, { access: 'projects', clientIds: [], active: false })).status).toBe(200);
    expect((await projects('GET', '/platform/businesses')).json.error?.code).toBe('ACCOUNT_SUSPENDED');
    expect((await full('PUT', `/platform/team/${IDS.super}`, { access: 'billing', clientIds: [], active: true })).json.error?.message).toBe('At least one active person needs full access');
  });
});
