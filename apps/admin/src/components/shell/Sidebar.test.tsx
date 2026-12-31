import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { memoryRouter } from '@/test/router';
import { QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import { createQueryClient } from '@/data/queries';
import { useSession } from '@/store/session';
import type { Role } from '@/data/types';
import { RunningRulesPage } from '@/views/automations/RunningRulesPage';
import { CommandPalette } from './CommandPalette';
import { ManagersOnly } from './guards';
import { Sidebar } from './Sidebar';

describe('Sidebar rail', () => {
  it('marks only the current page as active when collapsed to icons', () => {
    useSession.setState({ session: { userId: 'u0', name: 'Platform Owner', email: 'owner@fms.demo', role: 'super_admin', businessId: null, issuedAt: '', simulated: true }, activeBusinessId: null });
    memoryRouter.reset('/admin');
    render(
      <QueryClientProvider client={createQueryClient()}>
        <TooltipProvider>
          <Sidebar rail />
        </TooltipProvider>
      </QueryClientProvider>,
    );
    const links = screen.getAllByRole('link');
    const active = links.filter((a) => a.getAttribute('aria-current') === 'page');
    expect(active).toHaveLength(1);
    // The tooltip wrapper must not flatten NavLink's class function into text (which applied every style to every icon).
    for (const a of links) expect(a.className).not.toMatch(/isActive|=>/);
    expect(links.filter((a) => a.className.includes('px-2.5'))).toHaveLength(0);
  });
});

describe('the pages for managers (Team, System health, Settings)', () => {
  function show(role: Role, page: ReactNode) {
    useSession.setState({ session: { userId: 'u1', name: 'Asha', email: 'asha@x.invalid', role, businessId: 'b1', issuedAt: '', simulated: true }, activeBusinessId: null });
    memoryRouter.reset('/');
    render(<QueryClientProvider client={createQueryClient()}><TooltipProvider>{page}</TooltipProvider></QueryClientProvider>);
  }
  const offered = (name: string) => screen.queryByRole('link', { name }) !== null;

  it.each([['sales_executive', false], ['sales_manager', true], ['business_admin', true]] as const)('are in the menu of a %s: %s', (role, yes) => {
    show(role, <Sidebar />);
    expect([offered('Team'), offered('System health'), offered('Settings')]).toEqual([yes, yes, yes]);
  });
  it.each([['sales_executive', false], ['sales_manager', true]] as const)('are found by the search of a %s: %s', async (role, yes) => {
    show(role, <CommandPalette open onOpenChange={() => {}} />);
    for (const name of ['Team', 'System health']) {
      await userEvent.clear(screen.getByPlaceholderText(/^Search leads/));
      await userEvent.type(screen.getByPlaceholderText(/^Search leads/), name);
      expect(screen.queryByRole('option', { name: new RegExp(`^${name}`) }) !== null).toBe(yes);
    }
  });
  it.each([['sales_executive', false], ['sales_manager', true]] as const)('are linked from Automations for a %s: %s', (role, yes) => {
    show(role, <RunningRulesPage />);
    expect(offered('Change on Team')).toBe(yes);
  });
  it('tell a salesperson who types the address in a plain sentence', () => {
    show('sales_executive', <ManagersOnly><p>the team</p></ManagersOnly>);
    expect(screen.getByText('This page is for managers')).toBeInTheDocument();
    expect(screen.queryByText('the team')).toBeNull();
    expect(screen.getByRole('link', { name: 'Back to Home' })).toHaveAttribute('href', '/');
  });
  it('open for a manager', () => {
    show('sales_manager', <ManagersOnly><p>the team</p></ManagersOnly>);
    expect(screen.getByText('the team')).toBeInTheDocument();
  });
});
