import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import { createQueryClient } from '@/data/queries';
import { useSession } from '@/store/session';
import { Sidebar } from './Sidebar';

describe('Sidebar rail', () => {
  it('marks only the current page as active when collapsed to icons', () => {
    useSession.setState({ session: { userId: 'u0', name: 'Platform Owner', email: 'owner@fms.demo', role: 'super_admin', businessId: null, issuedAt: '', simulated: true }, activeBusinessId: null });
    render(
      <QueryClientProvider client={createQueryClient()}>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/admin']}><Sidebar rail /></MemoryRouter>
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
