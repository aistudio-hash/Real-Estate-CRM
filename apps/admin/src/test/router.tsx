/**
 * A tiny in-memory stand-in for Next.js navigation in unit tests (jsdom has no Next router).
 * setup.ts mocks `next/navigation` with it; tests call `routes()` to render a page per path.
 */
import { useSyncExternalStore, type ReactNode } from 'react';

let url = new URL('http://test/');
let params: Record<string, string> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const memoryRouter = {
  go(href: string) { url = new URL(href, url); emit(); },
  back() { /* single-entry history in tests */ },
  reset(path = '/', p: Record<string, string> = {}) { url = new URL(path, 'http://test'); params = p; emit(); },
  get path() { return url.pathname; },
};

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
const useUrl = () => useSyncExternalStore(subscribe, () => url.href);

export const navigation = {
  useRouter: () => ({ push: memoryRouter.go, replace: memoryRouter.go, back: memoryRouter.back, refresh() {}, prefetch() {} }),
  usePathname: () => { useUrl(); return url.pathname; },
  useSearchParams: () => { useUrl(); return url.searchParams; },
  useParams: () => params,
  redirect: (href: string) => memoryRouter.go(href),
};

/** Renders the element for the current path; a stand-in for the App Router's file routes. */
export function Routes({ routes }: { routes: Record<string, ReactNode> }) {
  useUrl();
  return <>{routes[url.pathname] ?? null}</>;
}
