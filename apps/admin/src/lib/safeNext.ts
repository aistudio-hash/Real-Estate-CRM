const BASE = 'http://app.invalid';

/**
 * The ?next= path to return to after sign-in, or null. Parsed the way a browser would, so tricks like `/\evil.com`
 * or a tab inside `//` can't turn it into another site.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next?.startsWith('/')) return null;
  try {
    const u = new URL(next, BASE);
    return u.origin === BASE ? u.pathname + u.search + u.hash : null;
  } catch { return null; }
}
