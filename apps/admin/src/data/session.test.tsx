import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createQueryClient } from './queries';
import { bindCacheToSession, onAuthFailure } from '../../app/providers';
import { useSession } from '@/store/session';
import { RequireAuth } from '@/components/shell/guards';
import { memoryRouter } from '@/test/router';

const person = (userId: string, businessId: string | null = 'b1') => ({ userId, name: 'X', email: 'x@demo', role: 'sales_executive' as const, businessId, issuedAt: '', simulated: false });
afterEach(() => useSession.setState({ session: null, activeBusinessId: null, signedOut: false }));

describe('cached data follows who is signed in', () => {
  it('signing out leaves nothing in the cache for the next person', () => {
    const qc = createQueryClient();
    const stop = bindCacheToSession(qc);
    useSession.getState().signIn(person('u1'));
    qc.setQueryData(['leads', {}], [{ id: 'L1' }]);
    useSession.getState().signOut();
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    stop();
  });

  it('switching business empties the cache', () => {
    const qc = createQueryClient();
    const stop = bindCacheToSession(qc);
    useSession.getState().signIn({ ...person('u0', null), role: 'super_admin' });
    useSession.getState().enterBusiness('b1');
    qc.setQueryData(['leads', {}], [{ id: 'L1' }]);
    useSession.getState().enterBusiness('b2');
    expect(qc.getQueryCache().getAll()).toHaveLength(0);
    stop();
  });
});

describe('signed-in pages', () => {
  it('send a visitor without a session to sign-in, remembering the page', () => {
    memoryRouter.reset('/leads');
    render(<RequireAuth><p>Leads</p></RequireAuth>);
    expect(screen.queryByText('Leads')).toBeNull();
    expect(memoryRouter.path).toBe('/login');
  });
});

describe('when the server stops accepting the session', () => {
  it.each(['MFA_REQUIRED', 'UNAUTHENTICATED'] as const)('%s forgets it here too, so sign-in doesn’t bounce straight back', (code) => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    useSession.getState().signIn(person('u1'));
    onAuthFailure(code);
    expect(useSession.getState().session).toBeNull();
    expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^\/login/));
    vi.unstubAllGlobals();
  });
});
