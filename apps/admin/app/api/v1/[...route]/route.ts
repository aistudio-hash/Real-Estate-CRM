/** The FMS API (Hono, apps/api) served by this Next.js app under /api/v1, so screens and API share one deployment and domain. */
import { createApp } from '@fms/api/app';
import type { Env } from '@fms/api/env';

export const runtime = 'nodejs';
export const preferredRegion = 'bom1';
export const dynamic = 'force-dynamic';

const app = createApp();
const env = (): Env => ({
  SUPABASE_URL: process.env.SUPABASE_URL ?? '',
  SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY ?? '',
  API_ALLOWED_ORIGINS: process.env.API_ALLOWED_ORIGINS ?? '',
});

const handle = (request: Request) => app.fetch(request, env());

export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE, handle as OPTIONS };
