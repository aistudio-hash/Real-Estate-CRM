/** Session cookies page scripts can never read (httpOnly), so an injected script can't steal the session. */
export const cookieOptions = (secure: boolean) => ({ httpOnly: true, secure, sameSite: 'lax' as const, path: '/' });

/** Plain http only on this machine (local development); everywhere else cookies are Secure. */
export const isLocalHttp = (host: string | null) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host ?? '');
