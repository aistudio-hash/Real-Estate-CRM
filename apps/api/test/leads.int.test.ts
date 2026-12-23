import { afterAll, describe, expect, it } from 'vitest';
import { admin, call, cleanLeads, IDS, leadInput } from './support/local';

afterAll(cleanLeads);

describe('leads: list, read, create, edit', () => {
  it('creates a lead with a Devanagari name and reads it back unchanged', async () => {
    const r = await call('exec1.a', 'POST', '/leads', leadInput({ customerName: 'रोहन शर्मा', phone: '98765 43210', ownerId: IDS.exec1A }));
    expect(r.status).toBe(201);
    expect(r.json.data).toMatchObject({ customerName: 'रोहन शर्मा', stage: 'acquisition', qualification: 'new', phoneMasked: '+91 98•• ••3210', phone: '+919876543210' });
    expect(r.json.data.requirements).toMatchObject({ propertyType: '3 BHK', budgetMin: 9000000, budgetMax: 12000000 });
    const back = await call('exec1.a', 'GET', `/leads/${r.json.data.id}`);
    expect(back.json.data.customerName).toBe('रोहन शर्मा');
  });

  it('answers a made-up project id with "Pick a project", not a server error', async () => {
    const r = await call('exec1.a', 'POST', '/leads', leadInput({ phone: '91234 00001', projectId: 'p1' }));
    expect(r.status).toBe(422);
    expect(r.json.error).toMatchObject({ field: 'projectId' });
  });

  it('keeps "language not known yet" empty, for a new lead and after an edit', async () => {
    const { phone, ...edit } = leadInput({ ownerId: IDS.exec1A, language: '' });
    const r = await call('exec1.a', 'POST', '/leads', { ...edit, phone });
    expect(r).toMatchObject({ status: 201, json: { data: { language: null } } });
    expect(await call('exec1.a', 'PATCH', `/leads/${r.json.data.id}`, edit)).toMatchObject({ status: 200, json: { data: { language: null } } });
  });

  it('settles a guessed project when a person saves the form', async () => {
    const { phone, ...edit } = leadInput({ ownerId: IDS.exec1A });
    const { data } = (await call('exec1.a', 'POST', '/leads', { ...edit, phone })).json;
    await admin.from('leads').update({ requirements: { projectGuess: data.projectId, location: 'Panvel' } }).eq('id', data.id);
    const saved = await call('exec1.a', 'PATCH', `/leads/${data.id}`, edit);
    expect(saved.json.data.requirements).toMatchObject({ location: 'Panvel', propertyType: '3 BHK' });
    expect(saved.json.data.requirements).not.toHaveProperty('projectGuess');
  });

  it('warns about the same number typed differently, and saves it when asked to', async () => {
    const r = await call('exec2.a', 'POST', '/leads', leadInput({ phone: '+91-98765-43210' }));
    expect(r.status).toBe(409);
    expect(r.json.error).toMatchObject({ code: 'DUPLICATE', field: 'phone' });
    expect(r.json.error?.message).toMatch(/^This number may belong to रोहन शर्मा\.$/);
    const anyway = await call('exec2.a', 'POST', '/leads?allowDuplicate=1', leadInput({ phone: '+91-98765-43210' }));
    expect(anyway.status).toBe(201);
  });

  it('saves one lead when the same one is sent three times in one moment', async () => {
    const input = leadInput({ ownerId: IDS.exec1A });
    const answers = await Promise.all([1, 2, 3].map(() => call('exec1.a', 'POST', '/leads', input)));
    expect(answers.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('rejects an invalid phone with the form message on the phone field', async () => {
    const r = await call('exec1.a', 'POST', '/leads', leadInput({ phone: '12345' }));
    expect(r.status).toBe(422);
    expect(r.json.error).toMatchObject({ field: 'phone', message: 'Enter a 10-digit Indian mobile, or the number with its country code, like +44 7700 900123' });
  });

  it('does not let an executive add a lead for a colleague', async () => {
    const r = await call('exec1.a', 'POST', '/leads', leadInput({ ownerId: IDS.exec2A }));
    expect(r.status).toBe(422);
    expect(r.json.error?.field).toBe('ownerId');
  });

  it('answers 404 for another business’s lead, for reads and edits', async () => {
    const created = await call('exec1.a', 'POST', '/leads', leadInput({ ownerId: IDS.exec1A }));
    const id = created.json.data.id;
    expect((await call('exec.b', 'GET', `/leads/${id}`)).status).toBe(404);
    expect((await call('exec.b', 'PATCH', `/leads/${id}`, leadInput())).status).toBe(404);
  });

  it('lets a manager but not another executive edit an executive’s lead', async () => {
    const created = await call('exec2.a', 'POST', '/leads', leadInput({ ownerId: IDS.exec2A }));
    const id = created.json.data.id;
    const { phone: _p, ...edit } = leadInput({ customerName: 'Test Renamed', ownerId: IDS.exec2A });
    expect((await call('exec1.a', 'PATCH', `/leads/${id}`, edit)).status).toBe(404);
    const byManager = await call('manager.a', 'PATCH', `/leads/${id}`, edit);
    expect(byManager.status).toBe(200);
    expect(byManager.json.data.customerName).toBe('Test Renamed');
  });

  it('finds a lead by its phone number, also when a colleague owns it and the number is masked', async () => {
    const { id } = (await call('exec1.a', 'POST', '/leads', leadInput({ phone: '91234 56780', ownerId: IDS.exec1A }))).json.data;
    const found = async (who: string, search: string) =>
      (await call(who as 'exec1.a', 'GET', `/leads?search=${encodeURIComponent(search)}`)).json.data.map((l: { id: string }) => l.id);
    for (const who of ['exec1.a', 'manager.a']) for (const search of ['9123456780', '+91 91234 56780', '6780'])
      expect(await found(who, search), `${who}: ${search}`).toContain(id);
    expect(await found('manager.a', '9123456781')).not.toContain(id);
  });

  it('filters the list by stage and by name', async () => {
    await call('exec1.a', 'POST', '/leads', leadInput({ customerName: 'Test Findable Kumar', ownerId: IDS.exec1A }));
    const byName = await call('exec1.a', 'GET', '/leads?search=findable');
    expect(byName.json.data.map((l: { customerName: string }) => l.customerName)).toEqual(['Test Findable Kumar']);
    const byStage = await call('manager.a', 'GET', '/leads?stage=booking');
    expect(byStage.json.data.every((l: { stage: string }) => l.stage === 'booking')).toBe(true);
  });
});
