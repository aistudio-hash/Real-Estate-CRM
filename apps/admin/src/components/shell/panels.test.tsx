import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import { createQueryClient } from '@/data/queries';
import { createMockRepositories } from '@/data/repositories';
import { homeFor, useSession } from '@/store/session';
import { memoryRouter } from '@/test/router';
import { AdminPanelPage } from '@/views/workspace/AdminPanelPage';
import { AdminOverview } from '@/views/admin/AdminOverview';
import { BusinessDetailPage } from '@/views/admin/BusinessDetailPage';
import { BusinessesPage } from '@/views/admin/BusinessesPage';
import { WorkPage } from '@/views/admin/WorkPage';
import { RequireBusiness, RequireRole } from './guards';
import { Sidebar } from './Sidebar';

afterEach(cleanup);
const repo = createMockRepositories({ latency: 0 });
async function as(email: string) {
  const r = await repo.auth.signIn({ email, password: 'demo1234' });
  const session = r.kind === 'signed_in' ? r.session : r.kind === 'mfa_required' ? await repo.auth.verifyMfa(r.challengeId, '246810').then((x) => ('session' in x ? x.session : x)) : null;
  useSession.getState().signIn(session as never);
  return useSession.getState().session!;
}
const show = (el: ReactNode, path = '/', params = {}) => { memoryRouter.reset(path, params); return render(<QueryClientProvider client={createQueryClient()}><TooltipProvider>{el}</TooltipProvider></QueryClientProvider>); };
const menu = () => screen.getAllByRole('link').map((a) => a.textContent!.replace(/[\d,]+( live)?$/, ''));

describe('two panels: Amuwa above, each client below', () => {
  it.each([
    ['owner@fms.demo', ['Overview', 'Businesses', 'Client onboarding', 'Client requests', 'Website requests', 'Tasks & updates', 'Billing & dues', 'Features', 'Amuwa team', 'Users & roles', 'Audit log', 'Integrations', 'Settings']],
    ['leena@fms.demo', ['Overview', 'Businesses', 'Billing & dues']],
    ['isha@fms.demo', ['Businesses', 'Website requests', 'Tasks & updates']],
  ])('the control panel of %s', async (email, pages) => {
    await as(email); show(<Sidebar />, '/admin/businesses');
    expect(screen.getByText('Control panel')).toBeTruthy();
    expect(menu()).toEqual(pages);
  });
  it.each([['kavya@sahyadri.demo', true], ['siddharth@sahyadri.demo', false]])('the client side for %s: admin panel %s', async (email, admin) => {
    await as(email); show(<Sidebar />);
    expect(screen.queryByText('Admin panel') !== null).toBe(admin);
    expect(['Admin overview', 'Team', 'Plan & usage', 'Requests', 'Lead sources', 'Settings'].map((x) => menu().includes(x))).toEqual(Array(6).fill(admin));
    expect(menu()).not.toContain('Businesses');
  });
  it.each([
    ['kavya@sahyadri.demo', '/admin/billing', false], ['siddharth@sahyadri.demo', '/admin', false], ['owner@fms.demo', '/admin/team', true],
    ['leena@fms.demo', '/admin/billing', true], ['leena@fms.demo', '/admin/team', false], ['leena@fms.demo', '/admin/website-requests', false],
    ['isha@fms.demo', '/admin/website-requests', true], ['isha@fms.demo', '/admin/billing', false], ['isha@fms.demo', '/admin', false],
    ['isha@fms.demo', '/admin/work', true], ['leena@fms.demo', '/admin/work', false],
    ['isha@fms.demo', '/admin/requests', false], ['isha@fms.demo', '/admin/features', false], ['leena@fms.demo', '/admin/requests', false],
  ])('typing the address as %s: %s opens %s', async (email, path, opens) => {
    const s = await as(email);
    show(<RequireRole roles={['super_admin']}><p>Amuwa page</p></RequireRole>, path);
    expect(memoryRouter.path).toBe(opens ? path : homeFor(s.role, s.access)); // otherwise sent to their own first page
  });
  it('project people see their own clients only, and no bills', async () => {
    await as('isha@fms.demo'); show(<BusinessesPage />);
    expect((await screen.findAllByText('Konkan Realty Partners')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Narmada Estates')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New business' })).toBeNull();
    cleanup(); show(<BusinessDetailPage />, '/admin/businesses/b2', { id: 'b2' });
    expect(await screen.findByRole('button', { name: 'Open workspace' })).toBeTruthy();
    expect([screen.queryByRole('tab', { name: 'Billing' }), screen.queryByRole('button', { name: 'Stop access' })]).toEqual([null, null]);
    cleanup(); show(<BusinessDetailPage />, '/admin/businesses/b5', { id: 'b5' });
    expect(await screen.findByText('Business not found')).toBeTruthy();
  });
  it('project people see their own clients’ tasks, and a task only goes to someone who can open it', async () => {
    await as('isha@fms.demo'); show(<WorkPage />, '/admin/work');
    expect(await screen.findByRole('button', { name: 'Fix the rejected WhatsApp template' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect WhatsApp and test one message' })).toBeNull(); // Narmada Estates, not hers
    const task = { title: 'Check the form', details: '', businessId: 'b5', status: 'todo' as const, priority: 'normal' as const, due: null };
    for (const assigneeId of ['tm2', 'tm4']) await expect(repo.work.saveTask({ ...task, assigneeId })).rejects.toMatchObject({ field: 'assigneeId' });
    await repo.work.saveTask({ ...task, assigneeId: 'tm3' });
  });
  it('billing people see bills but never a client’s leads, and cannot stop access', async () => {
    await as('leena@fms.demo'); show(<BusinessDetailPage />, '/admin/businesses/b2', { id: 'b2' });
    expect(await screen.findByRole('tab', { name: 'Billing' })).toBeTruthy();
    expect([screen.queryByRole('button', { name: 'Open workspace' }), screen.queryByRole('button', { name: 'Stop access' })]).toEqual([null, null]);
    cleanup(); useSession.getState().enterBusiness('b1'); show(<RequireBusiness><p>Leads</p></RequireBusiness>);
    expect(screen.queryByText('Leads')).toBeNull();
  });
  it('the client’s admin panel lists its own people; a manager is told it is for the admin', async () => {
    await as('kavya@sahyadri.demo'); show(<AdminPanelPage />);
    expect(await screen.findByText('Siddharth Pawar')).toBeTruthy();
    expect(screen.queryByText('Aditya Sawant')).toBeNull(); // another client's
    cleanup(); useSession.setState({ session: { ...useSession.getState().session!, role: 'sales_manager' } }); show(<AdminPanelPage />);
    expect(screen.getByText('This page is for your admin')).toBeTruthy();
  });
  it('someone removed from the Amuwa team cannot sign in', async () => {
    await repo.amuwaTeam.update('tm3', { status: 'disabled' });
    await expect(repo.auth.signIn({ email: 'farhan@fms.demo', password: 'demo1234' })).rejects.toThrow(/disabled/);
  });
  it('a page that reloads between the password and the code does not lose the sign-in', async () => {
    const first = await repo.auth.signIn({ email: 'isha@fms.demo', password: 'demo1234' });
    const afterReload = createMockRepositories({ latency: 0 });
    expect(first.kind === 'mfa_required' && await afterReload.auth.verifyMfa(first.challengeId, '246810')).toBeTruthy();
  });
  it('a tab somebody may not open falls back to the overview instead of an empty page', async () => {
    await as('isha@fms.demo'); show(<BusinessDetailPage />, '/admin/businesses/b2?tab=billing', { id: 'b2' });
    expect(await screen.findByText('Owner email')).toBeTruthy();
  });
  it('billing people get no tab with the accounts of a client, also not by its address', async () => {
    await as('leena@fms.demo'); show(<BusinessDetailPage />, '/admin/businesses/b1?tab=messages', { id: 'b1' });
    expect(await screen.findByText('Owner email')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /WhatsApp/ })).toBeNull();
    cleanup(); await as('isha@fms.demo'); show(<BusinessDetailPage />, '/admin/businesses/b1?tab=messages', { id: 'b1' });
    expect(await screen.findByText('Phone number id')).toBeTruthy();
  });
  it('the bell tells the client what happened, newest first, a new enquiry included', async () => {
    const r = createMockRepositories({ latency: 0 });
    await r.publicSite.enquire('p2', { name: 'Bell Person', phone: '9876501299', configuration: '2 BHK', wantsVisit: false, consent: true });
    const list = await r.leads.notifications!();
    expect(list[0]).toMatchObject({ customerName: 'Bell Person', kind: 'created' });
    expect(list.map((n) => n.at)).toEqual(list.map((n) => n.at).sort().reverse());
  });
  it('the bell tells Amuwa what clients ask, and the client what Amuwa answered', async () => {
    const r = createMockRepositories({ latency: 0 });
    const bell = async (email: string) => { const s = await as(email); return (await r.leads.notifications!({ session: s, businessId: s.businessId })).filter((n) => n.link).map((n) => `${n.customerName}: ${n.title} ${n.link}`); };
    await r.requests.ask('b1', { kind: 'change', title: 'A new welcome line', details: '' });
    await r.clientPackage.ask('b1', { pot: 'messages', quantity: 5_000, note: '' });
    expect((await bell('owner@fms.demo')).slice(0, 2).sort()).toEqual(['Sahyadri Developers: Asks for 5,000 WhatsApp messages /admin/billing', 'Sahyadri Developers: New request: A new welcome line /admin/requests']);
    expect(await bell('leena@fms.demo')).toEqual(['Sahyadri Developers: Asks for 5,000 WhatsApp messages /admin/billing', 'Deccan Heights Realty: Asks for ₹1,000 of AI calling credit /admin/billing']);
    expect(await bell('isha@fms.demo')).toEqual([]);
    const id = (await r.requests.all()).find((x) => x.title === 'A new welcome line')!.id;
    expect(Object.keys((await r.requests.all())[0])).not.toContain('times');
    await r.requests.reply(id, { answer: 'price', price: 2_000, reply: '', assigneeId: 'tm2' });
    await r.billing.decline((await r.billing.requests()).find((x) => x.businessId === 'b1')!.id, 'Not this month');
    expect((await bell('kavya@sahyadri.demo')).sort()).toEqual(['Amuwa: Declined your recharge: WhatsApp messages /plan', 'Amuwa: Needs your yes or no to ₹12,000: A second website in Marathi /requests', 'Amuwa: Needs your yes or no to ₹2,000: A new welcome line /requests']);
    await r.requests.decide('b1', id, true);
    expect(await bell('kavya@sahyadri.demo')).toContain('Amuwa: Gave a price of ₹2,000: A new welcome line /requests');
    expect((await bell('owner@fms.demo'))[0]).toBe('Sahyadri Developers: Said yes to ₹2,000: A new welcome line /admin/requests');
    expect(await bell('isha@fms.demo')).toEqual(['Sahyadri Developers: Said yes, so this is your task now: A new welcome line /admin/work']);
    expect(await bell('siddharth@sahyadri.demo')).toEqual([]);
  });
  it('the overview offers the log only to full access', async () => {
    await as('leena@fms.demo'); show(<AdminOverview />, '/admin');
    expect(await screen.findByText('Late payments')).toBeTruthy();
    expect(screen.queryByText('Recent activity')).toBeNull();
    cleanup(); await as('owner@fms.demo'); show(<AdminOverview />, '/admin');
    expect(await screen.findByText('Recent activity')).toBeTruthy();
  });
});
