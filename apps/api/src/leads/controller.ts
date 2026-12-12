import type { Context } from 'hono';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import * as service from './service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function idParam(c: Context<AppEnv>, name = 'id'): string {
  const id = c.req.param(name) ?? '';
  if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  return id;
}
export const dbOf = (c: Context<AppEnv>) => userDb(c.env, c.get('caller').token);
export async function body(c: Context<AppEnv>): Promise<unknown> {
  try { return await c.req.json(); } catch { throw new ApiError(400, 'BAD_JSON', 'The request body is not valid JSON'); }
}

export const leadsController = {
  list: async (c: Context<AppEnv>) => {
    const q = c.req.query();
    const pageSize = Math.min(Math.max(Number(q.pageSize) || 500, 1), 500); // shortcut: no paging in the screens yet, plan 6 adds page + total
    return ok(c, await service.listLeads(dbOf(c), { search: q.search, qualification: q.qualification, stage: q.stage as never, projectId: q.projectId, ownerId: q.ownerId, pageSize }));
  },
  get: async (c: Context<AppEnv>) => ok(c, await service.getLead(dbOf(c), idParam(c))),
  create: async (c: Context<AppEnv>) =>
    ok(c, await service.createLead(dbOf(c), c.get('caller'), await body(c), c.req.query('allowDuplicate') === '1'), 201),
  update: async (c: Context<AppEnv>) => ok(c, await service.updateLead(dbOf(c), c.get('caller'), idParam(c), await body(c))),
};
