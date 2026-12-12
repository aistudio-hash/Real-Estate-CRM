import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;

// shortcut: per instance only (like ipRateLimit); a shared limit in Postgres arrives with the per-user limits.
const redeemTries = new Map<string, { count: number; resetAt: number }>();
const REDEEM_LIMIT = 5, REDEEM_WINDOW_MS = 15 * 60_000;

const codeBody = z.object({ code: z.string().trim().min(1, 'Enter a recovery code').max(64) });

export const authController = {
  /** Who is calling, including where they stand on two-step verification. Never the token. */
  me: (c: C) => { const { token: _token, ...me } = c.get('caller'); return ok(c, me); },

  /** Ten new one-time recovery codes, shown once. The database refuses unless the session passed the authenticator step. */
  createRecoveryCodes: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('generate_recovery_codes');
    if (error) {
      if (error.code === '42501') throw new ApiError(403, 'MFA_REQUIRED', 'Finish two-step verification to continue.');
      throw new Error(`generate_recovery_codes failed: ${error.code}`);
    }
    return ok(c, { codes: data as string[] });
  },

  /** Uses one recovery code: removes the lost authenticator so the person can set up a new one. Never grants access by itself. */
  redeemRecoveryCode: async (c: C) => {
    const caller = c.get('caller');
    const now = Date.now();
    let bucket = redeemTries.get(caller.userId);
    if (!bucket || bucket.resetAt <= now) { bucket = { count: 0, resetAt: now + REDEEM_WINDOW_MS }; redeemTries.set(caller.userId, bucket); }
    if (++bucket.count > REDEEM_LIMIT) throw new ApiError(429, 'RATE_LIMITED', 'Too many tries. Wait 15 minutes and try again.');

    const parsed = codeBody.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) throw new ApiError(400, 'VALIDATION', parsed.error.issues[0].message, 'code');
    const { data, error } = await userDb(c.env, caller.token).rpc('redeem_recovery_code', { p_code: parsed.data.code });
    if (error) throw new Error(`redeem_recovery_code failed: ${error.code}`);
    if (data !== true) throw new ApiError(400, 'INVALID_CODE', 'That code didn’t work. Check it and try again.', 'code');
    redeemTries.delete(caller.userId);
    return ok(c, { ok: true });
  },
};
