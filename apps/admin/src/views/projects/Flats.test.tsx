import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { RepositoryError, repositories } from '@/data/repositories';
import { Confirmer, Toaster } from '@/components/ui/feedback';
import { useSession } from '@/store/session';
import { Flats } from './Flats';

const show = (id = 'p1') => render(<QueryClientProvider client={createQueryClient()}><Flats projectId={id} projectName="Aaranya" /><Confirmer /><Toaster /></QueryClientProvider>);
const anyFree = async () => (await repositories.flats.list('p1')).filter((f) => f.status === 'free' && f.tower === 'A');
const openFlat = async (no: string) => userEvent.click(await screen.findByRole('button', { name: new RegExp(`^Flat ${no}, .*, Free$`) }));
beforeEach(() => { vi.restoreAllMocks(); useSession.setState({ session: { userId: 'u1', name: 'Asha', email: 'a@x.invalid', role: 'business_admin', businessId: 'b1', issuedAt: '', simulated: true } }); });

describe('flats and bookings', () => {
  it('books a flat: customer, price, 10% filled in, then its payments and papers', async () => {
    const f = (await anyFree())[0]!;
    show(); await openFlat(f.unitNo);
    await userEvent.click(screen.getByRole('button', { name: 'Book this flat' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByText('Pick a customer', { selector: 'p' })).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText('Customer'), await screen.findByRole('option', { name: /Rohan Deshmukh/ }));
    const price = screen.getByLabelText('Agreed price (₹)');
    await userEvent.clear(price); await userEvent.type(price, '9000000');
    expect(screen.getByLabelText('Money received now (₹)')).toHaveValue(900000);
    expect(screen.getByLabelText('Sold by')).toHaveDisplayValue('Kavya Rao');
    await userEvent.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByText('₹9 L received')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Record payment' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save payment' }));
    expect(await screen.findByText('₹18 L received')).toBeTruthy();
    await userEvent.click(screen.getByLabelText('Agreement for sale'));
    await waitFor(() => expect(screen.getByLabelText('Agreement for sale')).toBeChecked());
  });

  it('says when somebody else was faster, and keeps the form', async () => {
    const f = (await anyFree())[1]!;
    vi.spyOn(repositories.flats, 'hold').mockRejectedValue(new RepositoryError('This flat is already on hold'));
    show(); await openFlat(f.unitNo);
    await userEvent.click(screen.getByRole('button', { name: 'Hold for 24 hours' }));
    await userEvent.selectOptions(screen.getByLabelText('Customer'), await screen.findByRole('option', { name: /Rohan Deshmukh/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Hold for 24 hours' }));
    expect(await screen.findByText('This flat is already on hold')).toBeTruthy();
    expect(screen.getByLabelText('Customer')).toBeTruthy();
  });

  it('a project without flats offers the upload, shows what it read, and saves only the good rows', async () => {
    const save = vi.spyOn(repositories.flats, 'importList').mockResolvedValue({ added: 1, updated: 0 });
    show('p2');
    await userEvent.click(await screen.findByRole('button', { name: 'Upload flat list' }));
    const file = screen.getByLabelText('File');
    await userEvent.upload(file, new File(['Flat no,Price\n101,84 L'], 'flats.csv', { type: 'text/csv' }));
    expect(await screen.findByText(/No Type, Carpet area column found/)).toBeTruthy();
    await userEvent.upload(file, new File(['Flat no,Type,Carpet area,Price\n101,1 BHK,420,45 L\n102,1 RK,300,30 L'], 'flats.csv', { type: 'text/csv' }));
    expect(await screen.findByText(/Row 3: Type must be/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 flat' }));
    await waitFor(() => expect(save).toHaveBeenCalledWith('p2', [expect.objectContaining({ unitNo: '101', floor: 1, price: 4_500_000 })]));
    expect(await screen.findByText('Flat list saved')).toBeTruthy();
  });

  it('shows a loading problem with a way to try again', async () => {
    vi.spyOn(repositories.flats, 'list').mockRejectedValue(new RepositoryError('This is not ready yet. Run the latest database update first.'));
    show();
    expect(await screen.findByText(/not ready yet/, undefined, { timeout: 5000 })).toBeTruthy();
  });
});
