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
  it('the bell tells the client what happened, newest first, a new enquiry included', async () => {
    const r = createMockRepositories({ latency: 0 });
    await r.publicSite.enquire('p2', { name: 'Bell Person', phone: '9876501299', configuration: '2 BHK', wantsVisit: false, consent: true });
    const list = await r.leads.notifications!();
    expect(list[0]).toMatchObject({ customerName: 'Bell Person', kind: 'created' });
    expect(list.map((n) => n.at)).toEqual(list.map((n) => n.at).sort().reverse());
  });
  it('the overview offers the log only to full access', async () => {
    await as('leena@fms.demo'); show(<AdminOverview />, '/admin');
    expect(await screen.findByText('Late payments')).toBeTruthy();
    expect(screen.queryByText('Recent activity')).toBeNull();
    cleanup(); await as('owner@fms.demo'); show(<AdminOverview />, '/admin');
    expect(await screen.findByText('Recent activity')).toBeTruthy();
  });
});
