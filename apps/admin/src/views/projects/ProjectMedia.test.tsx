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

let n = 0;
URL.createObjectURL = () => `blob:test-${++n}`;
URL.revokeObjectURL = () => {};
beforeEach(() => { vi.restoreAllMocks(); });

describe('ProjectMedia', () => {
  it('adds several files, names the one it refuses, and removes one after asking', async () => {
    const add = vi.spyOn(repositories.projects, 'addMedia');
    render(<QueryClientProvider client={createQueryClient()}><ProjectMedia projectId="p1" projectName="Skyline" /><Confirmer /><Toaster /></QueryClientProvider>);
    expect(await screen.findByText('No photos or videos yet')).toBeTruthy();
    await userEvent.upload(screen.getByLabelText('Photos or videos to add'),
      [new File(['a'], 'gate.jpg', { type: 'image/jpeg' }), new File([], 'empty.png', { type: 'image/png' }), new File(['b'], 'walk.mp4', { type: 'video/mp4' })]);
    expect(await screen.findByText('Added 2 files')).toBeTruthy();
    expect(screen.getByText('Couldn’t add empty.png')).toBeTruthy();
    expect(add).toHaveBeenCalledTimes(2);
    expect(await screen.findByLabelText('Video 1 of Skyline')).toBeTruthy();
    expect(screen.getByAltText(/^Photo 2 of Skyline/)).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Remove photo 2' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(screen.queryByAltText(/^Photo/)).toBeNull());
  });

  it('keeps the files chosen in the New project form and sends them once the project exists', async () => {
    const add = vi.spyOn(repositories.projects, 'addMedia');
    memoryRouter.reset('/projects/new');
    render(<QueryClientProvider client={createQueryClient()}><ProjectWizardPage /><Toaster /></QueryClientProvider>);
    const next = () => userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await next();
    await userEvent.type(screen.getByLabelText('Project name'), 'Media Heights');
    await userEvent.type(screen.getByLabelText('Possession'), 'Dec 2028');
    await userEvent.type(screen.getByLabelText('RERA registration'), 'Applied');
    await userEvent.upload(screen.getByLabelText('Photos or videos to add'), [new File(['a'], 'gate.jpg', { type: 'image/jpeg' }), new File(['b'], 'wrong.jpg', { type: 'image/jpeg' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Take out wrong.jpg' }));
    await next();
    await userEvent.type(await screen.findByLabelText('Locality'), 'Kharghar');
    await userEvent.type(screen.getByLabelText('PIN code'), '410210');
    await next(); await screen.findByLabelText('Carpet (sq ft)'); await next();
    expect(add).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByRole('button', { name: 'Create project' }));
    expect(await screen.findByText('Added 1 file')).toBeTruthy();
    const made = (await repositories.projects.listDetailed()).find((p) => p.name === 'Media Heights')!;
    expect(add.mock.calls.map(([id, file]) => [id, file.name])).toEqual([[made.id, 'gate.jpg']]);
    await waitFor(() => expect(memoryRouter.path).toBe(`/projects/${made.id}`));
  }, 15_000);
});
