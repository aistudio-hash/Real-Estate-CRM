import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { leftOf } from '@fms/shared/billing';
import { createMockRepositories, repositories } from '@/data/repositories';
import { todayIST } from '@/lib/format';
import { AmuwaTeamPage } from './AmuwaTeamPage';
import { BusinessDetailPage } from './BusinessDetailPage';

const nav = vi.hoisted(() => ({ id: 'b2' }));
vi.mock('@/lib/router', async (load) => ({
  ...(await load<object>()), useParams: () => ({ id: nav.id }), useNavigate: () => () => {}, useSearchParams: () => [new URLSearchParams('tab=billing'), () => {}],
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
afterEach(cleanup);
const show = (el: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{el}</QueryClientProvider>);
const fresh = () => createMockRepositories({ latency: 0 });
const account = async (r: ReturnType<typeof fresh>, id: string) => (await r.billing.accounts()).find((a) => a.businessId === id)!;
const today = todayIST();
const inDays = (n: number) => todayIST(new Date(Date.now() + n * 864e5));
const limits = { monthlyFee: 30_000, userLimit: 6, messages: 10_000, calls: 1_000, pages: 2, crocodialUsers: 2 };

describe('billing rules in the demo', () => {
  it('a payment clears what is late, and the same reference is refused', async () => {
    const r = fresh();
    expect((await account(r, 'b2')).balance).toMatchObject({ overdue: 15_000, daysLate: 8 });
    const pay = { amount: 15_000, on: today, method: 'UPI' as const, reference: 'UPI 5555', note: '' };
    await r.billing.addPayment('b2', pay);
    expect((await account(r, 'b2')).balance).toMatchObject({ due: 0, overdue: 0 });
    await expect(r.billing.addPayment('b4', { ...pay, reference: 'upi 5555' })).rejects.toMatchObject({ field: 'reference' });
    await expect(r.billing.addPayment('b4', { ...pay, reference: '', on: '2999-01-01' })).rejects.toMatchObject({ field: 'on' });
  });
  it('a recharge adds credit at once; cancelling it takes them back', async () => {
    const r = fresh();
    await r.billing.addCharge('b2', { kind: 'recharge', amount: 1_000, due: today, credits: 1_000, note: '' });
    expect(await account(r, 'b2')).toMatchObject({ usage: { calls: { extra: 1_000 }, messages: { extra: 0 } }, balance: { due: 16_000 } });
    await r.billing.cancel((await r.billing.entries('b2'))[0].id, 'Wrong client');
    expect(await account(r, 'b2')).toMatchObject({ usage: { calls: { extra: 0 } }, balance: { due: 15_000 } });
  });
  it('never bills the same month twice, and paying does not restore access by itself', async () => {
    const r = fresh();
    const fee = { kind: 'monthly_fee' as const, amount: 25_000, due: '2030-01-10', credits: 0, note: '' };
    await r.billing.addCharge('b3', fee);
    await expect(r.billing.addCharge('b3', { ...fee, due: '2030-01-20' })).rejects.toMatchObject({ field: 'due' });
    await r.billing.addPayment('b3', { amount: 60_500, on: today, method: 'Cash', reference: '', note: '' });
    expect((await r.businesses.get('b3'))?.status).toBe('suspended');
  });
  it('holds the user limit of the plan', async () => {
    const r = fresh();
    await r.billing.savePlan('b5', { ...limits, userLimit: 5 });
    await r.platform.addUser('b5', { name: 'Omkar Jadhav', email: 'omkar@narmada.demo', role: 'sales_executive' });
    await expect(r.platform.addUser('b5', { name: 'Riya Shah', email: 'riya@narmada.demo', role: 'sales_executive' })).rejects.toThrow(/all 5 users/);
    await expect(r.billing.savePlan('b5', { ...limits, userLimit: 4 })).rejects.toMatchObject({ field: 'userLimit' });
  });
  it('a client asks for more once, Amuwa adds it, and the request is answered', async () => {
    const r = fresh(), left = async () => leftOf((await r.clientPackage.get('b1'))!.usage.messages);
    const before = await left(), ask = { pot: 'messages' as const, quantity: 1_000, note: '' };
    await r.clientPackage.ask('b1', ask);
    await expect(r.clientPackage.ask('b1', ask)).rejects.toThrow(/already asked/);
    const [request] = (await r.clientPackage.get('b1'))!.requests;
    expect(await left()).toBe(before); // asking alone adds nothing
    const charge = { kind: 'messages' as const, amount: 500, due: today, credits: 1_000, note: '' };
    await expect(r.billing.addCharge('b2', charge, request!.id)).rejects.toThrow(/already answered/); // not for another client
    await r.billing.addCharge('b1', charge, request!.id);
    expect(await left()).toBe(before + 1_000);
    expect((await r.clientPackage.get('b1'))!.requests[0]!.status).toBe('added');
    await expect(r.billing.addCharge('b1', charge, request!.id)).rejects.toThrow(/already answered/);
    expect((await r.clientPackage.get('b2'))!.requests).toEqual([]); // and no client sees another's
  });
  it('renewing starts the counts again, keeps recharges, bills once and does not open a stopped client', async () => {
    const r = fresh();
    await expect(r.billing.renew('b1', { startsOn: today, endsOn: inDays(30), amount: 30_000, due: today })).rejects.toMatchObject({ field: 'startsOn' });
    const due = (await account(r, 'b3')).balance.due, start = { startsOn: today, endsOn: inDays(30), amount: 30_000, due: today };
    await r.billing.renew('b3', start);
    expect(await account(r, 'b3')).toMatchObject({ endsOn: inDays(30), usage: { messages: { used: 0 }, calls: { used: 0, extra: 500 }, pages: { used: 2 } }, balance: { due: due + 30_000 } });
    expect((await r.businesses.get('b3'))?.status).toBe('suspended');
    // Renewed before the end: this month's counts go on.
    const b4 = await account(r, 'b4');
    await r.billing.renew('b4', { startsOn: inDays(26), endsOn: inDays(56), amount: 30_000, due: inDays(26) });
    expect(await account(r, 'b4')).toMatchObject({ endsOn: inDays(56), nextStartsOn: inDays(26), usage: { messages: { used: b4.usage.messages.used } } });
  });
  it('a late fee moved into the next month does not swallow that month’s fee', async () => {
    const r = fresh(), feesOf = async () => (await r.billing.entries('b2')).filter((e) => e.kind === 'monthly_fee');
    const [late] = await feesOf(), before = (await account(r, 'b2')).balance.due;
    await r.billing.changeDue(late!.id, inDays(3));
    await r.billing.renew('b2', { startsOn: today, endsOn: inDays(30), amount: 30_000, due: inDays(3) });
    expect((await feesOf()).length).toBe(2);
    expect((await account(r, 'b2')).balance.due).toBe(before + 30_000);
  });
  it('a fee added by hand is used by the renewal of that month, once', async () => {
    const r = fresh(), feesOf = async () => (await r.billing.entries('b4')).filter((e) => e.kind === 'monthly_fee').length;
    await r.billing.addCharge('b4', { kind: 'monthly_fee', amount: 30_000, due: '2098-03-01', credits: 0, note: '' });
    await r.billing.renew('b4', { startsOn: '2098-03-05', endsOn: '2098-03-30', amount: 30_000, due: '2098-03-05' });
    expect(await feesOf()).toBe(2);
    await r.billing.renew('b4', { startsOn: '2098-03-31', endsOn: '2098-04-30', amount: 30_000, due: '2098-03-31' });
    expect(await feesOf()).toBe(3);
  });
  it('a stopped client cannot sign in; its new leads wait and are there after access is restored', async () => {
    const r = fresh();
    await expect(r.auth.signIn({ email: 'hetal@sabarmati.demo', password: 'demo1234' })).rejects.toThrow(/New enquiries are still being saved/);
    expect((await r.businesses.get('b3'))).toMatchObject({ leadsWaiting: 12, leadsThisMonth: 0 });
    await r.businesses.setStatus('b3', 'active');
    expect((await r.businesses.get('b3'))).toMatchObject({ leadsWaiting: 0, leadsThisMonth: 12 });
  });
  it('always keeps one active person with full access', async () => {
    const r = fresh();
    await expect(r.amuwaTeam.update('tm1', { status: 'disabled' })).rejects.toThrow(/full access/);
    await expect(r.amuwaTeam.update('tm1', { access: 'billing' })).rejects.toThrow(/full access/);
  });
});

describe('screens', () => {
  it('a renewal gives the client a week to pay', async () => {
    show(<BusinessDetailPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Renew' }));
    expect((await screen.findByLabelText('Pay by') as HTMLInputElement).value).toBe(inDays(7));
  });
  it('records a payment from the client page', async () => {
    show(<BusinessDetailPage />);
    expect(await screen.findByText(/15,000 is 8 days late/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    const box = within(await screen.findByRole('dialog'));
    expect(box.getByLabelText('Amount received (₹)')).toHaveProperty('value', '15000');
    await userEvent.click(box.getByRole('button', { name: 'Record payment' }));
    await waitFor(() => expect(screen.queryByText(/days late/)).toBeNull());
  });
  it('adds a team member with their clients', async () => {
    show(<AmuwaTeamPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Add team member' }));
    const box = within(await screen.findByRole('dialog'));
    await userEvent.type(box.getByLabelText('Name'), 'Tara Menon');
    await userEvent.type(box.getByLabelText('Work email'), 'tara@fms.demo');
    await userEvent.click(await box.findByRole('checkbox', { name: 'Narmada Estates' }));
    await userEvent.click(box.getByRole('button', { name: 'Add team member' }));
    const row = (await screen.findByText('Tara Menon')).closest('li')!;
    expect(within(row).getByText('Narmada Estates')).toBeTruthy();
  });
});

describe('declining a recharge', () => {
  it('needs a reason, which the client gets', async () => {
    nav.id = 'b4'; show(<BusinessDetailPage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Decline' }));
    const box = within(await screen.findByRole('dialog')), press = box.getByRole('button', { name: 'Decline recharge' });
    await userEvent.type(box.getByLabelText('Why not'), ' no ');
    expect(press.hasAttribute('disabled')).toBe(true);
    await userEvent.type(box.getByLabelText('Why not'), 'credit this month');
    await userEvent.click(press);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull());
    expect((await repositories.clientPackage.get('b4'))!.requests[0]).toMatchObject({ status: 'declined', reply: 'no credit this month' });
    await expect(fresh().billing.decline('req1', 'no')).rejects.toMatchObject({ field: 'reason' });
  });
});
