/**
 * The FMS API (Hono, apps/api) served by this Next.js app under /api/v1, so screens and API share one deployment and domain.
 * Requests from the screens carry the session cookie (httpOnly); it is refreshed here and passed on to the API as a
 * Bearer token, so the API itself is unchanged and still accepts Bearer tokens from anything else (tests, the Worker).
 */
import { createApp } from '@fms/api/app';
import type { Env } from '@fms/api/env';
import { isSameOrigin } from '@/server/csrf';
import { demoApi, isDemo } from '@/server/demo-api';
import { serverEnv, serverSupabase } from '@/server/supabase';

export const runtime = 'nodejs';
export const preferredRegion = 'bom1';
export const dynamic = 'force-dynamic';

const app = createApp();
const env = (): Env => ({
  SUPABASE_URL: serverEnv().url,
  SUPABASE_ANON_KEY: serverEnv().anonKey,
  API_ALLOWED_ORIGINS: process.env.API_ALLOWED_ORIGINS ?? '',
});

const refuse = () => Response.json({ success: false, error: { code: 'FORBIDDEN_ORIGIN', message: 'This request did not come from the app.' } }, { status: 403 });

const OUTSIDE = /^\/api\/v1\/(hooks\/(whatsapp|bolify)|capture)\/[^/]/;

async function handle(request: Request) {
  if (isDemo()) return demoApi(request); // before anything that knows the database
  // Outside tools (WhatsApp panel, Bolify, lead portals) send no Origin and no session: the secret in each call is the check.
  // The session cookie is never read here, so another site gains nothing by calling these.
  if (request.headers.has('Authorization') || OUTSIDE.test(new URL(request.url).pathname)) return app.fetch(request, env());
  if (!isSameOrigin(request, serverEnv().allowedOrigins)) return refuse();
  // getUser() asks Supabase whether the session is still alive (refreshing it if needed). An ended session (signed out
  // elsewhere, password reset) is passed on with no token, so the API answers 401 instead of honouring a stale token.
  const supabase = await serverSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  const token = user ? (await supabase.auth.getSession()).data.session?.access_token : undefined;
  if (!token) return app.fetch(request, env());
  const headers = new Headers(request.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
  return app.fetch(new Request(request.url, { method: request.method, headers, body }), env());
}

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE, handle as OPTIONS };
