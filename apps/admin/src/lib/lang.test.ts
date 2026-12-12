import { describe, expect, it } from 'vitest';
import { langOf } from './lang';

describe('langOf', () => {
  it('tags scripts', () => {
    expect(langOf('સવારે ૧૧ વાગ્યે')).toBe('gu');
    expect(langOf('हाँ, भेज दीजिए।', 'Hindi')).toBe('hi');
    expect(langOf('कृपया पाठवा', 'Marathi')).toBe('mr');
    expect(langOf('Hello')).toBeUndefined();
  });
});
