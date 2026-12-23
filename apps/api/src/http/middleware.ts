import type { MiddlewareHandler } from 'hono';
import { ApiError } from './errors';

/** One JSON line per request, carrying the request id that also appears in error reports. */
export const accessLog: MiddlewareHandler = async (c, next) => {
  const start = Date.now();
  await next();
  const caller = c.get('caller' as never) as { userId?: string } | undefined;
  console.log(JSON.stringify({
    level: c.res.status >= 500 ? 'error' : 'info', method: c.req.method, path: c.req.path, status: c.res.status,
    ms: Date.now() - start, requestId: c.get('requestId' as never), userId: caller?.userId,
  }));
};

/** Flood guard before any sign-in work. */
// shortcut: per instance only, per-user limits in Postgres come in plan 6
export function ipRateLimit(perMinute = 600): MiddlewareHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return async (c, next) => {
    // Cloudflare's header counts only on a request that came through Cloudflare: anywhere else the caller can make it up.
    const viaCloudflare = (c.req.raw as { cf?: object }).cf;
    const ip = (viaCloudflare && c.req.header('CF-Connecting-IP')) || (c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() ?? 'local');
    const now = Date.now();
    let bucket = hits.get(ip);
    if (!bucket || bucket.resetAt <= now) { bucket = { count: 0, resetAt: now + 60_000 }; hits.set(ip, bucket); }
    if (++bucket.count > perMinute) {
      c.header('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      throw new ApiError(429, 'RATE_LIMITED', 'Too many requests. Please wait a moment and try again.');
    }
    await next();
  };
}
