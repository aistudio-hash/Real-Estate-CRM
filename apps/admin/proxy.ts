/**
 * Real-data mode: before any signed-in page is served, refresh the session cookies and send people without a session
 * to sign-in (?next= brings them back). The API and the database check every request again; this is the first gate.
 * The demo keeps its in-browser simulated sign-in, so nothing happens there.
 */
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { cookieOptions, isLocalHttp } from '@/server/cookies';

// A page outside app/(app) is opened by customers without a sign-in: every new landing page must be added here.
const PUBLIC = /^\/(login|forgot-password|reset-password|auth|site|website|visit|client-onboarding|calendar|kharghar-horizon|karnala-ridge|saffron-square|altair-sky)(\/|$)/;

export async function proxy(request: NextRequest) {
  if (process.env.NEXT_PUBLIC_DATA !== 'api') return NextResponse.next();
  let response = NextResponse.next({ request });
  const secure = !isLocalHttp(request.headers.get('host'));
  const supabase = createServerClient(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
    cookieOptions: cookieOptions(secure),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (all) => {
        for (const { name, value } of all) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of all) response.cookies.set(name, value, { ...options, ...cookieOptions(secure) });
      },
    },
  });
  // getUser() asks Supabase, so a revoked or expired session is caught here, and a near-expiry token is refreshed.
  const { data } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  if (!data.user && !PUBLIC.test(path)) {
    const login = new URL('/login', `${request.headers.get('x-forwarded-proto') ?? request.nextUrl.protocol.replace(':', '')}://${request.headers.get('host') ?? request.nextUrl.host}`);
    if (path !== '/') login.searchParams.set('next', path + request.nextUrl.search);
    const redirect = NextResponse.redirect(login);
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  }
  return response;
}

export const config = {
  // Pages only: not the API (it checks the token itself), Next.js files or static assets.
  matcher: ['/((?!api/|_next/|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?|css|js|txt)$).*)'],
};
