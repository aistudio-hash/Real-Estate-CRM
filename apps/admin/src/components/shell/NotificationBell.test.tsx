import { describe, expect, it, vi, beforeEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSession } from '@/store/session';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

let items: { id: string; leadId: string | null; customerName: string; kind: string; title: string; at: string; link?: string }[] = [
  { id: '2', leadId: 'b', customerName: 'Kabir Rao', kind: 'whatsapp', title: 'Replied on WhatsApp', at: '2026-12-17T10:02:00Z' },
  { id: '1', leadId: 'a', customerName: 'Asha Rao', kind: 'created', title: 'Received from 3D website', at: '2026-12-17T10:01:00Z' },
];
const navigate = vi.fn();
let path = '/';
const reloadLeadLists = vi.fn();
vi.mock('@/data/queries', () => ({ useNotifications: () => ({ data: items, isPending: false, isError: false }), reloadLeadLists: (...a: unknown[]) => reloadLeadLists(...a) }));
vi.mock('@/lib/router', () => ({ useNavigate: () => navigate, useLocation: () => ({ pathname: path }) }));

const wrap = (ui: React.ReactElement) => <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>;

describe('NotificationBell', () => {
  const as = (userId: string, role = 'business_admin') => useSession.getState().signIn({ userId, role, businessId: role === 'super_admin' ? null : 'b1' } as never);
  beforeEach(() => { cleanup(); localStorage.clear(); localStorage.setItem('fms-notifications-seen', '2026-12-17T10:01:00Z'); as('u1'); });
  it('counts what came after the last look, clears it on open, and opens the lead', async () => {
    const { NotificationBell } = await import('./NotificationBell');
    render(wrap(<NotificationBell className="" />));
    await userEvent.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }));
    expect(await screen.findByText('Replied on WhatsApp')).toBeTruthy();
    expect(localStorage.getItem('fms-notifications-seen:u1')).toBe('2026-12-17T10:02:00Z');
    await userEvent.click(screen.getByText('Asha Rao'));
    expect(navigate).toHaveBeenCalledWith('/leads/a?event=1');
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
  });

  it('reloads the lead lists when something new arrives, not for what was there on load', async () => {
    reloadLeadLists.mockClear();
    const { NotificationBell } = await import('./NotificationBell');
    const { rerender } = render(wrap(<NotificationBell className="" />));
    expect(reloadLeadLists).not.toHaveBeenCalled();
    items = [{ id: '3', leadId: 'c', customerName: 'Neel Shah', kind: 'created', title: 'Received from 3D website', at: '2026-12-17T10:03:00Z' }, ...items];
    rerender(wrap(<NotificationBell className="" />));
    expect(reloadLeadLists).toHaveBeenCalledTimes(1);
    items = [{ id: '4:replied', leadId: null, customerName: 'Amuwa', kind: 'accepted', title: 'Said yes to your request', at: '2026-12-17T10:04:00Z', link: '/requests' }, ...items];
    rerender(wrap(<NotificationBell className="" />));
    expect(reloadLeadLists).toHaveBeenCalledTimes(1); // not about a lead
  });

  it('what one person read is still new for the next one on this computer', async () => {
    const { NotificationBell } = await import('./NotificationBell');
    localStorage.clear();
    render(wrap(<NotificationBell className="" />));
    await userEvent.click(screen.getByRole('button', { name: `Notifications, ${items.length} unread` }));
    cleanup(); render(wrap(<NotificationBell className="" />));
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
    as('u2'); cleanup(); render(wrap(<NotificationBell className="" />));
    expect(screen.getByRole('button', { name: `Notifications, ${items.length} unread` })).toBeTruthy();
  });

  it('opens the page of a request, outside the client’s workspace for Amuwa', async () => {
    const { NotificationBell } = await import('./NotificationBell');
    items = [{ id: '5:asked', leadId: null, customerName: 'Sahyadri Developers', kind: 'asked', title: 'New request: Parking', at: '2026-12-17T10:05:00Z', link: '/admin/requests' }];
    as('owner', 'super_admin'); useSession.getState().enterBusiness('b1');
    const { rerender } = render(wrap(<NotificationBell className="" />));
    await userEvent.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }));
    await userEvent.click(await screen.findByText('New request: Parking'));
    expect(navigate).toHaveBeenLastCalledWith('/admin/requests');
    expect(useSession.getState().activeBusinessId).toBe('b1'); // not before the page is open: the workspace page would send them to the overview
    path = '/admin/requests'; rerender(wrap(<NotificationBell className="" />));
    expect(useSession.getState().activeBusinessId).toBeNull();
  });
});
