import { useState } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const navigate = vi.fn();
let start = '';
vi.mock('@/lib/router', async (load) => ({ ...(await load<object>()), useParams: () => ({ id: 'p1' }), useNavigate: () => navigate,
  useSearchParams: () => { const [q, set] = useState(start); return [new URLSearchParams(q), (n: Record<string, string>) => set(new URLSearchParams(n).toString())]; }, Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> }));
const { WebsiteDetailsPage } = await import('./WebsiteDetailsPage');
const { Toaster } = await import('@/components/ui/feedback');
const show = () => render(<QueryClientProvider client={new QueryClient()}><WebsiteDetailsPage /><Toaster /></QueryClientProvider>);

beforeAll(() => { URL.createObjectURL = () => 'blob:photo'; URL.revokeObjectURL = () => {}; });
beforeEach(() => { start = ''; navigate.mockClear(); vi.stubGlobal('fetch', vi.fn(() => { throw new Error('the demo must not call anything'); })); });

describe('website details', () => {
  it('keeps what is typed while a photo is added, saves half done, and shortens the missing list', async () => {
    const { container } = show();
    const developer = await screen.findByLabelText('Builder or developer name');
    expect(screen.getByText('Main photo', { selector: 'li' })).toBeTruthy();
    await userEvent.type(developer, 'Aaranya');
    await userEvent.upload(container.querySelector('input[aria-label="Add main photo"]') as HTMLInputElement, new File(['x'], 'front.jpg', { type: 'image/jpeg' }));
    await userEvent.selectOptions(await screen.findByLabelText('Is front.jpg real'), 'render');
    expect((developer as HTMLInputElement).value).toBe('Aaranya');
    expect(screen.queryByText('Main photo', { selector: 'li' })).toBeNull();
    expect(screen.getByText('Not saved yet')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() => expect(screen.queryByText('Not saved yet')).toBeNull());
    expect(fetch).not.toHaveBeenCalled();
  });

  it('points at a wrong link and refuses an iPhone photo in plain words', async () => {
    const { container } = show();
    await userEvent.type(await screen.findByLabelText('Google Maps link'), 'https://maps.google.com');
    await userEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText(/press Share, and paste that link/)).toBeTruthy();
    const photos = within(screen.getByRole('region', { name: 'Photos' }));
    await userEvent.setup({ applyAccept: false }).upload(container.querySelector('input[aria-label="Add photos"]') as HTMLInputElement, new File(['x'], 'a.heic', { type: 'image/heic' }));
    expect(await screen.findByText(/An iPhone photo \(HEIC\) has to be saved as JPG first/)).toBeTruthy();
    expect(photos.queryByText(/a\.heic/)).toBeNull();
  });

  it('as the last steps of a new project: photos, then details, then the project; going back loses nothing', async () => {
    start = 'step=photos';
    show();
    expect(await screen.findByRole('heading', { name: 'New project' })).toBeTruthy();
    expect(screen.queryByLabelText('Parking')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await userEvent.type(screen.getByLabelText('Parking'), 'One each');
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect((screen.getByLabelText('Parking') as HTMLInputElement).value).toBe('One each');
    await userEvent.click(screen.getByRole('button', { name: 'Save and finish' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/projects/p1'));
  });
});
