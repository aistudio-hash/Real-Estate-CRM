import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PACKAGE } from '@fms/shared/billing';
import { createApp } from '../src/app';
import { admin, amuwaTokens, call, env, IDS } from './support/local';

const app = createApp();
let token = '';
const amuwa = async (method: string, path: string, body?: unknown) => {
  const res = await app.request(`/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: { code: string; message: string; field?: string } } };
};
const day = (n: number) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const client = `/platform/businesses/${IDS.businessA}`;
const clean = async () => { for (const t of ['bill_entries', 'recharge_requests', 'package_periods', 'packages']) await admin.from(t).delete().eq('business_id', IDS.businessA); };

beforeAll(async () => { await clean(); token = (await amuwaTokens()).token; });
afterAll(async () => {
  await clean();
  await admin.from('businesses').update({ user_limit: 6 }).eq('id', IDS.businessA);
  const { data } = await admin.auth.admin.mfa.listFactors({ userId: IDS.super });
  for (const f of data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId: IDS.super, id: f.id });
});

describe('bills and packages', () => {
  it('a client without a package has none, and nothing is asked of it', async () => {
    expect((await call('admin.a', 'GET', '/workspace/package')).json).toMatchObject({ success: true, data: null });
    expect((await amuwa('GET', '/platform/billing')).json.data).toEqual([]);
    expect((await amuwa('POST', `${client}/payments`, { amount: 5, on: day(0), method: 'UPI', reference: '', note: '' })).json.error?.message).toMatch(/Start the package/);
  });
  it('starts with the package agreed with the owner, and its first bill', async () => {
    expect((await amuwa('POST', `${client}/renewals`, { startsOn: day(0), endsOn: day(30), amount: PACKAGE.monthlyFee, due: day(-3) })).status).toBe(201);
    const [a] = (await amuwa('GET', '/platform/billing')).json.data;
    expect(a).toMatchObject({ businessId: IDS.businessA, monthlyFee: PACKAGE.monthlyFee, userLimit: PACKAGE.userLimit, crocodialUsers: { included: PACKAGE.crocodialUsers }, balance: { due: 30_000, overdue: 30_000, daysLate: 3 }, receivedThisMonth: 0,
      usage: { messages: { included: PACKAGE.messages }, calls: { included: PACKAGE.calls }, pages: { included: PACKAGE.pages } } });
    expect(a.entries).toBeUndefined();
  });
  it('a payment settles it; wrong input is said on its field', async () => {
    const pay = { amount: 30_000, on: day(0), method: 'UPI', reference: 'INT-1', note: '' };
    expect((await amuwa('POST', `${client}/payments`, { ...pay, amount: 0 })).json.error).toMatchObject({ code: 'INVALID', field: 'amount' });
    expect((await amuwa('POST', `${client}/payments`, pay)).status).toBe(201);
    expect((await amuwa('POST', `${client}/payments`, { ...pay, amount: 9 })).json.error).toMatchObject({ field: 'reference' });
    expect((await amuwa('GET', '/platform/billing')).json.data[0]).toMatchObject({ balance: { due: 0, overdue: 0 }, receivedThisMonth: 30_000 });
    expect((await amuwa('GET', `${client}/bills`)).json.data.map((e: { kind: string }) => e.kind)).toEqual(['payment', 'monthly_fee']);
  });
  it('the client asks, Amuwa adds it, and the client sees it without any bill', async () => {
    expect((await call('admin.a', 'POST', '/workspace/recharge-requests', { pot: 'messages', quantity: 500, note: '' })).status).toBe(201);
    const [r] = (await amuwa('GET', '/platform/recharge-requests')).json.data;
    expect(r).toMatchObject({ businessId: IDS.businessA, pot: 'messages', quantity: 500, on: day(0), status: 'waiting' });
    expect((await amuwa('POST', `${client}/bills`, { kind: 'messages', amount: 400, due: day(7), credits: 500, note: '', requestId: r.id })).status).toBe(201);
    await call('admin.a', 'POST', '/workspace/recharge-requests', { pot: 'pages', quantity: 1, note: '' });
    const page = (await amuwa('GET', '/platform/recharge-requests')).json.data.find((x: { pot: string }) => x.pot === 'pages');
    expect((await amuwa('POST', `/platform/recharge-requests/${page.id}/decline`, { reason: 'no' })).json.error).toMatchObject({ code: 'INVALID', field: 'reason' });
    expect((await amuwa('POST', `/platform/recharge-requests/${page.id}/decline`, { reason: 'Not this month' })).status).toBe(200);
    const mine = (await call('admin.a', 'GET', `/workspace/package?businessId=${IDS.businessB}`)).json.data;
    expect(mine).toMatchObject({ businessId: IDS.businessA, usage: { messages: { extra: 500 } }, requests: [{ status: 'declined', reply: 'Not this month' }, { status: 'added', reply: '' }] });
    expect(JSON.stringify(mine)).not.toMatch(/monthlyFee|balance|amount/);
  });
  it('dates move, mistakes are taken back, the package changes', async () => {
    const bill = (await amuwa('GET', `${client}/bills`)).json.data.find((e: { kind: string }) => e.kind === 'messages');
    expect((await amuwa('PUT', `/platform/bills/${bill.id}/due`, { due: day(20) })).status).toBe(200);
    expect((await amuwa('POST', `/platform/bills/${bill.id}/cancel`, { reason: 'no' })).json.error).toMatchObject({ field: 'reason' });
    expect((await amuwa('POST', `/platform/bills/${bill.id}/cancel`, { reason: 'Typed twice' })).status).toBe(200);
    expect((await amuwa('PUT', `${client}/package`, { ...PACKAGE, userLimit: 1 })).json.error).toMatchObject({ field: 'userLimit' });
    expect((await amuwa('PUT', `${client}/package`, { ...PACKAGE, monthlyFee: 25_000, messages: 20_000 })).status).toBe(200);
    expect((await amuwa('GET', '/platform/billing')).json.data[0]).toMatchObject({ monthlyFee: 25_000, usage: { messages: { included: 20_000, extra: 0 } } });
  });
  it('nobody at a client reaches the bills', async () => {
    for (const who of ['admin.a', 'manager.a', 'exec1.a', 'exec.b']) for (const path of ['/platform/billing', '/platform/recharge-requests', `${client}/bills`])
      expect([who, path, (await call(who, 'GET', path)).status]).toEqual([who, path, 403]);
    expect((await call('admin.a', 'POST', `${client}/payments`, { amount: 5, on: day(0), method: 'UPI', reference: '', note: '' })).status).toBe(403);
    expect((await call('exec1.a', 'GET', '/workspace/package')).status).toBe(403);
    expect((await call(null, 'GET', '/platform/billing')).status).toBe(401);
  });
});
