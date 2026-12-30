import { afterAll, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { env } from '@/lib/env';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import { memoryRouter } from '@/test/router';
import { useSession } from '@/store/session';

env.data = 'api'; // the page reads it once, when it loads
const { TeamPage } = await import('./TeamPage');
afterAll(() => { env.data = 'mock'; });

it('does not offer "By project" on real data, and shows a business that saved it what happens: people take turns', async () => {
  useSession.setState({ session: { userId: 'u1', name: 'Asha', email: 'a@x.invalid', role: 'business_admin', businessId: 'b1', issuedAt: '', simulated: false } });
  vi.spyOn(repositories.workspace, 'team').mockResolvedValue({ members: [], openLeads: {}, settings: { rule: 'by_project', maxOpenLeads: 40 }, places: 6 });
  const save = vi.spyOn(repositories.workspace, 'saveTeamSettings').mockImplementation(async (v) => v);
  memoryRouter.reset('/team');
  render(<QueryClientProvider client={createQueryClient()}><TeamPage /></QueryClientProvider>);
  const rules = within(await screen.findByRole('radiogroup', { name: 'How new leads are shared' }));
  expect(rules.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Take turns', 'Manually']);
  expect(rules.getByRole('radio', { name: 'Take turns' })).toBeChecked();
  const limit = screen.getByLabelText('Most open leads per person');
  await userEvent.clear(limit);
  await userEvent.type(limit, '60');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith({ rule: 'round_robin', maxOpenLeads: 60 }));
});
