import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { env } from '@/lib/env';
import { createQueryClient } from '@/data/queries';
import { createMockRepositories, repositories } from '@/data/repositories';
import type { Role } from '@/data/types';
import { memoryRouter } from '@/test/router';
import { useSession } from '@/store/session';
import { Customer360Page } from './Customer360Page';

const demo = createMockRepositories({ latency: 0 });
afterEach(() => { env.data = 'mock'; useSession.setState({ session: null }); delete repositories.leads.claim; vi.restoreAllMocks(); });

/** The lead page as it is on real data: what a person may do depends on their role and on who owns the lead. */
function open(id: string, role: Role = 'sales_executive', userId = 'u-exec') {
  env.data = 'api';
  useSession.setState({ session: { userId, name: 'Arjun', email: 'a@x.invalid', role, businessId: 'b1', issuedAt: '', simulated: false } });
  vi.spyOn(repositories.leads, 'get').mockImplementation((i) => demo.leads.get(i));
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
