import { describe, expect, it } from 'vitest';
import { safeNext } from './safeNext';

describe('safeNext: only ever a path on this site', () => {
  it.each(['/leads', '/leads/L1?tab=notes', '/'])('keeps %s', (p) => expect(safeNext(p)).toBe(p));
  it.each([null, '', 'leads', '//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', 'https://evil.com/x', 'javascript:alert(1)'])(
    'refuses %j', (p) => { const r = safeNext(p); expect(r === null || (r.startsWith('/') && !r.startsWith('//') && !r.includes('\\'))).toBe(true); expect(r ?? '').not.toMatch(/evil/); });
});
