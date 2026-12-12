import { describe, expect, it } from 'vitest';
import { createMockRepositories } from './repositories';
import { agentConfig } from './mock/engagement';
import { agentSchema, automationSchema } from './schemas';

const fresh = () => createMockRepositories({ latency: 0 });

describe('inbox (simulated)', () => {
  it('sends a free-text reply inside the WhatsApp window, marked simulated', async () => {
    const r = fresh();
    const msg = await r.inbox.send('th1', { body: 'Yes — A-1504 has a park view.' });
    expect(msg).toMatchObject({ status: 'simulated', direction: 'out' });
    expect((await r.inbox.threads()).find((t) => t.id === 'th1')).toMatchObject({ status: 'waiting', unread: 0 });
  });
  it('after the 24-hour window, only approved templates can be sent', async () => {
    const r = fresh();
    await expect(r.inbox.send('th7', { body: 'Calling you now' })).rejects.toThrow(/24-hour/);
    await expect(r.inbox.send('th7', { body: '', templateId: 'tp6' })).rejects.toThrow(/approval/);
    await expect(r.inbox.send('th7', { body: '', templateId: 'tp3' })).resolves.toMatchObject({ template: 'Callback (Hindi)' });
  });
  it('rejects an empty reply and filters by view', async () => {
    const r = fresh();
    await expect(r.inbox.send('th1', { body: '   ' })).rejects.toMatchObject({ field: 'body' });
    expect((await r.inbox.threads({ view: 'unassigned' })).map((t) => t.id)).toEqual(['th4']);
    expect((await r.inbox.threads({ view: 'unread' })).every((t) => t.unread > 0)).toBe(true);
  });
});

describe('AI agent settings', () => {
  it('accepts the default configuration', () => expect(agentSchema.safeParse(agentConfig).success).toBe(true));
  it('requires an AI disclosure, sane hours and a default among the languages', () => {
    const bad = (patch: object) => agentSchema.safeParse({ ...agentConfig, ...patch }).success;
    expect(bad({ disclosure: 'This call may be recorded.' })).toBe(false);
    expect(bad({ hours: { ...agentConfig.hours, start: '07:00' } })).toBe(false);
    expect(bad({ hours: { ...agentConfig.hours, end: '09:30', start: '10:00' } })).toBe(false);
    expect(bad({ languages: ['English'], defaultLanguage: 'Hindi' })).toBe(false);
  });
});

describe('automation', () => {
  const base = { name: 'Test flow', trigger: 'lead_created' as const, steps: [{ id: 'a', kind: 'wait' as const, hours: 1 }] };
  it('rules: no check first, a wait between AI calls, stage needed for stage triggers', () => {
    expect(automationSchema.safeParse(base).success).toBe(true);
    expect(automationSchema.safeParse({ ...base, steps: [{ id: 'c', kind: 'condition', field: 'replied', ifFalse: 'stop' }] }).success).toBe(false);
    expect(automationSchema.safeParse({ ...base, steps: [{ id: '1', kind: 'ai_call', goal: 'Qualify budget' }, { id: '2', kind: 'ai_call', goal: 'Qualify again' }] }).success).toBe(false);
    expect(automationSchema.safeParse({ ...base, trigger: 'stage_changed' }).success).toBe(false);
  });
  it('won’t switch on a workflow that sends an unapproved template', async () => {
    const r = fresh();
    const a = await r.automations.get('a4');
    await r.automations.save('a4', { name: a!.name, trigger: 'stage_changed', triggerStage: 'negotiation', steps: [{ id: 's1', kind: 'whatsapp', templateId: 'tp6' }] });
    await expect(r.automations.setEnabled('a4', true)).rejects.toThrow(/approved/);
    await r.automations.save('a4', { name: a!.name, trigger: 'stage_changed', triggerStage: 'negotiation', steps: [{ id: 's1', kind: 'whatsapp', templateId: 'tp4' }] });
    await expect(r.automations.setEnabled('a4', true)).resolves.toMatchObject({ enabled: true });
  });
});
