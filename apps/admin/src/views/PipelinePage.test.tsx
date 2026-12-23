import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import type { Lead } from '@/data/types';
import { memoryRouter } from '@/test/router';
import { PipelinePage } from './PipelinePage';

afterEach(() => { vi.restoreAllMocks(); });

/** 120 leads in New and 3 in Contacted: enough to see that a long stage is shown in parts. */
async function open(phone: boolean) {
  const [lead] = await repositories.leads.list();
  const leads = Array.from({ length: 123 }, (_, i): Lead => ({ ...lead!, id: `x${i}`, customerName: `Lead ${i}`, stage: i < 120 ? 'acquisition' : 'awareness' }));
  vi.spyOn(repositories.leads, 'list').mockResolvedValue(leads);
  if (phone) vi.spyOn(window, 'matchMedia').mockImplementation((q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
  memoryRouter.reset('/pipeline');
  render(<QueryClientProvider client={createQueryClient()}><PipelinePage /></QueryClientProvider>);
}

describe('a stage with many leads', () => {
  it('shows 50 cards and 50 more on request, and still counts them all', async () => {
    await open(false);
    const column = within(await screen.findByRole('region', { name: 'New' }));
    const cards = () => column.getAllByRole('link').length;
    expect(cards()).toBe(50);
    expect(column.getByLabelText('120 leads')).toBeInTheDocument();
    await userEvent.click(column.getByRole('button', { name: 'Show more (70)' }));
    expect(cards()).toBe(100);
    await userEvent.click(column.getByRole('button', { name: 'Show more (20)' }));
    expect(cards()).toBe(120);
    expect(column.queryByRole('button', { name: /Show more/ })).toBeNull();
  });
  it('says so when older leads are left out', async () => {
    const [lead] = await repositories.leads.list();
    vi.spyOn(repositories.leads, 'list').mockResolvedValue(Array.from({ length: 3000 }, (_, i): Lead => ({ ...lead!, id: `x${i}` })));
    memoryRouter.reset('/pipeline');
    render(<QueryClientProvider client={createQueryClient()}><PipelinePage /></QueryClientProvider>);
    expect(await screen.findByText(/Shows the newest 3,000 leads; search finds older ones/)).toBeInTheDocument();
  });
  it('does the same in the phone list, and starts again at 50 for each stage', async () => {
    await open(true);
    expect((await screen.findAllByRole('link')).length).toBe(50);
    await userEvent.click(screen.getByRole('button', { name: 'Show more (70)' }));
    expect(screen.getAllByRole('link').length).toBe(100);
    await userEvent.click(screen.getByRole('radio', { name: /Contacted/ }));
    expect(screen.getAllByRole('link').length).toBe(3);
    await userEvent.click(screen.getByRole('radio', { name: /New/ }));
    expect(screen.getAllByRole('link').length).toBe(50);
  });
});
