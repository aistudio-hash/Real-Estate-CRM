import { describe, expect, it } from 'vitest';
import { stepConversion, toCSV } from './reports';
import { businessSettingsSchema } from './schemas';
import { createMockRepositories } from './repositories';
import { businessSettings } from './mock/workspace';

describe('reports', () => {
  it('works out each stage against the one before', () => {
    const steps = stepConversion({ acquisition: 100, awareness: 80, qualification: 40, sales_conversation: 20, site_visit: 10, negotiation: 5, booking: 2 });
    expect(steps.map((s) => s.pct)).toEqual([100, 80, 50, 50, 50, 50, 40]);
  });
  it('writes safe CSV', () => {
    expect(toCSV([{ a: 'x, y', b: '=SUM(A1)', c: 3 }])).toBe('a,b,c\r\n"x, y",\'=SUM(A1),3');
  });
  it('keeps the report trend in line with the funnel', async () => {
    const r = await createMockRepositories({ latency: 0 }).reports.get('12m');
    expect(r.trend).toHaveLength(12);
    expect(Math.abs(r.trend.reduce((a, t) => a + t.leads, 0) - r.funnel.acquisition)).toBeLessThanOrEqual(12);
  });
});

describe('team and settings', () => {
  it('refuses a duplicate invite', async () => {
    const repo = createMockRepositories({ latency: 0 });
    await expect(repo.workspace.invite({ name: 'Neha', email: 'NEHA@sahyadri.demo', role: 'sales_executive' })).rejects.toThrow(/already on the team/);
    const u = await repo.workspace.invite({ name: 'Omkar Jadhav', email: 'omkar@sahyadri.demo', role: 'sales_manager' });
    expect(u.status).toBe('invited');
    expect((await repo.workspace.team()).members.some((m) => m.id === u.id)).toBe(true);
  });
  it('saves without a GSTIN or a support number, and still checks one that is filled in', async () => {
    const saved = await createMockRepositories({ latency: 0 }).workspace.saveSettings({ ...businessSettings, displayName: 'New name', gstin: ' ', supportPhone: ' ' });
    expect(saved).toMatchObject({ displayName: 'New name', gstin: '', supportPhone: '' });
    const problem = (patch: object) => businessSettingsSchema.safeParse({ ...businessSettings, ...patch }).error?.issues.map((i) => [i.path[0], i.message]);
    expect(problem({ gstin: '27ABC' })).toEqual([['gstin', 'GSTIN has 15 characters, like 27ABCDE1234F1Z5']]);
    expect(problem({ supportPhone: '12345' })).toEqual([['supportPhone', 'Enter a 10-digit Indian mobile number']]);
  });
  it('checks GSTIN and quiet hours', () => {
    expect(businessSettingsSchema.safeParse(businessSettings).success).toBe(true);
    expect(businessSettingsSchema.safeParse({ ...businessSettings, gstin: '27ABC' }).success).toBe(false);
    expect(businessSettingsSchema.safeParse({ ...businessSettings, quietStart: '22:00' }).success).toBe(false);
  });
});
