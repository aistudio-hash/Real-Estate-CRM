import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import { Confirmer, Toaster } from '@/components/ui/feedback';
import { memoryRouter } from '@/test/router';
import { ProjectMedia } from './ProjectMedia';
import { ProjectWizardPage } from './ProjectWizardPage';

const DRIVE = 'https://drive.google.com/drive/folders/abc?usp=sharing';
beforeEach(() => { vi.restoreAllMocks(); });

describe('ProjectMedia', () => {
  it('saves a Google Drive link only, and shows it to open', async () => {
    const set = vi.spyOn(repositories.projects, 'setMediaLink');
    render(<QueryClientProvider client={createQueryClient()}><ProjectMedia projectId="p1" projectName="Skyline" /></QueryClientProvider>);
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

  it('still shows files uploaded earlier, and removes one after asking', async () => {
    vi.spyOn(repositories.projects, 'media').mockResolvedValue({ link: null, files: [{ id: 'f1.jpg', kind: 'photo', url: 'blob:one' }] });
    const remove = vi.spyOn(repositories.projects, 'removeMedia');
    render(<QueryClientProvider client={createQueryClient()}><ProjectMedia projectId="p1" projectName="Skyline" /><Confirmer /></QueryClientProvider>);
    expect(await screen.findByAltText(/^Photo 1 of Skyline/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Remove photo 1' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('p1', 'f1.jpg'));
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
    await next(); await screen.findByLabelText('Carpet (sq ft)'); await next();
    expect(await screen.findByText(DRIVE)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Create project' }));
    await waitFor(() => expect(memoryRouter.path).toMatch(/^\/projects\/p\d+$/));
    expect(set).toHaveBeenCalledExactlyOnceWith(memoryRouter.path.split('/')[2], DRIVE);
  }, 15_000);
});
