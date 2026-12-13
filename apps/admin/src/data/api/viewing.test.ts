import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client';
import { useSession } from '@/store/session';

const ok = () => new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
const person = (role: 'super_admin' | 'business_admin') => ({ userId: 'u', name: 'X', email: 'x@x', role, businessId: role === 'super_admin' ? null : 'b1', issuedAt: '', simulated: false });
afterEach(() => { vi.unstubAllGlobals(); useSession.setState({ session: null, activeBusinessId: null, actingUntil: null }); });

describe('a Super Admin inside a business', () => {
  it('tells the API which business is being looked at', async () => {
    const fetch = vi.fn().mockImplementation(async () => ok()); vi.stubGlobal('fetch', fetch);
    useSession.getState().signIn(person('super_admin')); useSession.getState().enterBusiness('b9');
    await createApiClient('/api/v1')('/leads');
    expect(fetch.mock.calls[0]![1].headers['X-Business-Id']).toBe('b9');
  });

  it('sends nothing extra for anyone else, or on the platform pages', async () => {
    const fetch = vi.fn().mockImplementation(async () => ok()); vi.stubGlobal('fetch', fetch);
    useSession.getState().signIn(person('business_admin'));
    await createApiClient('/api/v1')('/leads');
    useSession.getState().signIn(person('super_admin'));
    await createApiClient('/api/v1')('/platform/businesses');
    expect(fetch.mock.calls.map((c) => c[1].headers['X-Business-Id'])).toEqual([undefined, undefined]);
  });

  it('leaving or switching business forgets acting on behalf', () => {
    useSession.getState().signIn(person('super_admin')); useSession.getState().enterBusiness('b9');
    useSession.getState().setActing('2026-12-12T20:00:00Z');
    useSession.getState().enterBusiness(null);
    expect(useSession.getState().actingUntil).toBeNull();
  });
});
