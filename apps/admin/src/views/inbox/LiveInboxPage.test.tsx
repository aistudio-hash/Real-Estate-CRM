import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InboxLine } from '@/data/repositories';

const lines: InboxLine[] = [
  { id: '3', leadId: 'b', customerName: 'Kabir Rao', channel: 'whatsapp', title: 'Replied on WhatsApp', body: 'Saturday works', at: '2026-12-17T10:03:00Z', inbound: true },
  { id: '2', leadId: 'a', customerName: 'Asha Rao', channel: 'email', title: 'E-mail sent: Welcome', body: 'Hi Asha', at: '2026-12-17T10:02:00Z', inbound: false },
  { id: '1', leadId: 'b', customerName: 'Kabir Rao', channel: 'whatsapp', title: 'WhatsApp sent: Welcome', body: 'Hi Kabir', at: '2026-12-17T10:01:00Z', inbound: false },
];
let state: Record<string, unknown> = {};
vi.mock('@/data/queries', () => ({ useInbox: () => state }));
vi.mock('@/lib/router', () => ({ Link: ({ to, children, className }: { to: string; children: React.ReactNode; className?: string }) => <a href={to} className={className}>{children}</a> }));

describe('LiveInboxPage', () => {
  beforeEach(() => { state = { data: lines, isPending: false, isError: false }; });

  it('groups lines by lead, newest conversation first, and shows a conversation oldest first', async () => {
    const { LiveInboxPage } = await import('./LiveInboxPage');
    render(<LiveInboxPage />);
    const list = screen.getByRole('list', { name: 'Conversations' });
    expect(within(list).getAllByRole('button').map((b) => b.textContent)).toEqual([expect.stringContaining('Kabir Rao'), expect.stringContaining('Asha Rao')]);
    expect(within(list).getByText('Replied')).toBeTruthy();
    const thread = () => screen.getAllByRole('listitem').filter((li) => !list.contains(li)).map((li) => li.textContent);
    expect(thread()).toEqual([expect.stringContaining('Hi Kabir'), expect.stringContaining('Saturday works')]);
    await userEvent.click(within(list).getByRole('button', { name: /Asha Rao/ }));
    expect(thread()).toEqual([expect.stringContaining('Hi Asha')]);
    expect(screen.getByRole('link', { name: 'Open lead' }).getAttribute('href')).toBe('/leads/a');
  });

  it('explains a failed first load in plain words and retries on Try again', async () => {
    const refetch = vi.fn();
    state = { data: undefined, isPending: false, isError: true, error: Object.assign(new Error('Something went wrong'), { code: 'INTERNAL' }), refetch };
    const { LiveInboxPage } = await import('./LiveInboxPage');
    render(<LiveInboxPage />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load the Inbox');
    expect(alert.textContent).toContain('couldn’t read the messages');
    expect(alert.textContent).not.toContain('Something went wrong');
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledOnce();
  });

  it('keeps the messages on screen when a 10-second refresh fails', async () => {
    state = { data: lines, isPending: false, isError: true, error: new Error('Can’t reach the server. Check your connection and try again.'), refetch: vi.fn() };
    const { LiveInboxPage } = await import('./LiveInboxPage');
    render(<LiveInboxPage />);
    expect(screen.getByRole('alert').textContent).toContain('Couldn’t refresh the Inbox');
    expect(screen.getByRole('alert').textContent).toContain('Can’t reach the server');
    expect(screen.getByRole('list', { name: 'Conversations' })).toBeTruthy();
  });
});
