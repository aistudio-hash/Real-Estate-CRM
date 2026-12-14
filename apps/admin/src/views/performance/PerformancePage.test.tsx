import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { memoryRouter } from '@/test/router';
import { PerformancePage } from './PerformancePage';

describe('Performance page (demo data)', () => {
  it('shows one row per person and links each neglected lead to its page', async () => {
    memoryRouter.reset('/performance');
    render(<QueryClientProvider client={createQueryClient()}><PerformancePage /></QueryClientProvider>);
    const table = within(await screen.findByRole('table', { name: 'How each person worked their leads' }));
    expect(table.getByRole('rowheader', { name: 'Siddharth Pawar' })).toBeInTheDocument();
    expect(table.getAllByText(/ of \d+ open$/).length).toBeGreaterThan(0);
    const leadLinks = screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('/leads/'));
    expect(leadLinks.length).toBeGreaterThan(0);
    expect(screen.getByText('Nikhil Joshi')).toHaveAttribute('href', '/leads/L6');
    await userEvent.click(screen.getByRole('radio', { name: 'Today' }));
    expect(await screen.findByRole('table', { name: 'How each person worked their leads' })).toBeInTheDocument();
  });
});
