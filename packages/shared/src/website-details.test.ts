import { describe, expect, it } from 'vitest';
import { mergeChanges, missingForWebsite, projectFileSchema, websiteDetailsSchema, WEBSITE_CHECKS } from './website-details';

const full = { developer: 'A', description: 'B', address: 'C', mapUrl: 'https://maps.example/x', phone: '9812345670', whatsapp: '9812345670', rightsConfirmed: true };
const photo = (source: '' | 'real' = 'real') => ({ kind: 'photo' as const, source });

describe('website details', () => {
  it('may be saved empty and half done, but not with a wrong link or number', () => {
    expect(websiteDetailsSchema.parse({})).toMatchObject({ developer: '', reraPending: false });
    const wrong = (v: object) => websiteDetailsSchema.safeParse(v).error?.issues[0]?.path[0];
    expect(wrong({ mapUrl: 'javascript:alert(1)' })).toBe('mapUrl');
    expect(wrong({ mapUrl: 'https://maps.google.com' })).toBe('mapUrl');
    expect(wrong({ mapUrl: 'https://maps.app.goo.gl/AbC123' })).toBeUndefined();
    expect(wrong({ mapUrl: 'https://www.google.com/maps/place/Kharghar' })).toBeUndefined();
    expect(wrong({ phone: '12345' })).toBe('phone');
    expect(wrong({ description: 'x'.repeat(2001) })).toBe('description');
    expect(websiteDetailsSchema.parse({ unknown: 1 })).not.toHaveProperty('unknown');
  });

  it('says what is missing until everything is there', () => {
    expect(missingForWebsite({}, [])).toHaveLength(WEBSITE_CHECKS - 1); // with no photos there is none without a source
    const files = [{ kind: 'main_photo' as const, source: 'real' as const }, ...Array.from({ length: 5 }, () => photo()), { kind: 'rera_qr' as const, source: '' as const }];
    expect(missingForWebsite(full, files)).toEqual([]);
    expect(missingForWebsite({ ...full, reraPending: true }, files.slice(0, 6))).toEqual([]);
    expect(missingForWebsite(full, [...files, photo('')])).toEqual(['For each photo: real, computer picture or sample']);
  });

  it('keeps the first old and the last new value of a change, drops one that was changed back, and lists every file', () => {
    const a = mergeChanges([], [{ field: 'reraId', old: 'Applied', new: 'P1' }, { field: 'files', old: '', new: 'Added a.jpg' }]);
    expect(mergeChanges(a, [{ field: 'reraId', old: 'P1', new: 'P2' }, { field: 'files', old: '', new: 'Added b.jpg' }])).toEqual([
      { field: 'reraId', old: 'Applied', new: 'P2' }, { field: 'files', old: '', new: 'Added a.jpg' }, { field: 'files', old: '', new: 'Added b.jpg' }]);
    expect(mergeChanges(a.slice(0, 1), [{ field: 'reraId', old: 'P1', new: 'Applied' }])).toEqual([]);
  });

  it('takes pictures everywhere and PDFs only for plans and papers', () => {
    const ok = (kind: string, mimeType: string, sizeBytes = 1000) => projectFileSchema.safeParse({ kind, name: 'a', mimeType, sizeBytes }).success;
    expect([ok('photo', 'image/jpeg'), ok('brochure', 'application/pdf'), ok('video', 'video/quicktime')]).toEqual([true, true, true]);
    expect([ok('photo', 'video/mp4'), ok('video', 'image/png')]).toEqual([false, false]);
    expect([ok('photo', 'application/pdf'), ok('photo', 'image/heic'), ok('logo', 'image/svg+xml'), ok('photo', 'image/png', 51 * 1024 * 1024), ok('other', 'image/png')]).toEqual([false, false, false, false, false]);
  });
});
