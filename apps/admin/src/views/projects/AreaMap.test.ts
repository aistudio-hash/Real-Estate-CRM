import { describe, expect, it } from 'vitest';
import type { ProjectDetail } from '@/data/types';
import { areasOf } from './AreaMap';

const p = (locality: string, leads: number, bookings: number, available: number) =>
  ({ locality, city: 'Navi Mumbai', leads, bookings, unitTypes: [{ total: 10, available }] }) as unknown as ProjectDetail;

describe('areasOf', () => {
  it('sums projects per locality, busiest first', () => {
    const a = areasOf([p('Ulwe', 5, 1, 3), p('Kharghar', 20, 2, 4), p('Ulwe', 30, 3, 6)]);
    expect(a.map((x) => [x.locality, x.projects, x.leads, x.bookings, x.available])).toEqual([['Ulwe', 2, 35, 4, 9], ['Kharghar', 1, 20, 2, 4]]);
  });
});
