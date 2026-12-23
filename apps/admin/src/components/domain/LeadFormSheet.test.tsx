import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { users } from '@/data/mock/platform';
import { useLeadForm } from '@/store/leadForm';
import { useSession } from '@/store/session';
import { LeadFormSheet } from './LeadFormSheet';

afterEach(() => { useLeadForm.getState().close(); useSession.setState({ session: null }); });

async function openForm(email: string) {
  const { id, name, role, businessId } = users.find((u) => u.email === email)!;
  useSession.setState({ session: { userId: id, name, email, role, businessId, issuedAt: '', simulated: true } });
  useLeadForm.getState().openCreate();
  const client = createQueryClient();
  render(<QueryClientProvider client={client}><LeadFormSheet /></QueryClientProvider>);
  await screen.findByRole('option', { name: 'Neha Gupta' });
  return client;
}

describe('the owner of a new lead', () => {
  it('starts as the salesperson who adds it, and stays Unassigned when they choose that', async () => {
    const client = await openForm('siddharth@sahyadri.demo');
    await waitFor(() => expect(screen.getByLabelText('Owner')).toHaveDisplayValue('Siddharth Pawar'));
    await userEvent.selectOptions(screen.getByLabelText('Owner'), 'Unassigned');
    await client.refetchQueries();
    expect(screen.getByLabelText('Owner')).toHaveDisplayValue('Unassigned');
  });
  it('starts Unassigned for a business admin', async () => {
    await openForm('kavya@sahyadri.demo');
    expect(screen.getByLabelText('Owner')).toHaveDisplayValue('Unassigned');
  });
});
