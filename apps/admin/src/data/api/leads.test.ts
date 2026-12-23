import { afterEach, describe, expect, it, vi } from 'vitest';
import { RepositoryError } from '../errors';
import { createApiClient } from './client';
import { createApiLeadRepository } from './leads';

const api = createApiClient('http://api.test/api/v1', async () => 'tok');
const repo = createApiLeadRepository(api);
const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
afterEach(() => vi.unstubAllGlobals());

const row = { id: 'L1', customerName: 'Rohan', phoneMasked: '+91 98•• ••3210', language: 'Hindi', projectId: 'p1', source: 'Walk-in', stage: 'booking',
  qualification: 'new', automation: 'not_enrolled', communication: 'none', ownerId: null, score: 40, requirements: {}, nextStep: 'First contact', createdAt: '2026-12-12' };

describe('API lead repository', () => {
  it('turns an error with a field into a RepositoryError on that field', async () => {
    vi.stubGlobal('fetch', reply(409, { success: false, error: { code: 'DUPLICATE', message: 'This number may belong to Rohan.', field: 'phone' } }));
    const err = await repo.create({ customerName: 'X', phone: '9876543210', language: 'Hindi', projectId: 'p1', source: 'Walk-in', ownerId: '' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RepositoryError);
    expect(err).toMatchObject({ message: 'This number may belong to Rohan.', field: 'phone' });
  });

  it('sends filters as query parameters with the token', async () => {
    const f = reply(200, { success: true, data: [] });
    vi.stubGlobal('fetch', f);
    await repo.list({ stage: 'booking' });
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/leads?stage=booking');
    expect((f.mock.calls[0][1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' });
  });

  it('says a call is live only while the newest AI call is being placed or is on', async () => {
    vi.stubGlobal('fetch', reply(200, { success: true, data: [{ status: 'placed' }, { status: 'completed' }] }));
    expect(await repo.callLive!('L1')).toBe(true);
    vi.stubGlobal('fetch', reply(200, { success: true, data: [{ status: 'completed' }, { status: 'placed' }] }));
    expect(await repo.callLive!('L1')).toBe(false);
    vi.stubGlobal('fetch', reply(200, { success: true, data: [] }));
    expect(await repo.callLive!('L1')).toBe(false);
    vi.stubGlobal('fetch', reply(200, { success: true, data: [{ status: 'waiting' }] })); // until the morning
    expect(await repo.callLive!('L1')).toBe(false);
  });

  it('shows the last activity time the way the timeline does', async () => {
    vi.stubGlobal('fetch', reply(200, { success: true, data: [{ ...row, lastActivity: new Date(Date.now() - 30_000).toISOString() }] }));
    const [lead] = await repo.list();
    expect(lead.lastActivity).toMatch(/^Today, \d{2}:\d{2}$/);
  });

  it('moves a stage without sending an actor (the server knows who is calling)', async () => {
    const f = reply(200, { success: true, data: { ...row, lastActivity: new Date().toISOString() } });
    vi.stubGlobal('fetch', f);
    await repo.moveStage('L1', 'booking', 'Someone');
    expect(f.mock.calls[0][0]).toBe('http://api.test/api/v1/leads/L1/stage');
    expect(JSON.parse((f.mock.calls[0][1] as RequestInit).body as string)).toEqual({ to: 'booking' });
  });
});
