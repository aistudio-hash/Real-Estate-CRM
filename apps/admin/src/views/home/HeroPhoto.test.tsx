import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HeroPhoto } from './HeroPhoto';
import { HERO_PHOTOS, pickHero } from './heroPhotos';

const img = (c: HTMLElement) => c.querySelector('img')!;

describe('Home banner picture', () => {
  it('can pick every picture except the previous one', () => {
    for (const last of HERO_PHOTOS) {
      const n = HERO_PHOTOS.length - 1;
      const picked = Array.from({ length: n }, (_, i) => pickHero(HERO_PHOTOS, last.id, () => i / n).id);
      expect(new Set(picked)).toEqual(new Set(HERO_PHOTOS.filter((p) => p !== last).map((p) => p.id)));
    }
  });

  it('copes with a first visit, an unknown saved picture and a single picture', () => {
    expect(HERO_PHOTOS).toContain(pickHero(HERO_PHOTOS, null));
    expect(HERO_PHOTOS).toContain(pickHero(HERO_PHOTOS, 'removed-since'));
    expect(pickHero(HERO_PHOTOS.slice(0, 1), HERO_PHOTOS[0].id)).toBe(HERO_PHOTOS[0]);
  });

  it('never repeats on consecutive loads', () => {
    let last = '';
    for (let i = 0; i < 30; i++) {
      const { container, unmount } = render(<HeroPhoto />);
      const src = img(container).getAttribute('src')!;
      expect(src).not.toBe(last);
      last = src; unmount();
    }
  });

  it('fades in once loaded, and falls back when a picture fails', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const { container } = render(<HeroPhoto />);
    expect(img(container)).toHaveClass('opacity-0');
    fireEvent.error(img(container));
    expect(img(container)).toHaveAttribute('src', HERO_PHOTOS[0].src);
    fireEvent.load(img(container));
    expect(img(container)).toHaveClass('opacity-100');
    vi.restoreAllMocks();
  });
});
