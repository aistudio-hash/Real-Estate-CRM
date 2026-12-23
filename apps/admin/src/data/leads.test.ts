import { describe, expect, it } from 'vitest';
import { createMockRepositories } from './repositories';
import { leadSchema, type LeadInput } from './schemas';

const fresh = () => createMockRepositories({ latency: 0 });
const valid: LeadInput = { customerName: 'Farhan Qureshi', phone: '9123456789', email: '', language: 'Hindi', projectId: 'p1', source: 'Walk-in', ownerId: 'e2', propertyType: '2 BHK', budgetMinLakh: '80', budgetMaxLakh: '95', notes: '' };

describe('leadSchema', () => {
  it('accepts a valid lead and converts lakh to numbers', () => {
    const r = leadSchema.safeParse(valid);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.budgetMaxLakh).toBe(95);
  });
  it('rejects a maximum budget below the minimum, on the max field', () => {
    const r = leadSchema.safeParse({ ...valid, budgetMinLakh: '120', budgetMaxLakh: '90' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path).toEqual(['budgetMaxLakh']);
  });
  it('takes Indian mobiles with or without +91, and other countries only with their code', () => {
    expect(leadSchema.safeParse({ ...valid, phone: '5123456789' }).success).toBe(false);
    expect(leadSchema.safeParse({ ...valid, phone: '+44 7700 900123' }).success).toBe(true);
    expect(leadSchema.safeParse({ ...valid, phone: '+91 5123456789' }).success).toBe(false);
    expect(leadSchema.safeParse({ ...valid, phone: '+91 9123456789' }).success).toBe(true);
    expect(leadSchema.safeParse({ ...valid, phone: '91234 56789' }).success).toBe(true);
    expect(leadSchema.safeParse({ ...valid, phone: '+91-91234-56789' }).success).toBe(true);
  });
});

describe('leads repository', () => {
  it('flags a possible duplicate on the phone field, and saves when told to', async () => {
    const r = fresh();
    // Rohan Deshmukh is +91 98•• ••2140
    await expect(r.leads.create({ ...valid, phone: '9876502140' })).rejects.toMatchObject({ field: 'phone', message: expect.stringContaining('Rohan Deshmukh') });
    const saved = await r.leads.create({ ...valid, phone: '9876502140' }, { allowDuplicate: true });
    expect(saved).toMatchObject({ stage: 'acquisition', phoneMasked: '+91 98•• ••2140', requirements: { budgetMin: 8_000_000 } });
  });
  it('creates a lead with a timeline entry', async () => {
    const r = fresh();
    const l = await r.leads.create(valid);
    expect((await r.leads.list()).at(0)?.id).toBe(l.id);
    expect((await r.leads.timeline(l.id))[0]).toMatchObject({ kind: 'created' });
  });
  it('moves a stage and records from/to on the timeline', async () => {
    const r = fresh();
    const l = await r.leads.moveStage('L1', 'sales_conversation');
    expect(l.stage).toBe('sales_conversation');
    expect((await r.leads.timeline('L1'))[0]).toMatchObject({ kind: 'stage', meta: { from: 'qualification', to: 'sales_conversation' } });
  });
  it('does not let a “Not a fit” lead move past Qualifying', async () => {
    const r = fresh();
    const nf = (await r.leads.list({ qualification: 'not_qualified' }))[0];
    expect(nf).toBeDefined();
    await expect(r.leads.moveStage(nf.id, 'site_visit')).rejects.toThrow(/Not a fit/);
    await expect(r.leads.moveStage(nf.id, 'awareness')).resolves.toMatchObject({ stage: 'awareness' });
  });
  it('marks a lead Qualified or Not a fit, keeps the reason only while it is Not a fit, and logs each change once', async () => {
    const r = fresh();
    const mark = (value: 'qualified' | 'not_qualified' | 'in_progress', reason?: string) => r.leads.setQualification('L1', { value, reason });
    const titles = async () => (await r.leads.timeline('L1')).filter((e) => /^Marked|^Back to/.test(e.title)).map((e) => [e.title, e.body]);
    expect((await mark('not_qualified', '  Budget too low ')).requirements.closeReason).toBe('Budget too low');
    await mark('not_qualified', 'Wrong number');
    expect((await r.leads.get('L1'))).toMatchObject({ qualification: 'not_qualified', requirements: { closeReason: 'Budget too low' } });
    expect(await titles()).toEqual([['Marked Not a fit', 'Budget too low']]);
    expect((await mark('qualified', 'Wrong number')).requirements).not.toHaveProperty('closeReason');
    expect((await mark('in_progress')).qualification).toBe('in_progress');
    expect(await titles()).toEqual([['Back to in progress', undefined], ['Marked Qualified', undefined], ['Marked Not a fit', 'Budget too low']]);
    await expect(r.leads.setQualification('nobody', { value: 'qualified' })).rejects.toThrow('Lead not found');
    await expect(mark('not_qualified', 'x'.repeat(121))).rejects.toThrow('Keep the reason under 120 characters');
  });
  it('bulk-assigns leads and logs each one', async () => {
    const r = fresh();
    const changed = await r.leads.assign(['L1', 'L2'], 'e3');
    expect(changed.map((l) => l.ownerId)).toEqual(['e3', 'e3']);
    expect((await r.leads.timeline('L2'))[0]).toMatchObject({ kind: 'assignment', title: 'Assigned to Neha Gupta' });
    await expect(r.leads.assign(['L1'], 'nobody')).rejects.toThrow();
  });
  it('editing confirms provisional AI-heard budget', async () => {
    const r = fresh();
    expect((await r.leads.get('L1'))?.requirementsState?.budgetMax).toBe('provisional');
    const l = await r.leads.update('L1', { ...valid, customerName: 'Rohan Deshmukh', budgetMinLakh: '105', budgetMaxLakh: '120' });
    expect(l.requirementsState?.budgetMax).toBe('confirmed');
    expect(l.requirements.budgetMax).toBe(12_000_000);
  });
  it('adds notes and toggles tasks', async () => {
    const r = fresh();
    await expect(r.leads.addNote('L1', '   ')).rejects.toMatchObject({ field: 'body' });
    await r.leads.addNote('L1', 'Called, will visit Sunday');
    expect((await r.leads.timeline('L1'))[0].body).toBe('Called, will visit Sunday');
    const [t] = await r.leads.tasks('L1');
    expect((await r.leads.toggleTask(t.id)).done).toBe(!t.done);
  });
});
