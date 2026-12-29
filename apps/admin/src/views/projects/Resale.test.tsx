import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { createQueryClient } from '@/data/queries';
import { RepositoryError, repositories } from '@/data/repositories';
import { Confirmer } from '@/components/ui/feedback';
import { memoryRouter } from '@/test/router';
import type { Role } from '@/data/types';
import { useSession } from '@/store/session';
import { SiteVisitsPage } from '../visits/SiteVisitsPage';
import { ProjectWizardPage } from './ProjectWizardPage';
import { ProjectsPage } from './ProjectsPage';
import { ResaleDetail } from './ResaleDetail';

const show = (page: ReactNode) => render(<QueryClientProvider client={createQueryClient()}>{page}<Confirmer /></QueryClientProvider>);
const as = (role: Role) => useSession.setState({ session: { userId: 'u1', name: 'Asha', email: 'a@x.invalid', role, businessId: 'b1', issuedAt: '', simulated: false } });
const property = async (id = 'r1') => (await repositories.projects.getDetailed(id))!;
beforeEach(() => { vi.restoreAllMocks(); as('business_admin'); });

describe('adding', () => {
  it('asks what is added first, and a builder project keeps its own form', async () => {
    memoryRouter.reset('/projects/new'); show(<ProjectWizardPage />);
    expect(screen.getByRole('radio', { name: 'New project from a builder' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByLabelText('RERA registration')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('What are you adding?')).toBeTruthy();
  });

  it('adds a resale property step by step, suggests its title, and goes back to a title that is taken', async () => {
    const add = vi.spyOn(repositories.projects, 'createResale').mockRejectedValueOnce(new RepositoryError('This title is already used', 'name')).mockResolvedValue(await property());
    memoryRouter.reset('/projects/new'); show(<ProjectWizardPage />);
    await userEvent.click(screen.getByRole('radio', { name: 'Resale property' }));
    const next = () => userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await next();
    await next(); // nothing filled in yet
    expect(await screen.findByText('Enter the building or society')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Building or society'), 'Green Park');
    expect(screen.getByLabelText('Title')).toHaveValue('2 BHK resale, Green Park');
    await userEvent.type(screen.getByLabelText('Carpet area (sq ft)'), '690');
    await next();
    await userEvent.type(await screen.findByLabelText('Locality'), 'Kharghar');
    await userEvent.type(screen.getByLabelText('PIN code'), '410210');
    await next();
    await userEvent.type(await screen.findByLabelText('Asking price (₹ lakh)'), '82');
    await userEvent.type(screen.getByLabelText('Owner’s name'), 'Test Owner');
    await userEvent.type(screen.getByLabelText('Owner’s phone'), '9800000111');
    await next();
    expect(await screen.findByText('2 BHK resale, Green Park')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Add resale property' }));
    expect(await screen.findByText('This title is already used')).toBeTruthy();
    const title = screen.getByLabelText('Title');
    await userEvent.clear(title); await userEvent.type(title, 'My own title');
    await userEvent.type(screen.getByLabelText('Building or society'), ' 2'); // their own title stays
    expect(title).toHaveValue('My own title');
    await next(); await screen.findByLabelText('Locality'); await next(); await screen.findByLabelText('Owner’s name'); await next();
    await userEvent.click(await screen.findByRole('button', { name: 'Add resale property' }));
    await waitFor(() => expect(add).toHaveBeenCalledTimes(2));
    expect(add.mock.calls[1]![0]).toMatchObject({ name: 'My own title', building: 'Green Park 2', areaSqft: 690, priceLakh: 82, condition: 'vacant', ownerName: 'Test Owner' });
  }, 15_000);
});

describe('the property page', () => {
  it('shows the owner to a manager, and tells an executive to ask', async () => {
    const p = await property();
    as('sales_manager'); const { unmount } = show(<ResaleDetail p={p} />);
    expect(screen.getByText('Mahesh Patil')).toBeTruthy();
    unmount();
    as('sales_executive'); show(<ResaleDetail p={p} />);
    expect(screen.queryByText('Mahesh Patil')).toBeNull();
    expect(screen.getByText('Ask your manager for the owner’s details.')).toBeTruthy();
  });

  it('asks before it is marked as sold, and says what stops', async () => {
    const set = vi.spyOn(repositories.projects, 'setResaleStatus').mockResolvedValue({ ...(await property()), status: 'sold_out' });
    show(<ResaleDetail p={await property()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Mark as sold' }));
    let ask = within(await screen.findByRole('dialog'));
    expect(ask.getByText(/lead.*without a booking.*coming visit/)).toBeTruthy();
    await userEvent.click(ask.getByRole('button', { name: 'Cancel' }));
    expect(set).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Mark as sold' }));
    ask = within(await screen.findByRole('dialog'));
    await userEvent.click(ask.getByRole('button', { name: 'Mark as sold' }));
    await waitFor(() => expect(set).toHaveBeenCalledWith('r1', 'sold_out'));
  });
});

it('Projects shows only resale properties, or only builder projects, when asked', async () => {
  memoryRouter.reset('/projects'); show(<ProjectsPage />);
  const all = await screen.findAllByText('2 BHK resale, Sai Heights');
  expect(all.length).toBeGreaterThan(0);
  await userEvent.click(screen.getByRole('radio', { name: 'Builder projects' }));
  await waitFor(() => expect(screen.queryByText('2 BHK resale, Sai Heights')).toBeNull());
  await userEvent.click(screen.getByRole('radio', { name: 'Resale' }));
  await userEvent.click(screen.getByRole('radio', { name: 'Sold' }));
  expect((await screen.findAllByText('Plot resale, Ulwe')).length).toBeGreaterThan(0);
  expect(screen.queryByText('2 BHK resale, Sai Heights')).toBeNull();
});

it('booking a visit: sold properties cannot be picked, and a clash is a warning the team can pass', async () => {
  const book = vi.spyOn(repositories.siteVisits, 'schedule').mockRejectedValue(new RepositoryError('Asha already has a visit at Horizon then', undefined, 'HOST_BUSY'));
  memoryRouter.reset('/site-visits'); show(<SiteVisitsPage />);
  await userEvent.click((await screen.findAllByRole('button', { name: 'Schedule visit' }))[0]!);
  const box = within(await screen.findByRole('dialog'));
  const project = await box.findByLabelText('Project');
  expect(await within(project).findByRole('option', { name: 'Shop resale, Palm Arcade' })).toBeTruthy();
  expect(within(project).queryByRole('option', { name: 'Plot resale, Ulwe' })).toBeNull();
  const lead = box.getByLabelText('Lead');
  if (!(lead as HTMLSelectElement).value) await userEvent.selectOptions(lead, within(lead).getAllByRole('option').at(-1)!);
  if (!(project as HTMLSelectElement).value) await userEvent.selectOptions(project, 'p1');
  await userEvent.click(box.getByRole('button', { name: 'Book visit' }));
  expect(await box.findByRole('alert')).toHaveTextContent('Asha already has a visit at Horizon then');
  await userEvent.click(box.getByRole('button', { name: 'Book anyway' }));
  await waitFor(() => expect(book).toHaveBeenCalledTimes(2));
  expect(book.mock.calls.map(([i]) => i.anyway)).toEqual([false, true]);
});
