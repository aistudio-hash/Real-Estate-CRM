import { describe, expect, it } from 'vitest';
import { coverOf } from './ProjectCover';

describe('coverOf', () => {
  it('gives a project without its own photo the same representative photo every time', () => {
    expect(coverOf('some-new-project')).toBe(coverOf('some-new-project'));
    expect(coverOf('some-new-project')).toBeTruthy();
  });
});
