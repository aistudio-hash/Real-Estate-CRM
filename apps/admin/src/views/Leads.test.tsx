import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { env } from '@/lib/env';
import { createQueryClient, reloadLeadLists } from '@/data/queries';
import { repositories } from '@/data/repositories';
import { memoryRouter } from '@/test/router';
import { LeadsPage } from './Leads';

function renderList(url = '/leads') {
  memoryRouter.reset(url);
  render(<QueryClientProvider client={createQueryClient()}><LeadsPage /></QueryClientProvider>);
}

describe('Lead work queues', () => {
  it('clears bulk selection when narrowing the overdue queue', async () => {
    renderList('/leads?due=overdue');
    expect(screen.getByLabelText('Overdue only')).toBeChecked();
    const table = within(await screen.findByRole('table'));
    await userEvent.click(table.getByLabelText('Select all rows on this page'));
    // The bulk bar appears after the table reports its selection in an effect, so wait for it.
    expect(await screen.findByRole('button', { name: 'Assign' }, { timeout: 4000 })).toBeDisabled(); // the page also draws charts, so allow for a slow machine
    await userEvent.selectOptions(screen.getByLabelText('Owner'), 'unassigned');
    expect(screen.queryByLabelText('Assign to')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByLabelText('Overdue only')).not.toBeChecked();
    expect(screen.getByLabelText('Owner')).toHaveValue('');
  });

  it('keeps drawer navigation in table sort order', async () => {
    renderList();
    const table = within(await screen.findByRole('table'));
    await userEvent.click(table.getByRole('button', { name: 'Lead' }));
    const rows = table.getAllByRole('row');
    const next = within(rows[2]).getAllByRole('cell')[1].querySelector('.font-semibold')!.textContent!;
    await userEvent.click(rows[1]);
    await userEvent.click(await screen.findByRole('button', { name: 'Next lead' }));
    expect(screen.getByRole('dialog')).toHaveAccessibleName(next);
  });

  it('filters by status and stage from the overview charts, and clears on a second press', async () => {
    renderList();
    await screen.findByRole('table');
    const status = within(screen.getByText('By status').parentElement!);
    await userEvent.click(status.getByRole('button', { name: /Qualified/ }));
    expect(screen.getByRole('radio', { name: /Qualified/ })).toBeChecked();
    await userEvent.click(status.getByRole('button', { name: /Qualified/ }));
    expect(screen.getByRole('radio', { name: /All/ })).toBeChecked();
    const stage = within(screen.getByRole('list', { name: 'Leads by stage' }));
    await userEvent.click(stage.getByRole('button', { name: /Negotiation/ }));
    expect(screen.getByLabelText('Sales stage')).toHaveValue('negotiation');
    await userEvent.click(stage.getByRole('button', { name: /Negotiation/ }));
    expect(screen.getByLabelText('Sales stage')).toHaveValue('');
  });

  it('keeps the list on screen when a background reload fails', async () => {
    memoryRouter.reset('/leads');
    const client = createQueryClient();
    render(<QueryClientProvider client={client}><LeadsPage /></QueryClientProvider>);
    await screen.findByRole('table');
    const spy = vi.spyOn(repositories.leads, 'list').mockRejectedValue(new Error('Network down'));
    await reloadLeadLists(client).catch(() => {});
    await new Promise((r) => setTimeout(r, 1200)); // the one retry
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.queryByText('Network down')).toBeNull();
    spy.mockRestore();
  });

  it('says that older leads are left out instead of showing a wrong total', async () => {
    const [lead] = await repositories.leads.list();
    env.data = 'api';
    const spy = vi.spyOn(repositories.leads, 'list').mockResolvedValue([lead]);
    try {
      renderList();
      expect(await screen.findByText('1 in total')).toBeInTheDocument();
      cleanup();
      spy.mockResolvedValue(Array.from({ length: 3000 }, (_, i) => ({ ...lead, id: `x${i}` })));
      renderList();
      expect(await screen.findByText('Newest 3,000 leads. Search finds older ones.')).toBeInTheDocument();
      expect(screen.queryByText(/in total/)).toBeNull();
    } finally { env.data = 'mock'; spy.mockRestore(); }
  });

  it('opens an older lead that only the search finds', async () => {
    const [lead] = await repositories.leads.list();
    const spy = vi.spyOn(repositories.leads, 'list').mockImplementation(async (filters) =>
      [filters?.search ? { ...lead, id: 'old', customerName: 'Older Customer' } : { ...lead, id: 'new', customerName: 'Newer Customer' }]);
    try {
      renderList();
      expect(await screen.findAllByText('Newer Customer')).not.toHaveLength(0);
      await userEvent.click(screen.getByLabelText('Search leads'));
      await userEvent.paste('Older');
      await userEvent.click((await screen.findAllByRole('button', { name: /Older Customer/ }))[0]);
      expect(await screen.findByRole('dialog', { name: /Older Customer/ })).toBeInTheDocument();
    } finally { spy.mockRestore(); }
  });
});
