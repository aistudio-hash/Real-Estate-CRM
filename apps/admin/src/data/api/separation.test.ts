import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotConnectedError } from '../errors';
import { createApiRepositories } from './index';
import { useSession } from '@/store/session';

vi.mock('@/server/auth-actions', () => ({}));
afterEach(() => { vi.unstubAllGlobals(); useSession.setState({ session: null }); });
const as = (role: 'super_admin' | 'business_admin') => useSession.setState({ session: { userId: 'u', name: 'U', email: 'u@x', role, businessId: role === 'super_admin' ? null : 'b1', issuedAt: '', simulated: false } });

const json = (body: unknown) => new Response(JSON.stringify({ success: true, data: body }), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('real-data mode never shows demo records', () => {
  const repos = createApiRepositories('/api/v1');
  const notConnected = ['inbox', 'calls', 'agent', 'automations', 'platform', 'websites', 'publicSite'] as const;

  it.each(notConnected)('%s says "not connected yet" instead of answering', async (key) => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const repo = repos[key] as unknown as Record<string, () => Promise<unknown>>;
    await expect(repo.anything()).rejects.toBeInstanceOf(NotConnectedError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('projects and the team come from the server, with nothing invented', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json([{ id: 'p1', name: 'Real Towers', startingPrice: 8500000, leads: 2 }]))
      .mockResolvedValueOnce(json([{ id: 'u1', name: 'Asha Rao', role: 'sales_executive', status: 'active' }, { id: 'u2', name: 'Gone', role: 'sales_executive', status: 'suspended' }]))
      .mockResolvedValueOnce(json({ members: [{ id: 'u1', name: 'Asha Rao', lastActive: null }], settings: { rule: 'manual', maxOpenLeads: 50 }, openLeads: { u1: 3 } }));
    vi.stubGlobal('fetch', fetch);
    expect(await repos.projects.list()).toEqual([{ id: 'p1', name: 'Real Towers', startingPrice: 8500000, leads: 2 }]);
    expect(String(fetch.mock.calls[0]![0])).toContain('/projects?detail=1');
    expect(await repos.team.list()).toEqual([{ id: 'u1', name: 'Asha Rao', initials: 'AR', role: 'sales_executive' }]);
    expect(await repos.workspace.team()).toMatchObject({ members: [{ id: 'u1', lastActive: 'never' }], openLeads: { u1: 3 } });
  });

  it('the follow-up check and reopen go to the server; nothing is sent', async () => {
    const fetch = vi.fn().mockImplementation(async () => json({ moved: [], closed: [{ id: 'l1', name: 'Asha', reason: 'Marked “Not a fit”' }] }));
    vi.stubGlobal('fetch', fetch);
    expect(await repos.flow.run()).toEqual({ moved: [], closed: [{ id: 'l1', name: 'Asha', reason: 'Marked “Not a fit”' }] });
    expect(String(fetch.mock.calls[0]![0])).toContain('/flow/run');
    expect(fetch.mock.calls[0]![1]).toMatchObject({ method: 'POST' });
    await repos.flow.reopen('l1');
    expect(String(fetch.mock.calls[1]![0])).toContain('/leads/l1/flow/reopen');
  });

  it('site visits come from the server and are booked there', async () => {
    const fetch = vi.fn().mockImplementation(async () => json([{ id: 'v1', leadId: 'l1', projectId: 'p1', at: '2026-12-13T05:30:00Z', ownerId: null, status: 'scheduled', bookedVia: 'Executive' }]));
    vi.stubGlobal('fetch', fetch);
    expect(await repos.siteVisits.list()).toHaveLength(1);
    await repos.siteVisits.schedule({ leadId: 'l1', projectId: 'p1', date: '2026-12-13', time: '11:00' });
    expect(String(fetch.mock.calls[1]![0])).toContain('/site-visits');
    expect(fetch.mock.calls[1]![1]).toMatchObject({ method: 'POST' });
    await repos.siteVisits.setStatus('v1', 'confirmed');
    expect(String(fetch.mock.calls[2]![0])).toContain('/site-visits/v1/status');
  });

  it('reports come from the server for the chosen period', async () => {
    const fetch = vi.fn().mockImplementation(async () => json({ range: '90d', funnel: {}, bookingValue: null, trend: [], sources: [], team: [] }));
    vi.stubGlobal('fetch', fetch);
    expect((await repos.reports.get('90d')).bookingValue).toBeNull();
    expect(String(fetch.mock.calls[0]![0])).toContain('/reports?range=90d');
  });

  it('an invite is queued on the server', async () => {
    const fetch = vi.fn().mockImplementation(async () => json({ id: 'i1', name: 'Neha', email: 'neha@example.com', role: 'sales_executive', status: 'invited', lastActive: null }));
    vi.stubGlobal('fetch', fetch);
    expect((await repos.workspace.invite({ name: 'Neha', email: 'neha@example.com', role: 'sales_executive' })).status).toBe('invited');
    expect(String(fetch.mock.calls[0]![0])).toContain('/workspace/invites');
  });

  it('Home asks the server once for its numbers and what needs attention', async () => {
    const fetch = vi.fn().mockImplementation(async () => json({ summary: { newLeads: 3 }, attention: [{ id: 't1', kind: 'task' }] }));
    vi.stubGlobal('fetch', fetch);
    const [s, a] = await Promise.all([repos.dashboard.summary(), repos.dashboard.attention()]);
    expect(s).toEqual({ newLeads: 3 });
    expect(a).toEqual([{ id: 't1', kind: 'task' }]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('lead sources come from the server, and a new source returns its secret once', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(json([{ id: 's1', name: '99acres', status: 'connected', leads30d: 2, lastLead: null }]))
      .mockResolvedValueOnce(json({ id: 's2', name: 'MagicBricks', secret: 'abc', address: '/api/v1/capture/s2' }));
    vi.stubGlobal('fetch', fetch);
    expect(await repos.sources.list()).toEqual([{ id: 's1', name: '99acres', status: 'connected', leads30d: 2, lastLead: 'No leads yet' }]);
    expect(await repos.sources.connect!({ name: 'MagicBricks' })).toMatchObject({ secret: 'abc' });
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({ name: 'MagicBricks' });
    fetch.mockResolvedValueOnce(json({ id: 's2', active: false }));
    await repos.sources.disconnect!('s2');
    expect(fetch.mock.calls[2]![0]).toContain('/sources/s2');
    expect(fetch.mock.calls[2]![1].method).toBe('DELETE');
  });

  it('sends a new project and team settings to the server as they are typed', async () => {
    const fetch = vi.fn().mockImplementation(async () => json({}));
    vi.stubGlobal('fetch', fetch);
    await repos.projects.create({ name: 'Real Towers' } as never, 'b1');
    await repos.workspace.saveTeamSettings({ rule: 'manual', maxOpenLeads: 40 });
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual({ name: 'Real Towers' });
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({ rule: 'manual', maxOpenLeads: 40 });
  });

  it('system health reads the real checks, with no demo message or AI minute numbers', async () => {
    as('business_admin');
    const fetch = vi.fn().mockResolvedValueOnce(json({
      services: [{ id: 'messaging', name: 'WhatsApp, SMS and e-mail', kind: 'Messaging', status: 'off', at: null, note: 'Arrives with messaging (backend phase 3)' }],
      incidents: [], captures: { created24h: 3, duplicates24h: 1, problems24h: 0 },
    }));
    vi.stubGlobal('fetch', fetch);
    const h = await repos.workspace.health();
    expect(String(fetch.mock.calls[0]![0])).toMatch(/\/workspace\/health$/);
    expect(h.services[0]).toMatchObject({ status: 'off', detail: 'Arrives with messaging (backend phase 3)' });
    expect(h.messages).toBeUndefined();
    expect(h.aiMinutes).toBeUndefined();
  });

  it('a business sees only its own business, by name', async () => {
    as('business_admin');
    const fetch = vi.fn().mockResolvedValueOnce(json({ id: 'b1', name: 'Real Builders', city: 'Pune', status: 'active' }));
    vi.stubGlobal('fetch', fetch);
    expect(await repos.businesses.list()).toMatchObject([{ id: 'b1', name: 'Real Builders' }]);
    expect(String(fetch.mock.calls[0]![0])).toMatch(/\/business$/);
  });

  it('businesses and people come from the server; integrations and settings say "not connected yet"', async () => {
    as('super_admin');
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(json([{ id: 'b1', name: 'Real Builders', status: 'active', leadsThisMonth: 3 }]))
      .mockResolvedValueOnce(json([{ id: 'u1', name: 'A', lastActive: null }])));
    expect(await repos.businesses.list()).toMatchObject([{ id: 'b1', name: 'Real Builders' }]);
    expect(await repos.platform.users()).toMatchObject([{ id: 'u1', lastActive: 'Never' }]);
    await expect(repos.platform.integrations()).rejects.toBeInstanceOf(NotConnectedError);
    await expect(repos.platform.settings()).rejects.toBeInstanceOf(NotConnectedError);
  });

  it('no real-data file imports the demo data', () => {
    const dir = __dirname;
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    for (const f of files) expect(readFileSync(join(dir, f), 'utf8'), f).not.toMatch(/data\/mock|\.\.\/mock/);
  });
});
