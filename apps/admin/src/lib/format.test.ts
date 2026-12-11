import { describe, expect, it } from 'vitest';
import { formatCount, formatINR, formatINRRange, initials } from './format';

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
