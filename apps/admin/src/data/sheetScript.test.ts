import { describe, expect, it } from 'vitest';
import { HEADERS } from './importFile';
import { sheetScript } from './sheetScript';

describe('sheetScript', () => {
  it('fills in this source’s address and secret and is valid JavaScript', () => {
    const s = sheetScript('Meta Ads', 'https://fms.example/api/v1/capture/abc', 'k"ey\\1');
    expect(s).toContain('const FMS_ADDRESS = "https://fms.example/api/v1/capture/abc";');
    expect(s).toContain('const FMS_SECRET = "k\\"ey\\\\1";');
    expect(s).toContain("headers: { Authorization: 'Bearer ' + FMS_SECRET }");
    expect(s).not.toContain('getScriptProperties');
    expect(() => new Function(s)).not.toThrow();
  });
  it('knows the same column names as the file import', () => {
    expect(new Function(`${sheetScript('Meta Ads', 'https://fms.example', 'k')}; return HEADERS;`)()).toEqual(HEADERS);
    expect(HEADERS.phone).toContain('mobile no');
  });
});
