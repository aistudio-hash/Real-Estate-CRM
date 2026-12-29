import { afterAll, describe, expect, it } from 'vitest';
import { admin, call, cleanLeads, IDS, leadInput } from './support/local';

afterAll(async () => { await admin.from('site_visits').delete().neq('id', '00000000-0000-0000-0000-000000000000'); await cleanLeads(); });
const create = async (as: string, over: Record<string, unknown> = {}) => (await call(as, 'POST', '/leads', leadInput(over))).json.data.id as string;
const tomorrow = new Date(Date.now() + 5.5 * 3_600_000 + 86_400_000).toISOString().slice(0, 10); // India date, plus one day
const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10); 

describe('site visits (real data, no reminders sent)', () => {
  it('books, confirms and records a visit; the lead moves on and its history says so', async () => {
    const leadId = await create('exec1.a', { ownerId: IDS.exec1A });
    const booked = await call('exec1.a', 'POST', '/site-visits', { leadId, projectId: IDS.projectA, date: tomorrow, time: '11:00' });
    expect(booked.status).toBe(201);
    expect(booked.json.data).toMatchObject({ leadId, status: 'scheduled', ownerId: IDS.exec1A, bookedVia: 'Executive', customerName: 'Test Lead' });
    const again = await call('exec1.a', 'POST', '/site-visits', { leadId, projectId: IDS.projectA, date: tomorrow, time: '12:00' });
    expect(again.status).toBe(422);
    expect(again.json.error).toMatchObject({ field: 'leadId' });

    const id = booked.json.data.id as string;
    expect((await call('exec1.a', 'POST', `/site-visits/${id}/status`, { status: 'confirmed' })).json.data.status).toBe('confirmed');
    const done = await call('exec1.a', 'POST', `/site-visits/${id}/outcome`, { interest: 'warm', note: 'Liked the view', nextStep: 'Share floor plan' });
    expect(done.json.data).toMatchObject({ status: 'completed', outcome: { interest: 'warm', note: 'Liked the view', nextStep: 'Share floor plan' } });

    const lead = (await call('exec1.a', 'GET', `/leads/${leadId}`)).json.data;
    expect(lead).toMatchObject({ stage: 'site_visit', nextStep: 'Share floor plan' });
    expect((await call('exec1.a', 'GET', '/site-visits')).json.data.map((v: { id: string }) => v.id)).toContain(id);
  });

  it('does not name a colleague’s customer to the person who only shows them around', async () => {
    const leadId = await create('manager.a', { ownerId: IDS.exec1A });
    const { json } = await call('manager.a', 'POST', '/site-visits', { leadId, projectId: IDS.projectA, date: tomorrow, time: '16:00', ownerId: IDS.exec2A });
    const seen = (await call('exec2.a', 'GET', '/site-visits')).json.data.find((v: { id: string }) => v.id === json.data.id);
    expect(seen).toMatchObject({ leadId });
    expect(seen).not.toHaveProperty('customerName');
  });

  it('keeps visits inside their business and refuses past dates', async () => {
    const leadId = await create('manager.a');
    const past = await call('manager.a', 'POST', '/site-visits', { leadId, projectId: IDS.projectA, date: '2020-01-01', time: '11:00' });
    expect(past.status).toBe(422);
    const booked = await call('manager.a', 'POST', '/site-visits', { leadId, projectId: IDS.projectA, date: tomorrow, time: '15:00' });
    expect(booked.status).toBe(201);
    expect((await call('exec.b', 'GET', '/site-visits')).json.data.map((v: { id: string }) => v.id)).not.toContain(booked.json.data.id);
    expect((await call('exec.b', 'POST', `/site-visits/${booked.json.data.id}/status`, { status: 'cancelled' })).status).toBe(404);
    const home = (await call('manager.a', 'GET', '/dashboard')).json.data.summary;
    expect(home.siteVisits).toBeGreaterThanOrEqual(tomorrow.slice(0, 7) === today.slice(0, 7) ? 1 : 0); // tomorrow may be next month
  });

  it('answers a date that does not exist, or ten years away, on the date field', async () => {
    const leadId = await create('exec1.a', { ownerId: IDS.exec1A });
    const book = (date: string) => call('exec1.a', 'POST', '/site-visits', { leadId, projectId: IDS.projectA, date, time: '11:00' });
    expect(await book(`${Number(today.slice(0, 4)) + 1}-02-31`)).toMatchObject({ status: 422, json: { error: { field: 'date', message: 'Pick a date' } } });
    expect(await book(`${Number(today.slice(0, 4)) + 10}-03-01`)).toMatchObject({ status: 422, json: { error: { field: 'date', message: 'Pick a date within the next year' } } });
    expect(await call('exec1.a', 'POST', `/leads/${leadId}/tasks`, { title: 'Call back', due: '2026-02-31' })).toMatchObject({ status: 422, json: { error: { field: 'due' } } });
  });

  it('refuses a 3rd visit in the same hour of a project', async () => {
    const date = new Date(Date.now() + 5.5 * 3_600_000 + 3 * 86_400_000).toISOString().slice(0, 10); // 3 days ahead: its own hour
    const book = async (time: string) => call('manager.a', 'POST', '/site-visits', { leadId: await create('manager.a'), projectId: IDS.projectA, date, time });
    expect((await book('17:00')).status).toBe(201);
    expect((await book('17:30')).status).toBe(201);
    const full = await book('17:45');
    expect(full.status).toBe(409);
    expect(full.json.error).toMatchObject({ code: 'SLOT_FULL', field: 'time' });
  });

  it('warns before one person is at two projects in the same hour, and books it when the team says so', async () => {
    const date = new Date(Date.now() + 5.5 * 3_600_000 + 9 * 86_400_000).toISOString().slice(0, 10);
    const { data: other } = await admin.from('projects').insert({ business_id: IDS.businessA, name: 'Test Clash Towers' }).select('id').single();
    try {
      const book = async (body: object) => call('manager.a', 'POST', '/site-visits', { leadId: await create('manager.a', { ownerId: IDS.exec1A }), projectId: IDS.projectA, date, time: '11:00', ...body });
      expect((await book({})).status).toBe(201);
      const clash = await book({ projectId: other!.id, time: '11:30' });
      expect(clash).toMatchObject({ status: 409, json: { error: { code: 'HOST_BUSY' } } });
      expect(clash.json.error?.message).toMatch(/already has a visit at .+, 11 AM/);
      expect((await book({ projectId: other!.id, time: '11:30', ownerId: IDS.exec2A })).status).toBe(201);
      expect((await book({ projectId: other!.id, time: '11:30', anyway: true })).status).toBe(201);
    } finally {
      await admin.from('site_visits').delete().eq('project_id', other!.id);
      await admin.from('projects').delete().eq('id', other!.id);
    }
  });

  it('two customers pressing "book" together for one salesperson at two projects: one gets it', async () => {
    const { data: other } = await admin.from('projects').insert({ business_id: IDS.businessA, name: 'Test Race Towers' }).select('id').single();
    try {
      const day = new Date(Date.now() + 5.5 * 3_600_000 + 11 * 86_400_000).toISOString().slice(0, 10);
      const at = new Date(`${day}T14:00:00+05:30`).toISOString();
      const leads = [await create('manager.a', { ownerId: IDS.exec2A }), await create('manager.a', { ownerId: IDS.exec2A, projectId: other!.id })];
      const tried = await Promise.all(leads.map((leadId, n) => call('manager.a', 'POST', '/site-visits', { leadId, projectId: n ? other!.id : IDS.projectA, date: day, time: '14:00' })));
      expect(tried.map((t) => t.status).sort()).toEqual([201, 409]);
      const { data: held } = await admin.from('site_visits').select('id').eq('owner_id', IDS.exec2A).eq('at', at);
      expect(held).toHaveLength(1);
    } finally {
      await admin.from('site_visits').delete().eq('project_id', other!.id);
      await admin.from('leads').delete().eq('project_id', other!.id);
      await admin.from('projects').delete().eq('id', other!.id);
    }
  });
});
