import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { memoryRouter, Routes } from '@/test/router';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { useSession } from '@/store/session';
import { LoginPage } from './LoginPage';
import { VerifyPage } from './VerifyPage';

function renderAuth() {
  memoryRouter.reset('/login');
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <Routes routes={{ '/login': <LoginPage />, '/login/verify': <VerifyPage />, '/admin': <p>Platform overview reached</p> }} />
    </QueryClientProvider>,
  );
}

describe('Sign-in flow', () => {
  it('clears the selected demo role when the email is edited', async () => {
    renderAuth();
    const role = screen.getByRole('button', { name: /Client: admin/ });
    await userEvent.click(role);
    expect(role).toHaveAttribute('aria-pressed', 'true');
    await userEvent.clear(screen.getByLabelText('Work email'));
    expect(role).toHaveAttribute('aria-pressed', 'false');
  });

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
    await userEvent.click(screen.getByRole('button', { name: /Amuwa: full access/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const code = await screen.findByLabelText('Verification code');
    await userEvent.type(code, '246810');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Platform overview reached')).toBeInTheDocument();
  });
});

describe('Returning to where the person was going', () => {
  it('lands on the ?next= page after signing in', async () => {
    useSession.setState({ session: null, challenge: null });
    memoryRouter.reset('/login?next=/projects');
    render(
      <QueryClientProvider client={createQueryClient()}>
        <Routes routes={{ '/login': <LoginPage />, '/projects': <p>Projects reached</p>, '/': <p>Home reached</p> }} />
      </QueryClientProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: /Client: salesperson/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Projects reached')).toBeInTheDocument();
  });
});
