import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROJECT as ALTAIR } from '@/views/landing/AltairLandingPage';
import { PROJECT as HORIZON } from '@/views/landing/HorizonLandingPage';
import { PROJECT as KARNALA } from '@/views/landing/KarnalaLandingPage';
import { PROJECT as SAFFRON } from '@/views/landing/SaffronLandingPage';

const real = vi.fn(async () => new Response('real'));
vi.mock('@fms/api/app', () => ({ createApp: () => ({ fetch: real }) }));
vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock('server-only', () => ({}));
// The mistake this guards against: the demo's host has the live database's settings.
vi.stubEnv('SUPABASE_URL', 'https://live.example');
vi.stubEnv('SUPABASE_ANON_KEY', 'live-key');
afterAll(() => { vi.unstubAllEnvs(); });

const { GET, POST } = await import('../../app/api/v1/[...route]/route');
const { serverEnv } = await import('./supabase');
const { demoApi } = await import('./demo-api');
const call = async (method: 'GET' | 'POST', path: string, headers: Record<string, string> = {}, body = { name: 'Asha', phone: '+919812345670' }) => {
  const r = await (method === 'GET' ? GET : POST)(new Request(`https://demo.example/api/v1/${path}`, { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined }));
  return { status: r.status, body: await r.json() as { data?: { result?: string; text?: string; slots?: { id: string; label: string }[]; slot?: { label: string }; facts?: { name: string } } } };
};

describe('the demo never reaches a database', () => {
  beforeEach(() => { real.mockClear(); });

  it('has no database address, even when its host has one', () => {
    expect(serverEnv()).toMatchObject({ url: '', anonKey: '' });
  });

  it.each([ALTAIR, HORIZON, KARNALA, SAFFRON])('$name: free times, a booking and an enquiry are answered by the demo itself', async (p) => {
    const free = await call('GET', `landing/${p.id}/slots`);
    expect(free.body.data?.facts?.name).toBe(p.name);
    const slot = free.body.data!.slots![5]!;
    const booked = await call('POST', `landing/${p.id}/book`, {}, { slot: slot.id } as never);
    expect(booked.body.data).toMatchObject({ result: 'booked', slot, text: expect.stringContaining(slot.label) });
    expect((await call('POST', `landing/${p.id}`)).status).toBe(202);
    expect(real).not.toHaveBeenCalled();
  });

  it('refuses everything else, also calls that bring a token or a secret', async () => {
    for (const path of ['leads', 'capture/abc', 'hooks/whatsapp/a/b', 'hooks/bolify/a', 'visit/book', 'landing/other'])
      expect((await call('POST', path, { Authorization: 'Bearer x' })).status, path).toBe(404);
    expect(real).not.toHaveBeenCalled();
  });

  it('writes the times as the live pages do, in India time', async () => {
    const r = await demoApi(new Request(`https://demo.example/api/v1/landing/${SAFFRON.id}/slots`), new Date('2026-12-29T20:00:00Z')); // already the 30th in India
    const labels = (await r.json() as { data: { slots: { id: string; label: string }[] } }).data.slots;
    expect(labels.slice(0, 4)).toEqual([
      { id: '2026-12-31T04:30:00.000Z', label: 'Thu 31 Dec, 10 AM' }, { id: '2026-12-31T06:30:00.000Z', label: 'Thu 31 Dec, 12 PM' },
      { id: '2026-12-31T08:30:00.000Z', label: 'Thu 31 Dec, 2 PM' }, { id: '2026-12-31T10:30:00.000Z', label: 'Thu 31 Dec, 4 PM' }]);
  });
});
