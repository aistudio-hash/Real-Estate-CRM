import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import { Confirmer, Toaster } from '@/components/ui/feedback';
import { ProjectMedia } from './ProjectMedia';

URL.createObjectURL = () => 'blob:test';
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
});
