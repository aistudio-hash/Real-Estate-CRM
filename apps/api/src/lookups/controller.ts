import type { Context } from 'hono';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';

type C = Context<AppEnv>;

/**
 * Read-only lists the lead form needs (plan 2). Row level security limits them to the caller's own business;
 * the Super Admin has no business of their own, so they get empty lists until "act on behalf" (plan 3).
 */
export const lookupsController = {
  projects: async (c: C) => {
    const caller = c.get('caller');
    if (!caller.businessId) return ok(c, []);
    const { data, error } = await userDb(c.env, caller.token).from('projects').select('id, name, locality, city').eq('business_id', caller.businessId).order('name');
    if (error) throw new Error(`projects lookup failed: ${error.code}`);
    return ok(c, data);
  },
  team: async (c: C) => {
    const caller = c.get('caller');
    if (!caller.businessId) return ok(c, []);
    const { data, error } = await userDb(c.env, caller.token).from('profiles').select('id, full_name, role, status')
      .eq('business_id', caller.businessId).order('full_name');
    if (error) throw new Error(`team lookup failed: ${error.code}`);
    return ok(c, data.map((p) => ({ id: p.id, name: p.full_name, role: p.role, status: p.status })));
  },
};
