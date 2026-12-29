import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import { driveFolder } from '@/data/schemas';
import { Confirmer, Toaster } from '@/components/ui/feedback';
import { memoryRouter } from '@/test/router';
import { ProjectMedia } from './ProjectMedia';
import { ProjectWizardPage } from './ProjectWizardPage';

const ID = '1AbCdEfGhIjKlMnOpQrStUv';
const LINK = `https://drive.google.com/drive/folders/${ID}?usp=sharing`;
beforeEach(() => { vi.restoreAllMocks(); });

describe('driveFolder', () => {
  it('reads the folder from the links Drive gives, and nothing else', () => {
    expect(driveFolder(LINK)).toEqual({ id: ID, key: null });
    expect(driveFolder(`https://drive.google.com/drive/u/1/folders/${ID}?resourcekey=0-ab_C`)).toEqual({ id: ID, key: '0-ab_C' });
    for (const bad of ['', 'photos', `https://drive.google.com/file/d/${ID}/view`, `http://drive.google.com/drive/folders/${ID}`, `https://drive.google.com.evil.example/drive/folders/${ID}`, `https://drive.google.com/drive/folders/${ID}"onload=x`])
      expect(driveFolder(bad), bad).toBeNull();
  });
});

describe('ProjectMedia', () => {
  it('saves a Drive folder and shows it, after refusing a link to one file', async () => {
    render(<QueryClientProvider client={createQueryClient()}><ProjectMedia projectId="p1" projectName="Skyline" /><Toaster /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole('button', { name: 'Add Drive folder link' }));
    const box = screen.getByLabelText('Google Drive folder link');
    await userEvent.type(box, `https://drive.google.com/file/d/${ID}/view`);
    await userEvent.click(screen.getByRole('button', { name: 'Save link' }));
    expect(await screen.findByText(/^Paste the link of a Google Drive folder/)).toBeTruthy();
    await userEvent.clear(box);
    await userEvent.type(box, LINK);
    await userEvent.click(screen.getByRole('button', { name: 'Save link' }));
    expect((await screen.findByTitle('Photos and videos of Skyline')).getAttribute('src')).toBe(`https://drive.google.com/embeddedfolderview?id=${ID}#grid`);
    expect(screen.getByRole('link', { name: /^Open in Google Drive/ }).getAttribute('href')).toBe(LINK);
  });

  it('still shows files uploaded earlier, and removes one after asking', async () => {
    vi.spyOn(repositories.projects, 'media').mockResolvedValueOnce([{ id: 'm1', kind: 'photo', url: 'https://files.example/1.jpg' }]).mockResolvedValue([]);
    const remove = vi.spyOn(repositories.projects, 'removeMedia');
    render(<QueryClientProvider client={createQueryClient()}><ProjectMedia projectId="p2" projectName="Skyline" /><Confirmer /></QueryClientProvider>);
    await userEvent.click(await screen.findByRole('button', { name: 'Remove photo 1' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByText('Uploaded earlier')).toBeNull());
    expect(remove).toHaveBeenCalledWith('p2', 'm1');
  });

  it('checks the link in the New project form and saves it once the project exists', async () => {
    const set = vi.spyOn(repositories.projects, 'setPhotosFolder');
    memoryRouter.reset('/projects/new');
    render(<QueryClientProvider client={createQueryClient()}><ProjectWizardPage /><Toaster /></QueryClientProvider>);
    const next = () => userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await next();
    await userEvent.type(screen.getByLabelText('Project name'), 'Media Heights');
    await userEvent.type(screen.getByLabelText('Possession'), 'Dec 2028');
    await userEvent.type(screen.getByLabelText('RERA registration'), 'Applied');
    const box = screen.getByLabelText(/Google Drive folder link/);
    await userEvent.type(box, 'my photos');
    await next();
    expect(await screen.findByText(/^Paste the link of a Google Drive folder/)).toBeTruthy();
    await userEvent.clear(box);
    await userEvent.type(box, LINK);
    await next();
    await userEvent.type(await screen.findByLabelText('Locality'), 'Kharghar');
    await userEvent.type(screen.getByLabelText('PIN code'), '410210');
    await next(); await screen.findByLabelText('Carpet (sq ft)'); await next();
    expect(set).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: 'Create project' }));
    await waitFor(() => expect(memoryRouter.path).toMatch(/^\/projects\/p\d+$/));
    const made = (await repositories.projects.listDetailed()).find((p) => p.name === 'Media Heights')!;
    expect(set.mock.calls).toEqual([[made.id, LINK]]);
  }, 15_000);
});
