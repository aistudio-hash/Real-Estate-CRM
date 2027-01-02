import { describe, expect, it } from 'vitest';
import { balanceOf, chargeSchema, lateStep, unpaid, type BillEntry } from './billing';

const entry = (id: string, kind: BillEntry['kind'], amount: number, on: string, due: string | null = null): BillEntry =>
  ({ id, businessId: 'b', kind, amount, on, due, credits: null, method: null, reference: '', note: '', by: '', cancelled: null });
const TODAY = '2026-12-30';

describe('what a client owes', () => {
  it('settles the oldest charge first and counts days from the oldest unpaid date', () => {
    const rows = [entry('nov', 'monthly_fee', 25_000, '2026-11-01', '2026-11-30'), entry('dec', 'monthly_fee', 25_000, '2026-12-01', '2026-12-20'), entry('p', 'payment', 37_500, '2026-12-05')];
    expect(Object.fromEntries(unpaid(rows))).toEqual({ nov: 0, dec: 12_500 });
    expect(balanceOf(rows, TODAY)).toEqual({ due: 12_500, overdue: 12_500, daysLate: 10, nextDue: null, advance: 0 });
  });
  it('is not late on the due date itself', () => {
    expect(balanceOf([entry('a', 'monthly_fee', 100, '2026-12-01', TODAY)], TODAY)).toMatchObject({ due: 100, overdue: 0, daysLate: 0, nextDue: TODAY });
    expect(balanceOf([entry('a', 'monthly_fee', 100, '2026-12-01', '2026-12-29')], TODAY)).toMatchObject({ overdue: 100, daysLate: 1 });
  });
  it('leaves out cancelled entries and shows money paid ahead', () => {
    const wrong = { ...entry('w', 'payment', 900, '2026-12-01'), cancelled: 'Wrong client' };
    expect(balanceOf([entry('a', 'other', 100, '2026-12-01', '2026-12-10'), wrong], TODAY).due).toBe(100);
    expect(balanceOf([entry('a', 'other', 100, '2026-12-01', '2026-12-10'), entry('p', 'payment', 150, '2026-12-02')], TODAY)).toMatchObject({ due: 0, advance: 50, daysLate: 0 });
  });
  it('a later due date never takes a payment away from the charge it settled', () => {
    const rows = [entry('nov', 'monthly_fee', 100, '2026-11-01', '2027-01-31'), entry('dec', 'monthly_fee', 100, '2026-12-01', '2026-12-31'), entry('p', 'payment', 50, '2026-12-05')];
    expect(Object.fromEntries(unpaid(rows))).toEqual({ nov: 50, dec: 100 });
  });
  it('only suggests a step', () => {
    expect([0, 1, 6, 21].map((d) => lateStep(d))).toEqual([null, expect.stringMatching(/Call/), expect.stringMatching(/last reminder/), expect.stringMatching(/Stop access/)]);
    expect(lateStep(21, false)).toMatch(/ask somebody with full access/); // a billing person has no such button
  });
  it('checks a charge', () => {
    const ok = { kind: 'monthly_fee', amount: 25_000, due: TODAY, credits: 0, note: '' };
    expect(chargeSchema.safeParse(ok).success).toBe(true);
    for (const bad of [{ amount: 0 }, { amount: 10.5 }, { due: '' }, { kind: 'recharge' }, { kind: 'other' }]) expect(chargeSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
  });
});
