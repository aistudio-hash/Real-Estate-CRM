/**
 * The session lives in cookies, which the browser attaches to any request, even one started by another site.
 * So a write (POST, PATCH…) is accepted only when it comes from one of our own pages.
 */
export function isSameOrigin(req: Request, allowed: string[]): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
  const origin = req.headers.get('Origin');
  if (origin) return origin === new URL(req.url).origin || allowed.includes(origin);
  return req.headers.get('Sec-Fetch-Site') === 'same-origin';
}
