import { describe, expect, it } from 'vitest';
import { businessFrom, emptyAnswers, linesOf, ONBOARDING, onboardingSaveSchema, reminderText, setupTasks, tally, withoutRow } from './onboarding';

const section = (id: string) => ONBOARDING.find((s) => s.id === id)!;

describe('onboarding answers', () => {
  it('counts needed answers, "later" and wrong ones, also inside projects', () => {
    const a = emptyAnswers();
    expect(tally(a, section('team'))).toMatchObject({ all: 1, missing: 1 });
    a.ids['team.p'] = [1, 4];
    Object.assign(a.v, { 'team.p.1.n': 'Asha', 'team.p.1.m': '98200 00001', 'team.p.1.e': 'not-an-email' });
    a.later['team.p.1.r'] = true;
    expect(tally(a, section('team'))).toEqual({ all: 8, ok: 2, missing: 5, later: 1, percent: 25 });
    expect(linesOf(a, section('team')).map((l) => l.group)).toContain('Person 2');
    // An optional answer counts only while it is wrong.
    a.v['biz.gst'] = 'x'; const wrong = tally(a, section('biz')).missing;
    a.v['biz.gst'] = '27ABCDE1234F1Z5'; expect(tally(a, section('biz')).missing).toBe(wrong - 1);
  });

  it('takes a project out with its flats and its site, and leaves project 10 alone', () => {
    const a = emptyAnswers();
    a.ids = { 'proj.p': [1, 10], 'proj.p.1.ft': [1] };
    a.v = { 'proj.p.1.n': 'A', 'proj.p.1.ft.1.t': '2 BHK', 'sell.site.1.w': 'Ravi', 'proj.p.10.n': 'B', 'sell.site.10.w': 'Mina' };
    expect(withoutRow(a, 'proj.p', '1')).toEqual({ v: { 'proj.p.10.n': 'B', 'sell.site.10.w': 'Mina' }, later: {}, ids: { 'proj.p': [10] } });
  });

  it('writes the reminder and maps what the FMS can store', () => {
    const a = emptyAnswers();
    Object.assign(a.v, { 'biz.name': ' Asha Homes ', 'biz.dc': 'Meera', 'biz.phone': '022 2555 0100', 'biz.gst': 'bad', 'biz.open': '20:00', 'biz.close': '09:00', 'sell.max': '5' });
    const text = reminderText(a, 'https://x.test/client-onboarding#1');
    expect(text).toMatch(/^Hello Meera,/); expect(text).toContain('- Registered company name'); expect(text).toContain('#1'); expect(text).not.toContain('- Business name');
    expect(businessFrom(a)).toMatchObject({ name: 'Asha Homes', supportPhone: '', gstin: '', officeStart: '10:00', officeEnd: '19:00', maxOpenLeads: 50, rule: 'manual' });
  });

  it('accepts only known shapes from the open internet', () => {
    const ok = (answers: unknown) => onboardingSaveSchema.safeParse({ answers }).success;
    expect(ok(emptyAnswers())).toBe(true);
    expect(ok({ v: { '__proto__x': 'a' }, later: {}, ids: {} })).toBe(false);
    expect(ok({ v: { 'biz.name': 'a'.repeat(5001) }, later: {}, ids: {} })).toBe(false);
    expect(ok({ v: { 'src.old': [{ f: '../../x.csv', n: 'x' }] }, later: {}, ids: {} })).toBe(false);
  });
});

describe('set-up tasks from a form', () => {
  it('makes one task per part that needs work, and one with everything still missing', () => {
    const a = emptyAnswers();
    a.ids['proj.p'] = [1, 2]; a.later['proj.p.1.rera'] = true;
    Object.assign(a.v, { 'proj.p.1.n': 'A', 'proj.p.2.n': 'B', 'src.s.s0.u': 'No', 'ai.on': 'No' });
    const titles = setupTasks(a).map((t) => t.title);
    expect(titles).toEqual(['Get the missing answers from the client', 'Add the projects with their photos and prices', 'Test everything with the client and go live']);
    expect(setupTasks(a)[0]!.details).toContain('- Your projects: A: RERA number');
    a.v['src.s.s0.u'] = 'Yes';
    expect(setupTasks(a).map((t) => t.title)).toContain('Connect the lead sources');
  });
  it('stays inside what a task can hold, however much is missing', () => {
    const a = emptyAnswers();
    a.ids['team.p'] = Array.from({ length: 100 }, (_, i) => i + 1);
    for (const t of setupTasks(a)) { expect(t.details.length).toBeLessThanOrEqual(2_000); expect(t.title.length).toBeLessThanOrEqual(120); expect(t.day).toBeLessThanOrEqual(7); }
  });
});
