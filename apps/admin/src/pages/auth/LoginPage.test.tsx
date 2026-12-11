import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { LoginPage } from './LoginPage';
import { VerifyPage } from './VerifyPage';

function renderAuth() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/login/verify" element={<VerifyPage />} />
          <Route path="/admin" element={<p>Platform overview reached</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Sign-in flow', () => {
  it('shows field errors when submitted empty', async () => {
    renderAuth();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your email')).toBeInTheDocument();
    expect(screen.getByLabelText('Work email')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a form error for wrong credentials', async () => {
    renderAuth();
    await userEvent.type(screen.getByLabelText('Work email'), 'owner@fms.demo');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/don’t match/);
  });

  it('takes a Super Admin through MFA to the platform overview', async () => {
    renderAuth();
    await userEvent.click(screen.getByRole('button', { name: /Super Admin/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const code = await screen.findByLabelText('Verification code');
    await userEvent.type(code, '246810');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Platform overview reached')).toBeInTheDocument();
  });
});
