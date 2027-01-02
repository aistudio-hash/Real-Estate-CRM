import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import { Toaster } from '@/components/ui/feedback';
import { memoryRouter } from '@/test/router';
import { ProjectMedia } from './ProjectMedia';
import { ProjectWizardPage } from './ProjectWizardPage';

const DRIVE = 'https://drive.google.com/drive/folders/abc?usp=sharing';
beforeEach(() => { vi.restoreAllMocks(); });

describe('ProjectMedia', () => {
  it('saves a Google Drive link only, and shows it to open', async () => {
    const set = vi.spyOn(repositories.projects, 'setMediaLink');
    render(<QueryClientProvider client={createQueryClient()}><ProjectMedia projectId="p1" /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole('button', { name: 'Add Google Drive link' }));
    const box = screen.getByLabelText(/^Google Drive link/);
    await userEvent.type(box, 'https://drive.google.com.example.com/x');
    await userEvent.click(screen.getByRole('button', { name: 'Save link' }));
    expect(screen.getByText('Paste a link that starts with https://drive.google.com/')).toBeTruthy();
    expect(set).not.toHaveBeenCalled();
    await userEvent.clear(box); await userEvent.type(box, DRIVE);
    await userEvent.click(screen.getByRole('button', { name: 'Save link' }));
    expect(await screen.findByRole('link', { name: /Open Google Drive/ })).toHaveAttribute('href', DRIVE);
  });

  it('takes the link in the New project form and saves it once the project exists', async () => {
    const set = vi.spyOn(repositories.projects, 'setMediaLink');
    memoryRouter.reset('/projects/new');
    render(<QueryClientProvider client={createQueryClient()}><ProjectWizardPage /><Toaster /></QueryClientProvider>);
    const next = () => userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await next();
    await userEvent.type(screen.getByLabelText('Project name'), 'Media Heights');
    await userEvent.type(screen.getByLabelText('Possession'), 'Dec 2028');
    await userEvent.type(screen.getByLabelText('RERA registration'), 'Applied');
    const box = screen.getByLabelText(/^Google Drive link/);
    await userEvent.type(box, 'my folder');
    await next();
    expect(await screen.findByText('Paste a link that starts with https://drive.google.com/')).toBeTruthy();
    await userEvent.clear(box); await userEvent.type(box, DRIVE);
    await next();
    await userEvent.type(await screen.findByLabelText('Locality'), 'Kharghar');
    await userEvent.type(screen.getByLabelText('PIN code'), '410210');
    await next();
    await userEvent.type(await screen.findByLabelText('Carpet (sq ft)'), '700');
    await userEvent.type(screen.getByLabelText(/^Price/), '75');
    await userEvent.type(screen.getByLabelText(/^Units/), '50');
    await next();
    expect(await screen.findByText(DRIVE)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save and add photos' }));
    await waitFor(() => expect(memoryRouter.path).toMatch(/^\/projects\/p\d+\/website-details/));
    expect(set).toHaveBeenCalledExactlyOnceWith(memoryRouter.path.split('/')[2], DRIVE);
  }, 15_000);
});
