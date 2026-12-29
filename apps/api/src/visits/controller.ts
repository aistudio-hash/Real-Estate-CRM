import type { Context } from 'hono';
import { z } from 'zod';
import type { SiteVisit } from '@fms/shared/types';
import { visitOutcomeSchema, visitSchema } from '@fms/shared/schemas';
import type { AppEnv } from '../app';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { body, dbOf, idParam } from '../leads/controller';
import { leadTakenFirst, parse, refusedLead } from '../leads/service';

type C = Context<AppEnv>;
type VisitRow = {
  id: string; lead_id: string; project_id: string; at: string; owner_id: string | null; status: SiteVisit['status']; booked_via: SiteVisit['bookedVia'];
  outcome_interest: 'hot' | 'warm' | 'cold' | null; outcome_note: string | null; outcome_next_step: string | null;
  leads: { customer_name: string } | null;
};
const COLUMNS = 'id, lead_id, project_id, at, owner_id, status, booked_via, outcome_interest, outcome_note, outcome_next_step, leads(customer_name)';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toVisit = (r: VisitRow): SiteVisit => ({
  id: r.id, leadId: r.lead_id, projectId: r.project_id, at: r.at, ownerId: r.owner_id, status: r.status, bookedVia: r.booked_via, customerName: r.leads?.customer_name,
  ...(r.outcome_interest ? { outcome: { interest: r.outcome_interest, note: r.outcome_note ?? '', nextStep: r.outcome_next_step ?? '' } } : {}),
});
const statusBody = z.object({ status: z.enum(['confirmed', 'no_show', 'cancelled'], { message: 'Unknown status' }) });

/** The database's refusals (hints set by the visit functions) as API errors. */
function fromDb(e: { code?: string; hint?: string | null; message: string }): never {
  if (e.hint === 'NOT_FOUND') throw new ApiError(404, 'NOT_FOUND', e.message);
  if (e.hint === 'NOT_A_FIT') throw new ApiError(409, 'NOT_A_FIT', e.message, 'leadId');
  if (e.hint === 'CLOSED') throw new ApiError(409, 'CLOSED', e.message);
  if (e.hint === 'SLOT_FULL') throw new ApiError(409, 'SLOT_FULL', e.message, 'time');
  if (e.hint === 'HOST_BUSY') throw new ApiError(409, 'HOST_BUSY', e.message);
  if (e.hint?.startsWith('FIELD:')) throw new ApiError(422, 'INVALID', e.message, e.hint.slice(6));
  if (e.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Site visits are for people in a business');
  throw new Error(`site visit failed: ${e.code}`);
}
const writer = (c: C) => {
  const caller = c.get('caller');
  if (!caller.businessId && caller.realRole === 'super_admin') throw new ApiError(403, 'ACT_ON_BEHALF_REQUIRED', 'Act on behalf of this business to make changes');
  return dbOf(c);
};
async function one(c: C, id: string): Promise<SiteVisit> {
  const { data, error } = await dbOf(c).from('site_visits').select(COLUMNS).eq('id', id).maybeSingle<VisitRow>();
  if (error) fromDb(error);
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Visit not found');
  return toVisit(data);
}

/** Site visits (phase 6, part): real bookings and outcomes; the database sends the reminders and calendar invites. */
export const visitsController = {
  list: async (c: C) => {
    let q = dbOf(c).from('site_visits').select(COLUMNS).order('at', { ascending: false }).limit(1000); // newest first so the cap drops old visits; shortcut: no paging yet
    const view = c.get('caller').viewBusinessId;
    if (view) q = q.eq('business_id', view);
    const { data, error } = await q;
    if (error) fromDb(error);
    return ok(c, (data as unknown as VisitRow[]).map(toVisit));
  },
  schedule: async (c: C) => {
    const db = writer(c);
    const i = parse(visitSchema, await body(c));
    if (!UUID.test(i.leadId)) throw new ApiError(422, 'INVALID', 'Pick a lead', 'leadId');
    if (!UUID.test(i.projectId)) throw new ApiError(422, 'INVALID', 'Pick a project', 'projectId');
    if (i.ownerId && !UUID.test(i.ownerId)) throw new ApiError(422, 'INVALID', 'Pick an active team member', 'ownerId');
    const { data, error } = await db.rpc('schedule_site_visit', { p_lead: i.leadId, p_project: i.projectId, p_date: i.date, p_time: i.time, p_owner: i.ownerId || null, p_anyway: i.anyway === true });
    if (error?.hint === 'NOT_FOUND') throw await refusedLead(db, i.leadId);
    if (error) fromDb(error);
    return ok(c, await one(c, data as string), 201);
  },
  setStatus: async (c: C) => {
    const db = writer(c);
    const id = idParam(c);
    const { status } = parse(statusBody, await body(c));
    const { error } = await db.rpc('set_site_visit_status', { p_visit: id, p_status: status });
    if (error?.hint === 'NOT_FOUND') await leadTakenFirst(db, 'site_visits', id);
    if (error) fromDb(error);
    return ok(c, await one(c, id));
  },
  recordOutcome: async (c: C) => {
    const db = writer(c);
    const id = idParam(c);
    const i = parse(visitOutcomeSchema, await body(c));
    const { error } = await db.rpc('record_site_visit_outcome', { p_visit: id, p_interest: i.interest, p_note: i.note, p_next: i.nextStep });
    if (error?.hint === 'NOT_FOUND') await leadTakenFirst(db, 'site_visits', id);
    if (error) fromDb(error);
    return ok(c, await one(c, id));
  },
};
