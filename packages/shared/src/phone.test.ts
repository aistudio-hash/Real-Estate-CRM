import { describe, expect, it } from 'vitest';
import { maskPhone, toE164 } from './phone';

describe('toE164', () => {
  it.each(['9876543210', '98765 43210', '+91-98765-43210', '+919876543210', '919876543210'])('normalises %s', (v) =>
    expect(toE164(v)).toBe('+919876543210'));
  it.each(['12345', '5876543210', '+14155550100', ''])('rejects %s', (v) => expect(toE164(v)).toBeNull());
});

describe('maskPhone', () => {
  it('keeps the first two and last four digits, as the prototype shows', () =>
    expect(maskPhone('+919876543210')).toBe('+91 98•• ••3210'));
});
