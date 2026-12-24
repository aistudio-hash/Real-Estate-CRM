import { beforeEach, describe, expect, it, vi } from 'vitest';

const answer = vi.fn<(r: Request) => Promise<Response>>();
vi.mock('@fms/api/app', () => ({ createApp: () => ({ fetch: answer }) }));
vi.mock('@/server/supabase', () => ({ serverEnv: () => ({ url: 'http://db', anonKey: 'anon', allowedOrigins: [] }) }));

const { GET } = await import('../../app/calendar/[code]/route');
const tap = async (code: string) => {
  const r = await GET(new Request('http://app/calendar/x', { headers: { 'X-Forwarded-For': '1.2.3.4' } }), { params: Promise.resolve({ code }) });
  expect(r.status).toBe(302);
  return r.headers.get('Location');
};

describe('"Add to calendar" in the WhatsApp confirmation', () => {
  beforeEach(() => { answer.mockReset(); });

  it('goes straight to the calendar with the coming visit', async () => {
    answer.mockResolvedValue(Response.json({ success: true, data: { result: 'ok', visit: { calendar: 'https://calendar.google.com/calendar/render?x=1' } } }));
    expect(await tap('abc')).toBe('https://calendar.google.com/calendar/render?x=1');
    const asked = answer.mock.calls[0]![0];
    expect(await asked.json()).toEqual({ code: 'abc' });
    expect(asked.headers.get('X-Forwarded-For')).toBe('1.2.3.4');  // the limit per visitor still counts the visitor
  });

  it('opens the visit page when no visit is coming, the link is unknown or the check fails', async () => {
    answer.mockResolvedValue(Response.json({ success: true, data: { result: 'ok', visit: null } }));
    expect(await tap('abc')).toBe('/visit/abc');
    answer.mockResolvedValue(Response.json({ success: true, data: { result: 'unknown' } }));
    expect(await tap('/evil.example')).toBe('/visit/%2Fevil.example');
    answer.mockResolvedValue(Response.json({ success: false }, { status: 429 }));
    expect(await tap('abc')).toBe('/visit/abc');
    answer.mockRejectedValue(new Error('down'));
    expect(await tap('abc')).toBe('/visit/abc');
  });
});
