import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { proxy } from '../../proxy';

vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) }));
vi.stubEnv('NEXT_PUBLIC_DATA', 'api');
afterAll(() => { vi.unstubAllEnvs(); });

const open = async (path: string) => (await proxy(new NextRequest(`https://fms.example${path}`))).headers.get('location');

describe('sign-in gate, signed out', () => {
  // Every page folder beside app/(app) is a customer page, so a new landing page fails here until the gate lets it through.
  const app = join(import.meta.dirname, '../../app');
  const pages = readdirSync(app, { withFileTypes: true }).filter((d) => d.isDirectory() && !/^\(|^api$/.test(d.name)).map((d) => `/${d.name}`);

  it('opens every customer page', async () => {
    expect(pages).toContain('/kharghar-horizon');
    for (const p of pages) expect(await open(p), p).toBeNull();
  });

  it('still sends staff pages to sign-in', async () => {
    for (const p of ['/', '/leads', '/site-visits', '/kharghar-horizon-x']) expect(await open(p), p).toContain('/login');
  });
});
