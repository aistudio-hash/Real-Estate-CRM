import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';

// Server-only modules can't load in jsdom; tests that need server actions mock them.
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', async () => (await import('./router')).navigation);
// next/link needs the App Router context; a plain anchor that navigates the memory router is enough here.
vi.mock('next/link', async () => {
  const { memoryRouter } = await import('./router');
  const { forwardRef } = await import('react');
  return {
    default: forwardRef<HTMLAnchorElement, { href: string; replace?: boolean; children?: ReactNode }>(function Link({ href, replace, ...rest }, ref) {
      void replace; // the memory router has one entry, so replace and push are the same
      return createElement('a', { ref, href, onClick: (e: MouseEvent) => { e.preventDefault(); memoryRouter.go(href); }, ...rest });
    }),
  };
});

afterEach(() => { cleanup(); sessionStorage.clear(); localStorage.clear(); });
// jsdom lacks matchMedia and ResizeObserver, which the shell and Radix use.
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, onchange: null, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
// Nor IntersectionObserver (here everything counts as on screen) or video playback.
globalThis.IntersectionObserver ??= class {
  private seen: IntersectionObserverCallback;
  constructor(seen: IntersectionObserverCallback) { this.seen = seen; }
  observe(target: Element) { this.seen([{ target, isIntersecting: true, intersectionRatio: 1 } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
  unobserve() {} disconnect() {}
} as unknown as typeof IntersectionObserver;
HTMLMediaElement.prototype.play = () => Promise.resolve();
HTMLMediaElement.prototype.pause = () => {};
