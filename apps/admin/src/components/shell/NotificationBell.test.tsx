import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const items = [
  { id: '2', leadId: 'b', customerName: 'Kabir Rao', kind: 'whatsapp', title: 'Replied on WhatsApp', at: '2026-12-17T10:02:00Z' },
  { id: '1', leadId: 'a', customerName: 'Asha Rao', kind: 'created', title: 'Received from 3D website', at: '2026-12-17T10:01:00Z' },
];
const navigate = vi.fn();
vi.mock('@/data/queries', () => ({ useNotifications: () => ({ data: items, isPending: false, isError: false }) }));
vi.mock('@/lib/router', () => ({ useNavigate: () => navigate }));

describe('NotificationBell', () => {
  beforeEach(() => localStorage.setItem('fms-notifications-seen', '2026-12-17T10:01:00Z'));
  it('counts what came after the last look, clears it on open, and opens the lead', async () => {
    const { NotificationBell } = await import('./NotificationBell');
    render(<NotificationBell className="" />);
    await userEvent.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }));
    expect(await screen.findByText('Replied on WhatsApp')).toBeTruthy();
    expect(localStorage.getItem('fms-notifications-seen')).toBe('2026-12-17T10:02:00Z');
    await userEvent.click(screen.getByText('Asha Rao'));
    expect(navigate).toHaveBeenCalledWith('/leads/a');
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  });
});
