import type { Context } from 'hono';
import type { ReportData } from '@fms/shared/types';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

/** Reports (phase 6, part): counted in the database (business_report); an executive's covers their own leads. */
export const reportsController = {
  get: async (c: Context<AppEnv>) => {
    const range = c.req.query('range') ?? '30d';
    if (!['30d', '90d', '12m'].includes(range)) throw new ApiError(422, 'INVALID', 'Pick a period', 'range');
    const caller = c.get('caller');
    const { data, error } = await userDb(c.env, caller.token).rpc('business_report', { p_range: range, p_business: caller.viewBusinessId ?? null });
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Reports are for people in a business'); throw new Error(`report failed: ${error.code}`); }
    return ok(c, data as ReportData);
  },
};
