import { describe, expect, it } from 'vitest';
import { businessFrom, emptyAnswers, linesOf, ONBOARDING, onboardingSaveSchema, reminderText, tally, withoutRow } from './onboarding';

const section = (id: string) => ONBOARDING.find((s) => s.id === id)!;

describe('onboarding answers', () => {
  it('counts needed answers, "later" and wrong ones, also inside projects', () => {
    const a = emptyAnswers();
    expect(tally(a, section('proj'))).toMatchObject({ all: 1, missing: 1 });
    a.ids['proj.p'] = [1, 4];
    Object.assign(a.v, { 'proj.p.1.n': 'Sample Heights', 'proj.p.1.kind': 'Resale property' });
    a.later['proj.p.1.price'] = true;
    expect(tally(a, section('proj'))).toEqual({ all: 8, ok: 2, missing: 5, later: 1, percent: 25 });
    const lines = linesOf(a, section('proj'));
    expect(lines.map((l) => l.group)).toContain('Project 2');
    expect(lines.filter((l) => l.label === 'RERA number').map((l) => l.key)).toEqual(['proj.p.4.rera']); // not asked for a resale property
    // An optional answer counts only while it is wrong.
    a.v['biz.gst'] = 'x'; const wrong = tally(a, section('biz')).missing;
    a.v['biz.gst'] = '27ABCDE1234F1Z5'; expect(tally(a, section('biz')).missing).toBe(wrong - 1);
  });

  it('takes a project out and leaves project 10 alone', () => {
    const a = emptyAnswers();
    a.ids = { 'proj.p': [1, 10] };
    a.v = { 'proj.p.1.n': 'A', 'proj.p.10.n': 'B' }; a.later = { 'proj.p.1.price': true };
    expect(withoutRow(a, 'proj.p', '1')).toEqual({ v: { 'proj.p.10.n': 'B' }, later: {}, ids: { 'proj.p': [10] } });
  });

  it('writes the reminder and maps what the FMS can store', () => {
    const a = emptyAnswers();
    Object.assign(a.v, { 'biz.name': ' Asha Homes ', 'biz.owner': 'Meera', 'biz.phone': '022 2555 0100', 'biz.gst': 'bad', 'work.lang': ['Marathi'] });
    const text = reminderText(a, 'https://x.test/client-onboarding#1');
    expect(text).toMatch(/^Hello Meera,/); expect(text).toContain('- WhatsApp Business number'); expect(text).toContain('#1'); expect(text).not.toContain('- Business name');
    expect(businessFrom(a)).toMatchObject({ name: 'Asha Homes', supportPhone: '', gstin: '', languages: ['Marathi'], rule: 'manual' });
  });

  it('accepts only known shapes from the open internet', () => {
    const ok = (answers: unknown) => onboardingSaveSchema.safeParse({ answers }).success;
    expect(ok(emptyAnswers())).toBe(true);
    expect(ok({ v: { '__proto__x': 'a' }, later: {}, ids: {} })).toBe(false);
    expect(ok({ v: { 'biz.name': 'a'.repeat(5001) }, later: {}, ids: {} })).toBe(false);
    expect(ok({ v: { 'proj.p.1.files': [{ f: '../../x.csv', n: 'x' }] }, later: {}, ids: {} })).toBe(false);
  });
});
