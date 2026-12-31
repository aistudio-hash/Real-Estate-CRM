import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { CLIENT_SITES, domainLink, hereLink, siteOf } from '@/data/clientSites';
import { repositories } from '@/data/repositories';
import { memoryRouter } from '@/test/router';
import { ClientSiteHome, ClientSiteProject } from './ClientSite';

afterEach(cleanup);
const site = siteOf('b1')!;
const show = (el: React.ReactNode) => render(<QueryClientProvider client={createQueryClient()}>{el}</QueryClientProvider>);

describe('the sample client website', () => {
  it('has the two pages of the package, both real projects of that client, and keeps the same path on the own domain', async () => {
    expect(site.pages).toHaveLength(2);
    for (const page of site.pages) {
      expect((await repositories.projects.get(page.projectId))?.businessId).toBe(site.businessId);
      expect(domainLink(site, page).replace(`https://${site.domain}`, '')).toBe(hereLink(site, page).replace(hereLink(site), ''));
    }
    expect(CLIENT_SITES.every((s) => s.domain.endsWith('.example'))).toBe(true); // never a real company's address
  });
  it('shows prices from the CRM, never names Amuwa, and explains the links', async () => {
    memoryRouter.reset('/website/sahyadri-developers', { client: 'sahyadri-developers' });
    const { container } = show(<ClientSiteHome />);
    expect(await screen.findByRole('heading', { name: 'Seawoods Crest' })).toBeTruthy();
    expect(screen.getByText('₹1.3 Cr')).toBeTruthy();
    expect(container.textContent).not.toMatch(/amuwa/i);
    await userEvent.click(screen.getByRole('button', { name: 'How the links work' }));
    expect(await within(await screen.findByRole('dialog')).findByText('https://www.sahyadri-developers.example/seawoods-crest')).toBeTruthy();
  });
  it('an enquiry becomes a lead of the chosen project', async () => {
    memoryRouter.reset('/website/sahyadri-developers/seawoods-crest', { client: 'sahyadri-developers', project: 'seawoods-crest' });
    show(<ClientSiteProject />);
    await userEvent.type(await screen.findByLabelText('Your name'), 'Asha Website');
    await userEvent.type(screen.getByLabelText('Mobile number'), '9876501234');
    await userEvent.click(screen.getByLabelText('I’d like to visit the site'));
    await userEvent.click(screen.getByLabelText(/^I agree that Sahyadri Developers’s? sales team/));
    await userEvent.click(screen.getByRole('button', { name: 'Send enquiry' }));
    await waitFor(() => expect(screen.getByText('Thank you')).toBeTruthy());
    const [lead] = await repositories.leads.list({ search: 'Asha Website' });
    expect(lead).toMatchObject({ projectId: 'p2', source: '3D website' });
  });
  it('an unknown address says so', () => {
    memoryRouter.reset('/website/nobody', { client: 'nobody' });
    show(<ClientSiteHome />);
    expect(screen.getByRole('heading', { name: 'This page is not here' })).toBeTruthy();
  });
});
