import { beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { repositories } from '@/data/repositories';
import { useSession } from '@/store/session';
import { PlanPage } from './PlanPage';

const signIn = (role: 'business_admin' | 'sales_manager') => useSession.setState({ session: { userId: 'u1', name: 'Kavya Rao', email: 'kavya@sahyadri.demo', role, businessId: 'b1', issuedAt: new Date().toISOString(), simulated: true } });
const show = () => render(<QueryClientProvider client={createQueryClient()}><PlanPage /></QueryClientProvider>);
beforeEach(() => signIn('business_admin'));

describe('Plan & usage', () => {
  it('shows what is left, and sends a recharge request', async () => {
    show();
    expect(await screen.findByText('1,580 left')).toBeTruthy();
    expect(screen.getByText('3 of 6')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Recharge' }));
    await userEvent.selectOptions(await screen.findByLabelText('What you need'), 'pages');
    expect(screen.getByText('Costs ₹5,000')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(screen.getByText('Waiting for Amuwa')).toBeTruthy());
    await repositories.billing.decline((await repositories.clientPackage.get('b1'))!.requests[0]!.id, 'Settle the old bill first');
    cleanup(); show();
    expect(await screen.findByText('Amuwa: Settle the old bill first')).toBeTruthy();
  });
  it('a sales manager sees it but cannot ask', async () => {
    signIn('sales_manager'); show();
    expect(await screen.findByText('1,580 left')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Recharge' })).toBeNull();
  });
});
