import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { env } from '@/lib/env';
import { createQueryClient } from '@/data/queries';
import { createMockRepositories, repositories } from '@/data/repositories';
import type { Lead, Role } from '@/data/types';
import { memoryRouter } from '@/test/router';
import { useSession } from '@/store/session';
import { Confirmer } from '@/components/ui/feedback';
import { Customer360Page } from './Customer360Page';

const demo = createMockRepositories({ latency: 0 });
afterEach(() => { env.data = 'mock'; useSession.setState({ session: null }); delete repositories.leads.claim; delete repositories.leads.remove; vi.restoreAllMocks(); });

/** The lead page as it is on real data: what a person may do depends on their role and on who owns the lead. */
function open(id: string, role: Role = 'sales_executive', userId = 'u-exec', over: Partial<Lead> = {}) {
  env.data = 'api';
  useSession.setState({ session: { userId, name: 'Arjun', email: 'a@x.invalid', role, businessId: 'b1', issuedAt: '', simulated: false } });
  vi.spyOn(repositories.leads, 'get').mockImplementation(async (i) => ({ ...(await demo.leads.get(i))!, ...over }));
  memoryRouter.reset(`/leads/${id}`, { id });
  render(<QueryClientProvider client={createQueryClient()}><Customer360Page /></QueryClientProvider>);
}

describe('taking an unassigned lead', () => {
  it('is one button for a salesperson, and the lead is theirs afterwards', async () => {
    repositories.leads.claim = vi.fn((id: string) => demo.leads.assign([id], 'e2').then(([l]) => l!));
    open('L5');
    await userEvent.click(await screen.findByRole('button', { name: 'Take this lead' }));
    expect(repositories.leads.claim).toHaveBeenCalledWith('L5');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Take this lead' })).toBeNull());
  });
  it.each([['L5', 'sales_manager'], ['L4', 'sales_executive']] as const)('is not offered for %s to a %s', async (id, role) => {
    open(id, role);
    await screen.findByRole('button', { name: 'Move stage' });
    expect(screen.queryByRole('button', { name: 'Take this lead' })).toBeNull();
  });
});

describe('marking a lead', () => {
  const menu = async (name: string) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Mark as…' }));
    await userEvent.click(await screen.findByRole('menuitem', { name }));
  };
  it('says what Not a fit stops, wants a reason, and shows it on the page until the lead is back in progress', async () => {
    const marked = vi.spyOn(repositories.leads, 'setQualification').mockImplementation(demo.leads.setQualification);
    open('L4', 'sales_manager');
    await menu('Not a fit');
    const dialog = await screen.findByRole('dialog', { name: /as Not a fit/ });
    expect(dialog).toHaveTextContent('Follow-ups and automatic calls and messages to this customer stop.');
    await userEvent.click(screen.getByRole('button', { name: 'Mark as Not a fit' }));
    expect(screen.getByLabelText('Why?')).toHaveAccessibleDescription('Pick a reason');
    await userEvent.selectOptions(screen.getByLabelText('Why?'), 'Other');
    await userEvent.click(screen.getByRole('button', { name: 'Mark as Not a fit' }));
    expect(screen.getByLabelText('Reason')).toHaveAccessibleDescription('Write the reason in a few words');
    expect(marked).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText('Reason'), 'Moved to Pune{Enter}');
    expect(await screen.findByText('Moved to Pune')).toBeInTheDocument();
    expect(marked).toHaveBeenLastCalledWith('L4', { value: 'not_qualified', reason: 'Moved to Pune' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mark as…' })).toHaveFocus());
    await menu('Back to in progress');
    await waitFor(() => expect(screen.queryByText('Moved to Pune')).toBeNull());
  });
  it('offers "Back to in progress" only when there is a mark to take back', async () => {
    open('L4', 'sales_manager');
    await userEvent.click(await screen.findByRole('button', { name: 'Mark as…' }));
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual(['Qualified', 'Not a fit']);
  });
  it('is offered only to people who may edit the lead', async () => {
    open('L4', 'sales_executive');
    await screen.findByRole('button', { name: 'Move stage' });
    expect(screen.queryByRole('button', { name: 'Mark as…' })).toBeNull();
  });
});

describe('a customer who wrote STOP', () => {
  it.each([['opted_out', 1], ['none', 0]] as const)('with communication "%s" the label shows %i times', async (communication, times) => {
    open('L4', 'sales_manager', 'u', { communication });
    await screen.findByRole('button', { name: 'Move stage' });
    expect(screen.queryAllByText('Asked to stop messages')).toHaveLength(times);
  });
});

describe('removing a lead', () => {
  it('goes back to the list, never past a "Lead not found" on the way', async () => {
    let gone = false;
    repositories.leads.remove = async () => { gone = true; };
    open('L4', 'sales_manager');
    const get = vi.spyOn(repositories.leads, 'get').mockImplementation((id) => (gone ? Promise.resolve(undefined) : demo.leads.get(id)));
    render(<Confirmer />);
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    get.mockClear();
    await userEvent.click(await screen.findByRole('button', { name: 'Remove lead' }));
    await waitFor(() => expect(memoryRouter.path).toBe('/leads'));
    expect(get).not.toHaveBeenCalled();
  });
});
