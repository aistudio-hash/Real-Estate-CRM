import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const navigate = vi.fn();
vi.mock('@/lib/router', async (load) => ({ ...(await load<object>()), useNavigate: () => navigate, Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a> }));
const { ProjectWizardPage } = await import('./ProjectWizardPage');

describe('new project from a builder', () => {
  it('has no ready-made price, goes on once the home is filled in, and leads to the photos', async () => {
    render(<QueryClientProvider client={new QueryClient()}><ProjectWizardPage /></QueryClientProvider>);
    const next = () => userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await next();
    await next();
    expect(await screen.findByText('Enter the project name')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Project name'), 'Wizard Test');
    await userEvent.type(screen.getByLabelText('Possession'), 'Dec 2028');
    await userEvent.type(screen.getByLabelText('RERA registration'), 'Applied');
    await next();
    await userEvent.type(await screen.findByLabelText('Locality'), 'Kharghar');
    await userEvent.type(screen.getByLabelText('PIN code'), '410210');
    await next();
    expect((await screen.findByLabelText('Price (₹ lakh)') as HTMLInputElement).value).toBe('');
    await next();
    expect(await screen.findByText('Enter a price')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Carpet (sq ft)'), '700');
    await userEvent.type(screen.getByLabelText('Price (₹ lakh)'), '75');
    await userEvent.type(screen.getByLabelText('Units'), '50');
    await next();
    await userEvent.click(await screen.findByRole('button', { name: 'Save and add photos' }));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/\/website-details\?step=photos$/), { replace: true }));
  });
});
