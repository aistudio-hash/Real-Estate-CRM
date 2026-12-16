import { describe, expect, it } from 'vitest';
import { leads } from '@/data/mock/dataset';
import { HOT_SCORE, isHot } from './Showcase';

describe('isHot', () => {
  const base = leads[0];
  it('needs a score at or above the line', () => {
    expect(isHot({ ...base, score: HOT_SCORE, stage: 'qualification', qualification: 'in_progress' })).toBe(true);
    expect(isHot({ ...base, score: HOT_SCORE - 1, stage: 'qualification', qualification: 'in_progress' })).toBe(false);
  });
  it('leaves out booked and ruled-out leads', () => {
    expect(isHot({ ...base, score: 95, stage: 'booking', qualification: 'qualified' })).toBe(false);
    expect(isHot({ ...base, score: 95, stage: 'negotiation', qualification: 'not_qualified' })).toBe(false);
  });
});
