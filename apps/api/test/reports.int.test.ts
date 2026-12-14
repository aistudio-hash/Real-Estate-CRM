import { afterAll, describe, expect, it } from 'vitest';
import { call, cleanLeads, IDS, leadInput } from './support/local';

afterAll(cleanLeads);

describe('reports (real data)', () => {
  it('counts this business’s leads in the database, by step, source and person', async () => {
    await call('manager.a', 'POST', '/leads', leadInput({ source: '99acres', ownerId: IDS.exec1A }));
    const r = await call('manager.a', 'GET', '/reports?range=30d');
    expect(r.status).toBe(200);
    expect(r.json.data.range).toBe('30d');
    expect(r.json.data.funnel.acquisition).toBeGreaterThanOrEqual(1);
    expect(r.json.data.bookingValue).toBeNull();
    expect(r.json.data.sources.map((s: { name: string }) => s.name)).toContain('99acres');
    expect(r.json.data.team.find((t: { ownerId: string }) => t.ownerId === IDS.exec1A)).toMatchObject({ firstReplyMins: null });
  });

  it('gives an executive their own leads only, and refuses an unknown period', async () => {
    const mine = (await call('exec1.a', 'GET', '/reports?range=30d')).json.data;
    expect(mine.team).toHaveLength(1);
    expect((await call('exec1.a', 'GET', '/reports?range=5y')).status).toBe(422);
    const other = (await call('exec.b', 'GET', '/reports?range=30d')).json.data;
    expect(other.sources.map((s: { name: string }) => s.name)).not.toContain('99acres');
  });

  it('gives the Performance page per-person rows and neglected leads; an executive gets their own row', async () => {
    const r = await call('manager.a', 'GET', '/reports/performance?days=7');
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ rows: expect.any(Array), unmatched: expect.any(Array), attention: expect.any(Array) });
    expect(r.json.data.rows.map((x: { profileId: string }) => x.profileId)).toContain(IDS.exec1A);
    const mine = (await call('exec1.a', 'GET', '/reports/performance?days=30')).json.data;
    expect(mine.rows).toHaveLength(1);
    expect((await call('exec1.a', 'GET', '/reports/performance?days=5')).status).toBe(422);
  });
});
