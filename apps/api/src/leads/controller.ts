import type { Context } from 'hono';
import { LEAD_LIST_LIMIT } from '@fms/shared/leads';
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
    const pageSize = Math.min(Math.max(Number(q.pageSize) || LEAD_LIST_LIMIT, 1), LEAD_LIST_LIMIT);
    return ok(c, await service.listLeads(dbOf(c), { search: q.search, qualification: q.qualification, stage: q.stage as never, projectId: q.projectId, ownerId: q.ownerId, businessId: c.get('caller').viewBusinessId, pageSize }));
  },
  get: async (c: Context<AppEnv>) => ok(c, await service.getLead(dbOf(c), idParam(c))),
  create: async (c: Context<AppEnv>) =>
    ok(c, await service.createLead(dbOf(c), c.get('caller'), await body(c), c.req.query('allowDuplicate') === '1'), 201),
  update: async (c: Context<AppEnv>) => ok(c, await service.updateLead(dbOf(c), c.get('caller'), idParam(c), await body(c))),
  moveStage: async (c: Context<AppEnv>) => ok(c, await service.moveStage(dbOf(c), c.get('caller'), idParam(c), await body(c))),
  setQualification: async (c: Context<AppEnv>) => ok(c, await service.setQualification(dbOf(c), c.get('caller'), idParam(c), await body(c))),
  assign: async (c: Context<AppEnv>) => ok(c, await service.assign(dbOf(c), c.get('caller'), await body(c))),
  claim: async (c: Context<AppEnv>) => ok(c, await service.claim(dbOf(c), c.get('caller'), idParam(c))),
  remove: async (c: Context<AppEnv>) => ok(c, await service.remove(dbOf(c), c.get('caller'), idParam(c))),
  revealPhone: async (c: Context<AppEnv>) => ok(c, await service.revealPhone(dbOf(c), c.get('caller'), idParam(c))),
  timeline: async (c: Context<AppEnv>) => ok(c, await service.timeline(dbOf(c), idParam(c))),
  addNote: async (c: Context<AppEnv>) => ok(c, await service.addNote(dbOf(c), c.get('caller'), idParam(c), await body(c)), 201),
  tasks: async (c: Context<AppEnv>) => ok(c, await service.tasks(dbOf(c), idParam(c))),
  addTask: async (c: Context<AppEnv>) => ok(c, await service.addTask(dbOf(c), c.get('caller'), idParam(c), await body(c)), 201),
  runFlow: async (c: Context<AppEnv>) => ok(c, await service.runFlow(dbOf(c), c.get('caller'))),
  reopenFlow: async (c: Context<AppEnv>) => ok(c, await service.reopenFlow(dbOf(c), c.get('caller'), idParam(c))),
  toggleTask: async (c: Context<AppEnv>) => ok(c, await service.toggleTask(dbOf(c), c.get('caller'), idParam(c))),
};
