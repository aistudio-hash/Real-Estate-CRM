import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMockRepositories } from '@/data/repositories';
import { ClientWork } from './WorkPage';

vi.mock('@/lib/router', async (load) => ({ ...(await load<object>()), Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
afterEach(cleanup);
const input = { title: 'Check the form', details: '', businessId: 'b1', assigneeId: 'tm2', status: 'todo' as const, priority: 'normal' as const, due: null };

describe('team work', () => {
  it('needs a person before a task moves on, and gives no new task to someone without access', async () => {
    const r = createMockRepositories({ latency: 0 });
    await expect(r.work.setStatus('wt2', 'doing')).rejects.toThrow(/Choose who/);
    await r.amuwaTeam.update('tm2', { status: 'disabled' });
    await expect(r.work.saveTask(input)).rejects.toMatchObject({ field: 'assigneeId' });
    // Their old task can still be finished.
    await r.work.setStatus('wt3', 'done');
    expect((await r.work.tasks()).find((t) => t.id === 'wt3')?.status).toBe('done');
  });
  it('adds a task for the client on screen, keeps its saved person, moves it and posts an update', async () => {
    render(<QueryClientProvider client={new QueryClient()}><ClientWork businessId="b5" /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole('button', { name: 'Add task' }));
    let box = within(await screen.findByRole('dialog'));
    await userEvent.type(await box.findByLabelText('What has to be done'), 'Upload the brochure');
    expect(box.getByLabelText('Client')).toHaveProperty('value', 'b5');
    await userEvent.selectOptions(box.getByLabelText('Who does it'), 'tm3');
    await userEvent.click(box.getByRole('button', { name: 'Add task' }));
    await userEvent.selectOptions(await screen.findByLabelText('Status of Upload the brochure'), 'review');
    await waitFor(() => expect(screen.getByLabelText('Status of Upload the brochure')).toHaveProperty('value', 'review'));
    await userEvent.click(screen.getByRole('button', { name: 'Upload the brochure' }));
    expect(await screen.findByLabelText('Who does it')).toHaveProperty('value', 'tm3');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await userEvent.click(screen.getByRole('button', { name: 'Post update' }));
    box = within(await screen.findByRole('dialog'));
    await userEvent.type(box.getByLabelText('What happened'), 'Brochure is with the client');
    await userEvent.click(box.getByRole('button', { name: 'Post update' }));
    expect(await screen.findByText('Brochure is with the client')).toBeTruthy();
  });
});
