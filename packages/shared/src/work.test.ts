import { describe, expect, it } from 'vitest';
import { byUrgency, isLate, workTaskSchema, type WorkTask } from './work';

const task = (id: string, due: string | null, priority: WorkTask['priority'] = 'normal'): WorkTask => ({ id, title: id, details: '', businessId: null, assigneeId: null, status: 'todo', priority, due, notes: [] });

describe('team tasks', () => {
  it('puts the most urgent first, tasks without a date last', () => {
    expect([task('none', null, 'high'), task('later', '2027-01-05'), task('low', '2027-01-02', 'low'), task('high', '2027-01-02', 'high')].sort(byUrgency).map((t) => t.id)).toEqual(['high', 'low', 'later', 'none']);
  });
  it('is late only after its date, and never once done', () => {
    expect(isLate({ due: '2026-12-30', status: 'doing' }, '2026-12-30')).toBe(false);
    expect(isLate({ due: '2026-12-29', status: 'doing' }, '2026-12-30')).toBe(true);
    expect(isLate({ due: '2026-12-29', status: 'done' }, '2026-12-30')).toBe(false);
  });
  it('needs a person before work starts', () => {
    const { id: _id, notes: _notes, ...t } = task('Fix form', null);
    expect(workTaskSchema.safeParse({ ...t, title: 'Fix the form' }).success).toBe(true);
    expect(workTaskSchema.safeParse({ ...t, title: 'Fix the form', status: 'doing' }).error?.issues[0].path).toEqual(['assigneeId']);
  });
});
