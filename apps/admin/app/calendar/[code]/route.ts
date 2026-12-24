/**
 * Behind "Add to calendar" in the WhatsApp visit confirmation (docs/designs/whatsapp_bot_flow.md): straight to Google Calendar with the
 * customer's coming visit filled in. It is looked up at each tap, so a moved visit has its new time. Without one, their visit page opens.
 */
import { createApp } from '@fms/api/app';
import { serverEnv } from '@/server/supabase';

export const runtime = 'nodejs';
export const preferredRegion = 'bom1';
export const dynamic = 'force-dynamic';

const app = createApp();

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let calendar: string | undefined;
  try {
    const res = await app.fetch(new Request(new URL('/api/v1/visit/open', request.url), {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': request.headers.get('x-forwarded-for') ?? 'local' }, body: JSON.stringify({ code }),
    }), { SUPABASE_URL: serverEnv().url, SUPABASE_ANON_KEY: serverEnv().anonKey, API_ALLOWED_ORIGINS: '' });
    calendar = (await res.json() as { data?: { visit?: { calendar?: string } | null } }).data?.visit?.calendar;
  } catch { /* the visit page says what is wrong and lets them try again */ }
  return new Response(null, { status: 302, headers: { Location: calendar ?? `/visit/${encodeURIComponent(code)}`,
    'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' } });
}
