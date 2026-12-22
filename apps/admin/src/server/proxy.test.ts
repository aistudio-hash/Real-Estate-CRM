import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { proxy } from '../../proxy';

vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }));

beforeEach(() => { vi.stubEnv('NEXT_PUBLIC_DATA', 'api'); });
afterEach(() => { vi.unstubAllEnvs(); });

const visit = async (path: string) => (await proxy(new NextRequest(`https://fms.test${path}`))).headers.get('location');

it.each(['/kharghar-horizon', '/saffron-square', '/karnala-ridge', '/altair-sky'])('opens the landing page %s without a login', async (path) => {
  expect(await visit(path)).toBeNull();
});

it.each(['/leads', '/saffron-square-admin'])('still sends %s to sign-in', async (path) => {
  expect(await visit(path)).toBe(`https://fms.test/login?next=${encodeURIComponent(path)}`);
});
