import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { admin, call, env, IDS } from './support/local';

afterEach(async () => {
  await admin.from('profiles').update({ status: 'active' }).eq('id', IDS.exec1A);
  await admin.from('businesses').update({ status: 'active' }).eq('id', IDS.businessA);
});

describe('signing each request in', () => {
  it('refuses a request without a token', async () => {
    const r = await call(null, 'GET', '/me');
    expect(r.status).toBe(401);
    expect(r.json.error?.code).toBe('UNAUTHENTICATED');
  });

  it('refuses a garbage token', async () => {
    const res = await createApp().request('/api/v1/me', { headers: { Authorization: 'Bearer not-a-token' } }, env);
    expect(res.status).toBe(401);
  });

  it('returns who is calling', async () => {
    const r = await call('exec1.a', 'GET', '/me');
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ userId: IDS.exec1A, businessId: IDS.businessA, role: 'sales_executive', name: 'Arjun Mehta' });
    expect(r.json.data.token).toBeUndefined();
  });

  it('refuses a suspended user whose token is still valid', async () => {
    await call('exec1.a', 'GET', '/me'); // token issued while active
    await admin.from('profiles').update({ status: 'suspended' }).eq('id', IDS.exec1A);
    const r = await call('exec1.a', 'GET', '/me');
    expect(r.status).toBe(403);
    expect(r.json.error?.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('refuses users of a suspended business', async () => {
    await call('manager.a', 'GET', '/me');
    await admin.from('businesses').update({ status: 'suspended' }).eq('id', IDS.businessA);
    const r = await call('manager.a', 'GET', '/me');
    expect(r.status).toBe(403);
    expect(r.json.error?.code).toBe('BUSINESS_SUSPENDED');
  });
});
