import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createQueryClient } from '@/data/queries';
import { todayIST } from '@/lib/format';
import { createMockRepositories, repositories } from '@/data/repositories';
import { useSession } from '@/store/session';
import { memoryRouter } from '@/test/router';
import { RequireBusiness } from '@/components/shell/guards';
import { Sidebar } from '@/components/shell/Sidebar';
import { AuthLayout } from '@/views/auth/AuthLayout';
import { RequestsPage } from '@/views/workspace/RequestsPage';
import { ClientRequestsPage } from './ClientRequestsPage';
import { FeaturesPage } from './FeaturesPage';
import { OnboardingPage } from './OnboardingPage';

const show = (el: ReactNode, path = '/') => { memoryRouter.reset(path); return render(<QueryClientProvider client={createQueryClient()}><TooltipProvider>{el}</TooltipProvider></QueryClientProvider>); };
const as = (role: 'super_admin' | 'business_admin' | 'sales_manager') => useSession.setState({ activeBusinessId: null, session: { userId: 'x', name: 'Kavya Rao', email: 'x@y.z', role, businessId: role === 'super_admin' ? null : 'b1' } as never });
const user = userEvent.setup();
beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

describe('approving a new client', () => {
  it('makes the set-up tasks once and gives them, with the client, to the chosen person', async () => {
    as('super_admin'); show(<OnboardingPage />);
    await user.click(await screen.findByRole('button', { name: 'Approve and create workspace' }));
    const box = within(await screen.findByRole('dialog'));
    await waitFor(() => expect(box.getByRole('option', { name: 'Isha Deshmukh' })).toBeTruthy());
    expect(box.queryByRole('option', { name: 'Leena Joseph' })).toBeNull(); // billing: no task board
    await user.selectOptions(box.getByLabelText(/Who sets up/), 'tm2');
    expect(box.getByText('anita@example.com')).toBeTruthy(); // approving invites the owner: the box has to say so
    expect(box.getByText(/missing, .* promised for later/)).toBeTruthy();
    expect(box.queryByText(/GST number/)).toBeNull(); // the form has none, so nothing is filled in
    await user.click(box.getByRole('button', { name: 'Create workspace' }));
    await screen.findByRole('link', { name: 'Open the business' });
    const id = (await repositories.onboarding.list()).find((f) => f.id === 'of3')!.businessId!;
    const tasks = (await repositories.work.tasks()).filter((t) => t.businessId === id);
    expect(tasks.length).toBeGreaterThan(3);
    expect(tasks.every((t) => t.assigneeId === 'tm2' && t.due)).toBe(true);
    expect((await repositories.amuwaTeam.list()).find((m) => m.id === 'tm2')!.clientIds).toContain(id);
    await expect(repositories.onboarding.approve('of3', 'Standard')).rejects.toThrow();
    expect((await repositories.work.tasks()).filter((t) => t.businessId === id)).toHaveLength(tasks.length);
  });
});

describe('client requests', () => {
  it('goes from the client to Amuwa, waits for a yes to the price, then is on the bill once and on the board', async () => {
    const r = createMockRepositories({ latency: 0 }), bill = async () => (await r.billing.entries('b1')).length;
    await r.requests.ask('b1', { kind: 'feature', title: 'A map on every project', details: '' });
    const id = (await r.requests.all()).find((x) => x.title === 'A map on every project')!.id, before = await bill();
    await expect(r.requests.reply(id, { answer: 'decline', price: null, reply: '', assigneeId: null })).rejects.toMatchObject({ field: 'reply' });
    await expect(r.requests.reply(id, { answer: 'accept', price: null, reply: '', assigneeId: 'tm3' })).rejects.toMatchObject({ field: 'assigneeId' }); // not Farhan's client
    await r.requests.reply(id, { answer: 'price', price: 5_000, reply: 'Ready in a week', assigneeId: 'tm2' });
    expect((await r.work.tasks()).some((t) => t.requestId === id)).toBe(false);
    await expect(r.requests.decide('b2', id, true)).rejects.toThrow(); // another client's
    const [a, b] = await Promise.allSettled([r.requests.decide('b1', id, true), r.requests.decide('b1', id, true)]);
    expect([a.status, b.status]).toEqual(['fulfilled', 'rejected']);
    expect(await bill()).toBe(before + 1);
    const task = (await r.work.tasks()).find((t) => t.requestId === id)!;
    expect([task.assigneeId, task.due]).toEqual(['tm2', todayIST(new Date(Date.now() + 7 * 864e5))]);
    await expect(r.work.saveTask({ ...task, businessId: 'b2' }, task.id)).rejects.toMatchObject({ field: 'businessId' });
    await r.work.setStatus(task.id, 'done');
    const mine = (await r.requests.mine('b1')).find((x) => x.id === id)!;
    expect(mine.stage).toBe('done');
    expect(Object.keys(mine)).not.toEqual(expect.arrayContaining(['taskId']));
    expect(Object.keys(mine)).not.toEqual(expect.arrayContaining(['assigneeId']));
  });
  it('is asked, priced and answered on the screens; only the client’s admin may ask', async () => {
    as('business_admin'); show(<RequestsPage />);
    await user.click(await screen.findByRole('button', { name: 'New request' }));
    await user.type(screen.getByLabelText('What do you need'), 'Send leads to a second office');
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByRole('heading', { name: 'Send leads to a second office' })).toBeTruthy();
    expect(screen.queryByText('Two leads show the wrong project')).toBeNull(); // another client's
    cleanup(); as('super_admin'); show(<ClientRequestsPage />);
    await user.click(await screen.findByRole('button', { name: 'Answer: Send leads to a second office' }));
    await user.selectOptions(await screen.findByLabelText('Your answer'), 'price');
    await user.click(screen.getByRole('button', { name: 'Send answer' }));
    expect(await screen.findByText('Enter the price')).toBeTruthy();
    await user.type(screen.getByLabelText('Price with GST (₹)'), '9000');
    await user.click(screen.getByRole('button', { name: 'Send answer' }));
    expect(await screen.findByText(/Choose who does it/)).toBeTruthy();
    await screen.findByRole('option', { name: 'Isha Deshmukh' });
    await user.selectOptions(screen.getByLabelText('Who does it'), 'Isha Deshmukh');
    await user.click(screen.getByRole('button', { name: 'Send answer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    cleanup(); as('business_admin'); show(<RequestsPage />);
    await user.click(await screen.findByRole('button', { name: 'Yes to the price: Send leads to a second office' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, go ahead' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /second office/ })).toBeNull());
    expect((await repositories.requests.mine('b1')).find((r) => r.title.includes('second office'))!.stage).toBe('working');
    cleanup(); as('sales_manager'); show(<RequestsPage />);
    expect(screen.getByText('This page is for your admin')).toBeTruthy();
  });
});

describe('feature switches', () => {
  it('closes the page and its menu link for other clients, and leaves the rest alone', async () => {
    as('super_admin'); show(<FeaturesPage />);
    await user.click(await screen.findByRole('button', { name: 'Change who has AI calling' }));
    await user.click(screen.getByRole('radio', { name: 'Chosen clients' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Tick at least one client/)).toBeTruthy();
    await user.click(screen.getByRole('checkbox', { name: 'Konkan Realty Partners' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    cleanup(); as('business_admin');
    show(<><Sidebar /><RequireBusiness><p>Calls</p></RequireBusiness></>, '/ai-calling/calls/c1');
    expect(await screen.findByText('AI calling is not part of your plan')).toBeTruthy();
    expect(screen.queryByText('Calls')).toBeNull();
    expect(screen.queryByRole('link', { name: /AI calling/ })).toBeNull();
    expect(screen.getByRole('link', { name: /Leads/ })).toBeTruthy();
    cleanup(); show(<RequireBusiness><p>Leads page</p></RequireBusiness>, '/leads');
    expect(screen.getByText('Leads page')).toBeTruthy();
    await repositories.features.set('ai_calling', { rollout: 'everyone', clientIds: [] });
  });
});

describe('a client’s own look', () => {
  it('shows on the sign-in link, stays for the next page, and an unknown name shows ours', async () => {
    show(<AuthLayout title="Sign in">x</AuthLayout>, '/login?client=konkan-realty-partners');
    expect((await screen.findAllByText('Konkan Realty Partners')).length).toBeGreaterThan(0);
    await waitFor(() => expect(document.title).toBe('Konkan Realty Partners'));
    document.title = 'FMS'; // as Next does when a page arrives later than its address
    await waitFor(() => expect(document.title).toBe('Konkan Realty Partners'));
    cleanup(); show(<AuthLayout title="Code">x</AuthLayout>, '/login/verify');
    expect((await screen.findAllByText('Konkan Realty Partners')).length).toBeGreaterThan(0);
    cleanup(); show(<AuthLayout title="Sign in">x</AuthLayout>, '/login?client=nobody');
    expect((await screen.findAllByText('FMS')).length).toBeGreaterThan(0);
  });
  it('takes a picture and nothing else', async () => {
    const r = createMockRepositories({ latency: 0 });
    await expect(r.brands.save('b1', { colour: '#112233', logo: 'https://example.com/logo.png' })).rejects.toMatchObject({ field: 'logo' });
    await r.brands.save('b1', { colour: '#112233', logo: 'data:image/png;base64,AAAA' });
    expect(await r.brands.get('b1')).toMatchObject({ name: 'Sahyadri Developers', colour: '#112233' });
  });
});
