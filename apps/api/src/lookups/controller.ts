import type { Context } from 'hono';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';

type C = Context<AppEnv>;

/**
 * Read-only lists the lead form needs (plan 2). Row level security limits them to the caller's own business; a Super Admin
 * gets the business they are looking at or acting for, and empty lists outside one.
 */
export const lookupsController = {
  projects: async (c: C) => {
    const caller = c.get('caller');
    const businessId = caller.businessId ?? caller.viewBusinessId;
    if (!businessId) return ok(c, []);
    const { data, error } = await userDb(c.env, caller.token).from('projects').select('id, name, locality, city').eq('business_id', businessId).order('name');
    if (error) throw new Error(`projects lookup failed: ${error.code}`);
    return ok(c, data);
  },
  team: async (c: C) => {
    const caller = c.get('caller');
    const businessId = caller.businessId ?? caller.viewBusinessId;
    if (!businessId) return ok(c, []);
    const { data, error } = await userDb(c.env, caller.token).from('profiles').select('id, full_name, role, status')
      .eq('business_id', businessId).order('full_name');
    if (error) throw new Error(`team lookup failed: ${error.code}`);
    return ok(c, data.map((p) => ({ id: p.id, name: p.full_name, role: p.role, status: p.status })));
  },
};
