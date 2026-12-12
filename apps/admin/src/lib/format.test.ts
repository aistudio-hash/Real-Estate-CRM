import { describe, expect, it } from 'vitest';
import { formatCount, formatINR, formatINRRange, formatWhen, initials } from './format';

describe('Indian formatting', () => {
  it('uses lakh and crore', () => {
    expect(formatINR(8_400_000)).toBe('₹84 L');
    expect(formatINR(11_800_000)).toBe('₹1.18 Cr');
    expect(formatCount(1234567)).toBe('12,34,567');
  });
  it('collapses ranges in the same unit', () => {
    expect(formatINRRange(10_500_000, 12_500_000)).toBe('₹1.05–1.25 Cr');
    expect(formatINRRange(7_200_000, 8_000_000)).toBe('₹72–80 L');
    expect(formatINRRange()).toBe('—');
  });
  it('makes initials', () => expect(initials('Rohan Deshmukh')).toBe('RD'));
});

describe('formatWhen (IST)', () => {
  const now = new Date('2026-12-11T10:00:00+05:30');
  it('says Today / Yesterday, else a short date', () => {
    expect(formatWhen('2026-12-11T09:12:00+05:30', now)).toBe('Today, 09:12');
    expect(formatWhen('2026-12-10T18:20:00+05:30', now)).toBe('Yesterday, 18:20');
    expect(formatWhen('2026-12-08T19:42:00+05:30', now)).toBe('8 Dec, 19:42');
  });
  it('uses the IST day even for UTC timestamps', () => {
    expect(formatWhen('2026-12-10T20:00:00Z', now)).toBe('Today, 01:30');
  });
});
