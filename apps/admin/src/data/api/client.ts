import { RepositoryError } from '../errors';
import { useSession } from '@/store/session';

export type ApiFetch = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;

type Envelope<T> = { success: true; data: T } | { success: false; error: { code: string; message: string; field?: string } };

/** Answers that mean the person can't go on as they are: the screens sign them out or send them to the code step. */
export type AuthFailure = 'UNAUTHENTICATED' | 'ACCOUNT_SUSPENDED' | 'BUSINESS_SUSPENDED' | 'MFA_REQUIRED';
const AUTH_FAILURES: string[] = ['UNAUTHENTICATED', 'ACCOUNT_SUSPENDED', 'BUSINESS_SUSPENDED', 'MFA_REQUIRED'];
let onAuthFailure: (code: AuthFailure) => void = () => {};
/** Set once by the app (Providers); kept outside React so every repository call reports the same way. */
export const setAuthFailureHandler = (fn: (code: AuthFailure) => void) => { onAuthFailure = fn; };

/**
 * Calls the FMS API as the signed-in person and unwraps its envelope; errors become RepositoryError, as the forms expect.
 * On the same site the session cookie signs the request; `getToken` is for callers outside the browser (tests, other hosts).
 */
export function createApiClient(baseUrl: string, getToken: () => Promise<string | null> = async () => null, opts: { quietAuth?: boolean } = {}): ApiFetch {
  return async <T>(path: string, init: { method?: string; body?: unknown } = {}) => {
    const token = await getToken();
    // A Super Admin inside a business workspace: the API narrows reads to it (writes need acting on behalf).
    const { session, activeBusinessId } = useSession.getState();
    const viewing: Record<string, string> = session?.role === 'super_admin' && activeBusinessId ? { 'X-Business-Id': activeBusinessId } : {};
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method: init.method ?? 'GET',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...viewing, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
    } catch {
      throw new RepositoryError('Can’t reach the server. Check your connection and try again.');
    }
    const json = (await res.json().catch(() => null)) as Envelope<T> | null;
    if (!json) throw new RepositoryError('The server sent an unexpected answer. Please try again.');
    if (!json.success) {
      if (!opts.quietAuth && AUTH_FAILURES.includes(json.error.code)) onAuthFailure(json.error.code as AuthFailure);
      throw new RepositoryError(json.error.message, json.error.field, json.error.code);
    }
    return json.data;
  };
}

export const query = (params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
  return q ? `?${q}` : '';
};
