import { describe, expect, it } from 'vitest';
import { maskPhone, phoneSearch, toE164 } from './phone';

describe('toE164', () => {
  it.each(['9876543210', '98765 43210', '+91-98765-43210', '+919876543210', '919876543210', '09876543210'])('normalises %s', (v) =>
    expect(toE164(v)).toBe('+919876543210'));
  it.each([['+1 (415) 555-0100', '+14155550100'], ['+44 7700 900123', '+447700900123'], ['00971 50 123 4567', '+971501234567']])(
    'keeps the country code of %s', (v, e) => expect(toE164(v)).toBe(e));
  it.each(['12345', '5876543210', '4155550100', '+915876543210', '+12345', '+0123456789', ''])('rejects %s', (v) => expect(toE164(v)).toBeNull());
});

describe('maskPhone', () => {
  it('keeps the first two and last four digits, as the prototype shows', () =>
    expect(maskPhone('+919876543210')).toBe('+91 98•• ••3210'));
  it.each([['+447700900123', '+44 •••• 0123'], ['+14155550100', '+1 •••• 0100'], ['+971501234567', '+971 •••• 4567']])(
    'keeps only the country code and last four digits of %s', (v, e) => expect(maskPhone(v)).toBe(e));
});

describe('phoneSearch', () => {
  it.each(['9876543210', '98765 43210', '+91 98765-43210'])('looks up the whole number %s in full and masked', (v) =>
    expect(phoneSearch(v)).toEqual({ whole: ['+919876543210', '+91 98•• ••3210'] }));
  it('matches part of a number by its digits', () => expect(phoneSearch(' 32-10 ')).toEqual({ part: '3210' }));
  it.each(['Rohan', '', '+', 'Tower 9', '9876543210A'])('leaves "%s" to the name search', (v) => expect(phoneSearch(v)).toBeNull());
});
