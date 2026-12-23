import { afterEach, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import type { LeadSourceStat, SourceChannel } from '@/data/types';
import { memoryRouter } from '@/test/router';
import { LeadSourcesPage } from './LeadSourcesPage';

afterEach(() => { vi.restoreAllMocks(); });

const source = (id: string, name: LeadSourceStat['name'], channel: SourceChannel): LeadSourceStat =>
  ({ id, name, channel, status: 'manual', leads30d: 4, qualifiedPct: 50, lastLead: 'Today' });

it('says WhatsApp once for leads that came from WhatsApp, and does not break on a kind it does not know', async () => {
  vi.spyOn(repositories.sources, 'list').mockResolvedValue([source('s1', 'WhatsApp', 'WhatsApp'), source('s2', 'Walk-in', 'Offline'),
    source('s3', '99acres', 'Radio' as SourceChannel), source('s4', 'Reference', null as unknown as SourceChannel)]);
  memoryRouter.reset('/sources');
  render(<QueryClientProvider client={createQueryClient()}><LeadSourcesPage /></QueryClientProvider>);
  const table = within(await screen.findByRole('table', { name: 'Lead sources' }));
  expect(await table.findAllByText('WhatsApp')).toHaveLength(1);
  for (const text of ['Offline', 'Radio', 'Reference']) expect(table.getByText(text)).toBeInTheDocument();
});
