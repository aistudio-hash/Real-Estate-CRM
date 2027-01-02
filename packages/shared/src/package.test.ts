import { describe, expect, it } from 'vitest';
import { leftOf, monthEnd, priceOf, renewalOf, runningLow } from './billing';

describe('the package', () => {
  it('is used first, then the recharge; low means 80% used with nothing behind it', () => {
    expect(leftOf({ included: 1_000, used: 1_000, extra: 580 })).toBe(580);
    expect(leftOf({ included: 1_000, used: 1_200, extra: 0 })).toBe(0);
    expect(runningLow({ included: 10_000, used: 7_999, extra: 0 })).toBe(false);
    expect(runningLow({ included: 10_000, used: 8_000, extra: 0 })).toBe(true);
    expect(runningLow({ included: 10_000, used: 8_000, extra: 5_000 })).toBe(false);
    expect(runningLow({ included: 0, used: 0, extra: 0 })).toBe(false);
  });
  it('ends after its last day, and warns seven days before', () => {
    expect(renewalOf('2027-01-10', '2027-01-02')).toEqual({ state: 'active', days: 8 });
    expect(renewalOf('2027-01-10', '2027-01-03')).toEqual({ state: 'soon', days: 7 });
    expect(renewalOf('2027-01-10', '2027-01-10')).toEqual({ state: 'soon', days: 0 });
    expect(renewalOf('2027-01-10', '2027-01-11')).toEqual({ state: 'ended', days: 1 });
  });
  it('runs for a month, short months included', () => {
    expect(['2027-01-05', '2027-01-01', '2027-01-31', '2027-12-15'].map(monthEnd)).toEqual(['2027-02-04', '2027-01-31', '2027-02-28', '2028-01-14']);
  });
  it('never names a price that is not agreed', () => { expect([priceOf('calls', 500), priceOf('pages', 2), priceOf('messages', 1_000)]).toEqual([500, 10_000, null]); });
});
