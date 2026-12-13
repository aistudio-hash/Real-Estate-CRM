import { beforeEach, describe, expect, it, vi } from 'vitest';

const jar = new Map<string, string>();
const signOut = vi.fn();
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ getAll: () => [...jar].map(([name, value]) => ({ name, value })), delete: (n: string) => jar.delete(n) }),
}));
vi.mock('./supabase', () => ({ serverSupabase: async () => ({ auth: { signOut }, rpc: vi.fn().mockResolvedValue({ error: null }) }) }));

const { signOutAction } = await import('./auth-actions');

describe('sign-out', () => {
  beforeEach(() => { jar.clear(); jar.set('sb-127-auth-token', 'x'); jar.set('theme', 'dark'); signOut.mockReset(); });

  it('ends the session on the server', async () => {
    signOut.mockResolvedValue({ error: null });
    expect(await signOutAction()).toEqual({ ok: true, data: undefined });
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('when the server can’t be reached, still forgets the session here and says so', async () => {
    signOut.mockResolvedValue({ error: new Error('fetch failed') });
    const r = await signOutAction();
    expect(r.ok).toBe(false);
    expect([...jar.keys()]).toEqual(['theme']);
  });
});
