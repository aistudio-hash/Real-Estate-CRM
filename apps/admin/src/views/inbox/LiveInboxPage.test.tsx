import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InboxLine } from '@/data/repositories';

const lines: InboxLine[] = [
  { id: '3', leadId: 'b', customerName: 'Kabir Rao', channel: 'whatsapp', title: 'Replied on WhatsApp', body: 'Saturday works', at: '2026-12-17T10:03:00Z', inbound: true },
  { id: '2', leadId: 'a', customerName: 'Asha Rao', channel: 'email', title: 'E-mail sent: Welcome', body: 'Hi Asha', at: '2026-12-17T10:02:00Z', inbound: false },
  { id: '1', leadId: 'b', customerName: 'Kabir Rao', channel: 'whatsapp', title: 'WhatsApp sent: Welcome', body: 'Hi Kabir', at: '2026-12-17T10:01:00Z', inbound: false },
];
vi.mock('@/data/queries', () => ({ useInbox: () => ({ data: lines, isPending: false, isError: false }) }));
vi.mock('@/lib/router', () => ({ Link: ({ to, children, className }: { to: string; children: React.ReactNode; className?: string }) => <a href={to} className={className}>{children}</a> }));

describe('LiveInboxPage', () => {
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
});
