import type { Context } from 'hono';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

/** Performance page (today, 7 or 30 days): counted in the database; an executive gets their own row and leads. */
export async function performanceReport(c: Context<AppEnv>) {
  const days = Number(c.req.query('days') ?? '7');
  if (![1, 7, 30].includes(days)) throw new ApiError(422, 'INVALID', 'Pick a period', 'days');
  const caller = c.get('caller');
  const { data, error } = await userDb(c.env, caller.token).rpc('team_performance_report', { p_days: days, p_business: caller.viewBusinessId ?? null });
  if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Reports are for people in a business'); throw new Error(`performance report failed: ${error.code}`); }
  return ok(c, data);
}
