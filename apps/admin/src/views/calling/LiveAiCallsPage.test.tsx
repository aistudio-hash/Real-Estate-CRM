import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import type { LiveAiCall } from '@/data/repositories';
import { memoryRouter } from '@/test/router';
import { LiveAiCallsPage } from './LiveAiCallsPage';

const now = new Date().toISOString();
const calls: LiveAiCall[] = [
  { id: 'c1', leadId: 'L1', customerName: 'Krupa Shah', status: 'placed', createdAt: now, outcome: null, summary: null, durationSec: null },
  { id: 'c2', leadId: 'L2', customerName: 'Siddhesh Rane', status: 'completed', createdAt: now, outcome: 'interested', summary: 'Wants a 2 BHK, visiting Saturday.', durationSec: 95 },
  { id: 'c3', leadId: 'L3', customerName: 'Asha Patil', status: 'no_result', createdAt: now, outcome: null, summary: null, durationSec: null },
];
afterEach(() => { delete repositories.leads.recentAiCalls; });

describe('AI calling page (real data)', () => {
  it('shows the call going on now and how the others ended', async () => {
    repositories.leads.recentAiCalls = async () => calls;
    memoryRouter.reset('/ai-calling');
    render(<QueryClientProvider client={createQueryClient()}><LiveAiCallsPage /></QueryClientProvider>);
    expect(await screen.findByText('Live now · 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Watch the answers come in' })).toHaveAttribute('href', '/leads/L1');
    const table = within(screen.getByRole('table', { name: 'Recent AI calls' }));
    expect(table.getByText('Interested')).toBeInTheDocument();
    expect(table.getByText('No result')).toBeInTheDocument();
    expect(table.getByText('1:35')).toBeInTheDocument();
    expect(table.queryByText('Krupa Shah')).toBeNull();
  });

  it('shows a call that waits for the morning, and does not break on a status or outcome it does not know', async () => {
    const odd = { status: 'paused_by_provider', outcome: 'asked_for_brochure' } as unknown as Pick<LiveAiCall, 'status' | 'outcome'>;
    repositories.leads.recentAiCalls = async () => [{ ...calls[2]!, status: 'waiting' }, { ...calls[2]!, id: 'c4', customerName: 'Imran Khan', status: odd.status }, { ...calls[1]!, outcome: odd.outcome }];
    memoryRouter.reset('/ai-calling');
    render(<QueryClientProvider client={createQueryClient()}><LiveAiCallsPage /></QueryClientProvider>);
    await screen.findByRole('table', { name: 'Recent AI calls' });
    expect(screen.getByText('Live now · 0')).toBeInTheDocument();
    const row = (name: string) => screen.getAllByRole('row').find((r) => r.textContent!.includes(name))!;
    expect(row('Asha Patil')).toHaveTextContent('Waits for the morning');
    expect(row('Imran Khan')).toHaveTextContent('Not known');
    expect(row('Siddhesh Rane')).toHaveTextContent('Unclear');
  });
});
