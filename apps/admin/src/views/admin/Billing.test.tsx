import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockRepositories } from '@/data/repositories';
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

describe('billing rules in the demo', () => {
  it('a payment clears what is late, and the same reference is refused', async () => {
    const r = fresh();
    expect((await account(r, 'b2')).balance).toMatchObject({ overdue: 13_750, daysLate: 8 });
    const pay = { amount: 13_750, on: today, method: 'UPI' as const, reference: 'UPI 5555', note: '' };
    await r.billing.addPayment('b2', pay);
    expect((await account(r, 'b2')).balance).toMatchObject({ due: 0, overdue: 0 });
    await expect(r.billing.addPayment('b4', { ...pay, reference: 'upi 5555' })).rejects.toMatchObject({ field: 'reference' });
    await expect(r.billing.addPayment('b4', { ...pay, reference: '', on: '2999-01-01' })).rejects.toMatchObject({ field: 'on' });
  });
  it('a recharge adds credits at once; cancelling it takes them back', async () => {
    const r = fresh();
    await r.billing.addCharge('b2', { kind: 'recharge', amount: 8_000, due: today, credits: 1_000, note: '' });
    expect(await account(r, 'b2')).toMatchObject({ creditsLeft: 1_000, balance: { due: 21_750 } });
    await r.billing.cancel((await r.billing.entries('b2'))[0].id, 'Wrong client');
    expect(await account(r, 'b2')).toMatchObject({ creditsLeft: 0, balance: { due: 13_750 } });
  });
  it('never bills the same month twice, and paying does not restore access by itself', async () => {
    const r = fresh();
    const fee = { kind: 'monthly_fee' as const, amount: 25_000, due: '2030-01-10', credits: 0, note: '' };
    await r.billing.addCharge('b3', fee);
    await expect(r.billing.addCharge('b3', { ...fee, due: '2030-01-20' })).rejects.toMatchObject({ field: 'due' });
    await r.billing.addPayment('b3', { amount: 54_000, on: today, method: 'Cash', reference: '', note: '' });
    expect((await r.businesses.get('b3'))?.status).toBe('suspended');
  });
  it('holds the user limit of the plan', async () => {
    const r = fresh();
    await r.billing.savePlan('b5', { plan: 'Standard', monthlyFee: 25_000, userLimit: 5, monthlyCredits: 1_000 });
    await r.platform.addUser('b5', { name: 'Omkar Jadhav', email: 'omkar@narmada.demo', role: 'sales_executive' });
    await expect(r.platform.addUser('b5', { name: 'Riya Shah', email: 'riya@narmada.demo', role: 'sales_executive' })).rejects.toThrow(/all 5 users/);
    await expect(r.billing.savePlan('b5', { plan: 'Standard', monthlyFee: 25_000, userLimit: 4, monthlyCredits: 0 })).rejects.toMatchObject({ field: 'userLimit' });
  });
  it('always keeps one active person with full access', async () => {
    const r = fresh();
    await expect(r.amuwaTeam.update('tm1', { status: 'disabled' })).rejects.toThrow(/full access/);
    await expect(r.amuwaTeam.update('tm1', { access: 'billing' })).rejects.toThrow(/full access/);
  });
});

describe('screens', () => {
  it('records a payment from the client page', async () => {
    show(<BusinessDetailPage />);
    expect(await screen.findByText(/13,750 is 8 days late/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    const box = within(await screen.findByRole('dialog'));
    expect(box.getByLabelText('Amount received (₹)')).toHaveProperty('value', '13750');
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
