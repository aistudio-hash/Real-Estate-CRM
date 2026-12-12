import { beforeEach, describe, expect, it, vi } from 'vitest';

const seen: Request[] = [];
const auth = { getUser: vi.fn(), getSession: vi.fn() };
vi.mock('@fms/api/app', () => ({ createApp: () => ({ fetch: async (r: Request) => { seen.push(r); return new Response('ok'); } }) }));
vi.mock('@/server/supabase', () => ({
  serverEnv: () => ({ url: 'http://db', anonKey: 'anon', allowedOrigins: ['http://app'] }),
  serverSupabase: async () => ({ auth }),
}));

const { GET } = await import('../../app/api/v1/[...route]/route');
const req = () => new Request('http://app/api/v1/leads', { headers: { Origin: 'http://app', Host: 'app' } });

describe('the API route turns the sign-in cookie into a token', () => {
  beforeEach(() => { seen.length = 0; vi.clearAllMocks(); auth.getSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } }); });

  it('passes on the token of a live session', async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    await GET(req());
    expect(seen[0]!.headers.get('Authorization')).toBe('Bearer tok');
  });

  it('passes on no token once Supabase says the session has ended (signed out elsewhere, password reset)', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error('Session not found') });
    await GET(req());
    expect(seen[0]!.headers.get('Authorization')).toBeNull();
  });
});
