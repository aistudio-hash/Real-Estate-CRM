import { afterAll, describe, expect, it } from 'vitest';
import { admin, call, cleanLeads, IDS, leadInput } from './support/local';

afterAll(cleanLeads);
const create = async (as: string, over: Record<string, unknown> = {}) => (await call(as, 'POST', '/leads', leadInput(over))).json.data.id as string;

describe('leads: actions', () => {
  it('lets exactly one of two executives claim the same unassigned lead', async () => {
    const id = await create('manager.a');
    const [a, b] = await Promise.all([call('exec1.a', 'POST', `/leads/${id}/claim`), call('exec2.a', 'POST', `/leads/${id}/claim`)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.json.error).toMatchObject({ code: 'ALREADY_TAKEN', message: 'This lead was just taken by someone else' });
    const winner = a.status === 200 ? IDS.exec1A : IDS.exec2A;
    const { data } = await admin.from('leads').select('owner_id').eq('id', id).single();
    expect(data?.owner_id).toBe(winner);
  });

  it('writes a stage event with the mover’s name', async () => {
    const id = await create('exec1.a', { ownerId: IDS.exec1A });
    const moved = await call('exec1.a', 'POST', `/leads/${id}/stage`, { to: 'awareness' });
    expect(moved.status).toBe(200);
    expect(moved.json.data.stage).toBe('awareness');
    const tl = await call('exec1.a', 'GET', `/leads/${id}/timeline`);
    expect(tl.json.data[0]).toMatchObject({ kind: 'stage', actor: 'Arjun Mehta', title: 'Moved to Contacted', meta: { from: 'acquisition', to: 'awareness' } });
  });

  it('lets a manager assign leads and refuses an executive', async () => {
    const id = await create('manager.a');
    expect((await call('exec1.a', 'POST', '/leads/assign', { ids: [id], ownerId: IDS.exec1A })).status).toBe(403);
    const r = await call('manager.a', 'POST', '/leads/assign', { ids: [id], ownerId: IDS.exec2A });
    expect(r.status).toBe(200);
    expect(r.json.data[0].ownerId).toBe(IDS.exec2A);
  });

  it('removes a lead for its owner, and answers 404 to someone else', async () => {
    const id = await create('exec1.a', { ownerId: IDS.exec1A, phone: '9123456781' });
    expect((await call('exec2.a', 'DELETE', `/leads/${id}`)).status).toBe(404);
    const r = await call('exec1.a', 'DELETE', `/leads/${id}`);
    expect(r.status).toBe(200);
    expect((await call('exec1.a', 'GET', `/leads/${id}`)).status).toBe(404);
  });

  it('reveals a number to a manager and records it', async () => {
    const id = await create('exec1.a', { ownerId: IDS.exec1A, phone: '9123456780' });
    const r = await call('manager.a', 'POST', `/leads/${id}/phone`);
    expect(r.json.data).toEqual({ phone: '+919123456780' });
  });

  it('keeps Devanagari and Gujarati notes byte for byte, and limits their length', async () => {
    const id = await create('exec1.a', { ownerId: IDS.exec1A });
    const note = await call('exec1.a', 'POST', `/leads/${id}/notes`, { body: 'नमस्ते, શુભ સવાર' });
    expect(note.status).toBe(201);
    expect(note.json.data.body).toBe('नमस्ते, શુભ સવાર');
    const long = await call('exec1.a', 'POST', `/leads/${id}/notes`, { body: 'x'.repeat(1001) });
    expect(long.status).toBe(422);
    expect(long.json.error?.message).toBe('Keep notes under 1000 characters');
  });

  it('says plainly when a text holds a character that cannot be saved', async () => {
    const id = await create('exec1.a', { ownerId: IDS.exec1A });
    const broken = { status: 422, json: { error: { message: 'This text has a character that cannot be saved. Remove it and try again.' } } };
    expect(await call('exec1.a', 'POST', '/leads', leadInput({ customerName: 'Test \u0000 Broken' }))).toMatchObject(broken);
    expect(await call('exec1.a', 'POST', `/leads/${id}/notes`, { body: 'Called\u0000 him' })).toMatchObject(broken);
    expect(await call('exec1.a', 'POST', `/leads/${id}/tasks`, { title: 'Call\u0000 back', due: '2026-12-20' })).toMatchObject(broken);
    expect(await call('admin.a', 'POST', '/projects', { name: 'Test\u0000 Towers', status: 'selling', reraId: 'P1234567', possession: 'Jun 2029', locality: 'Ulwe', city: 'Navi Mumbai', pincode: '410206',
      unitTypes: [{ configuration: '1 BHK', carpetSqft: 450, priceLakh: 48.5, total: 20 }] })).toMatchObject(broken);
  });

  it('adds and toggles tasks, and hides other businesses’ tasks', async () => {
    const id = await create('exec1.a', { ownerId: IDS.exec1A });
    const t = await call('exec1.a', 'POST', `/leads/${id}/tasks`, { title: 'Call back after 6', due: '2026-12-20' });
    expect(t.status).toBe(201);
    const toggled = await call('exec1.a', 'POST', `/tasks/${t.json.data.id}/toggle`);
    expect(toggled.json.data.done).toBe(true);
    expect((await call('exec1.a', 'GET', `/leads/${id}/tasks`)).json.data).toHaveLength(1);
    expect((await call('exec.b', 'POST', `/tasks/${t.json.data.id}/toggle`)).status).toBe(404);
  });
});
