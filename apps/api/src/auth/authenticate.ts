import type { MiddlewareHandler } from 'hono';
import type { Role } from '@fms/shared/types';
import { userDb } from '../db';
import type { Env } from '../env';
import { ApiError } from '../http/errors';

export type Caller = {
  userId: string; businessId: string | null; role: Role; name: string; email: string; token: string;
  /** Supabase assurance level of this token: aal2 means password + authenticator. */
  aal: 'aal1' | 'aal2';
  mfaRequired: boolean; hasFactor: boolean;
  /** The database's verdict: may this session touch business data? */
  mfaSatisfied: boolean;
  /** The person's own role; `role` and `businessId` are what they act as (a Super Admin acting on behalf is a business admin). */
  realRole: Role;
  /** When acting on behalf stops on its own (ISO), or null. */
  actingUntil: string | null;
  /** A Super Admin looking at one business without acting: reads are narrowed to it. Never used for writes. */
  viewBusinessId: string | null;
  /** Amuwa's own people: their level, and the clients of a "projects" person. null for everybody at a client. The database decides; the screens use this. */
  access: 'full' | 'billing' | 'projects' | null; clientIds: string[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SessionRow = {
  user_id: string; business_id: string | null; role: Role; full_name: string; email: string | null; user_status: string; business_status: string | null;
  aal: 'aal1' | 'aal2'; mfa_required: boolean; has_factor: boolean; mfa_satisfied: boolean;
  real_role: Role; acting_business_id: string | null; acting_until: string | null;
  /** Missing until 20261231000400 has run. */
  access?: 'full' | 'billing' | 'projects' | null; client_ids?: string[] | null;
};

/** Routes a person needs while still finishing two-step verification (who am I, set up or use the authenticator, recovery). */
const beforeSecondStep = (path: string) => path === '/api/v1/me' || path.startsWith('/api/v1/auth/');

const viewed = (h: string | undefined) => (h && UUID.test(h) ? h : null);

export const authenticate: MiddlewareHandler<{ Bindings: Env; Variables: { caller: Caller } }> = async (c, next) => {
  const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in');

  const { data, error } = await userDb(c.env, token).rpc('api_session').maybeSingle<SessionRow>();
  if (error) {
    // PostgREST answers 401 for a bad or expired token; anything else is our fault.
    if (error.code === 'PGRST301' || error.code === 'PGRST303' || /jwt|token/i.test(error.message)) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in again');
    throw new Error(`api_session failed: ${error.code} ${error.message}`);
  }
  if (!data) throw new ApiError(403, 'NO_PROFILE', 'This account has not been set up yet. Ask your admin.');
  if (data.user_status !== 'active') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'This account is suspended. Ask your admin.');
  if (data.business_id && data.business_status !== 'active') throw new ApiError(403, 'BUSINESS_SUSPENDED', 'This business is suspended. Contact support.');
  // The database refuses the data anyway (row level security); this gives the screens a clear reason instead of empty lists.
  if (!data.mfa_satisfied && !beforeSecondStep(c.req.path)) throw new ApiError(403, 'MFA_REQUIRED', 'Finish two-step verification to continue.');

  // A Super Admin acting for one business: refuse requests meant for another business or for the platform, so a screen
  // can never show (or change) a different business than the one it names. Stopping acting clears this.
  const header = viewed(c.req.header('X-Business-Id'));
  if (data.acting_business_id && ((header && header !== data.acting_business_id) || c.req.path.startsWith('/api/v1/platform/')))
    throw new ApiError(409, 'ACTING_ELSEWHERE', 'You’re acting on behalf of another business. Stop acting first.');

  c.set('caller', {
    userId: data.user_id, businessId: data.business_id, role: data.role, name: data.full_name, email: data.email ?? '', token,
    aal: data.aal, mfaRequired: data.mfa_required, hasFactor: data.has_factor, mfaSatisfied: data.mfa_satisfied,
    realRole: data.real_role, actingUntil: data.acting_until,
    viewBusinessId: data.real_role === 'super_admin' && !data.acting_business_id ? header : null,
    access: data.access ?? (data.real_role === 'super_admin' ? 'full' : null), clientIds: data.client_ids ?? [],
  });
  await next();
};
