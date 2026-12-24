import { afterAll, describe, expect, it } from 'vitest';
import { admin, call, cleanLeads, IDS, leadInput } from './support/local';

afterAll(cleanLeads);
const create = async (as: string, over: Record<string, unknown> = {}) => (await call(as, 'POST', '/leads', leadInput(over))).json.data.id as string;

describe('follow-up cycle (real data, nothing sent)', () => {
  it('gives every lead its place in the cycle', async () => {
    const id = await create('manager.a');
    const lead = (await call('manager.a', 'GET', `/leads/${id}`)).json.data;
    expect(lead.flow).toMatchObject({ stage: 'awareness' });
    expect(new Date(lead.flow.startedAt).getTime()).toBeGreaterThan(Date.now());
    expect(lead.flow.closedAt).toBeUndefined();
  });

  it('lets a manager run the check, moving and closing leads; refuses an executive', async () => {
    // The scheduled check runs at every full minute and would move these leads first: stay clear of it.
    const left = 60_000 - (Date.now() % 60_000);
    if (left < 3_000) await new Promise((done) => setTimeout(done, left + 1_000));
    const moved = await create('manager.a');
    await call('manager.a', 'POST', `/leads/${moved}/stage`, { to: 'qualification' });
    const silent = await create('manager.a', { ownerId: IDS.exec1A });
    await admin.from('leads').update({ qualification: 'not_qualified' }).eq('id', silent); // silence itself is pinned in followups.test.sql

    expect((await call('exec1.a', 'POST', '/flow/run')).status).toBe(403);
    const r = await call('manager.a', 'POST', '/flow/run');
    expect(r.status).toBe(200);
    expect(r.json.data.moved).toContainEqual({ id: moved, name: expect.any(String), to: 'conversation', reason: 'Now in conversation' });
    expect(r.json.data.closed).toContainEqual({ id: silent, name: expect.any(String), reason: 'Marked “Not a fit”' });

    const lead = (await call('exec1.a', 'GET', `/leads/${silent}`)).json.data;
    expect(lead.flow).toMatchObject({ stage: 'awareness', closedReason: 'Marked “Not a fit”' });
    const tl = (await call('exec1.a', 'GET', `/leads/${silent}/timeline`)).json.data;
    expect(tl[0]).toMatchObject({ actor: 'Follow-up cycle', title: 'Follow-ups: closed · Marked “Not a fit”' });
    expect(tl[0].meta).toBeUndefined(); // a real record, not a simulated message

    // Refused while "Not a fit"; once requalified the owner reopens it; a second reopen is refused because it is running again.
    expect((await call('exec1.a', 'POST', `/leads/${silent}/flow/reopen`)).json.error?.code).toBe('NOT_A_FIT');
    await admin.from('leads').update({ qualification: 'in_progress' }).eq('id', silent);
    const reopened = await call('exec1.a', 'POST', `/leads/${silent}/flow/reopen`);
    expect(reopened.status).toBe(200);
    expect(reopened.json.data.flow.closedAt).toBeUndefined();
    const again = await call('exec1.a', 'POST', `/leads/${silent}/flow/reopen`);
    expect(again.status).toBe(409);
    expect(again.json.error?.code).toBe('FLOW_RUNNING');
    expect((await call('exec.b', 'POST', `/leads/${silent}/flow/reopen`)).status).toBe(404);
  });
});
