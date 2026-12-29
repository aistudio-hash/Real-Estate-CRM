import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';
import type { FlowRunResult, Lead, LeadTask, TimelineEvent } from '@fms/shared/types';
import { assignSchema, leadEditSchema, leadSchema, noteSchema, qualificationSchema, stageMoveSchema, taskSchema } from '@fms/shared/schemas';
import { toE164 } from '@fms/shared/phone';
import { toRequirements } from '@fms/shared/leads';
import type { Caller } from '../auth/authenticate';
import { ApiError } from '../http/errors';
import { toEvent, toLead, toTask, type LeadRow } from './mappers';
import type { TaskRow, TimelineRow } from './repository';
import * as repo from './repository';

export function parse<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  const r = schema.safeParse(body);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  throw new ApiError(422, 'INVALID', issue.message, issue.path.length ? String(issue.path[0]) : undefined);
}

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Lead not found');
const unassigned = () => new ApiError(409, 'UNASSIGNED', 'Take this lead first, then you can change it.');
/** Why a change to a lead was refused: one nobody has must be taken first (claim); a colleague's is hidden like a missing one. */
export async function refusedLead(db: SupabaseClient, id: string): Promise<ApiError> {
  const lead = await repo.getLead(db, id);
  return lead && !lead.owner_id ? unassigned() : notFound();
}
/** The same for a refused change to a visit or an AI call, which belongs to a lead; returns when the lead is not the reason. */
export async function leadTakenFirst(db: SupabaseClient, table: 'site_visits' | 'ai_calls', id: string): Promise<void> {
  const { data } = await db.from(table).select('lead_id').eq('id', id).maybeSingle<{ lead_id: string }>();
  const why = data && await refusedLead(db, data.lead_id);
  if (why?.code === 'UNASSIGNED') throw why;
}

function businessOf(caller: Caller): string {
  if (!caller.businessId && caller.realRole === 'super_admin') throw new ApiError(403, 'ACT_ON_BEHALF_REQUIRED', 'Act on behalf of this business to make changes');
  if (!caller.businessId) throw new ApiError(403, 'FORBIDDEN', 'Switch into a business to work on its leads');
  return caller.businessId;
}

export async function listLeads(db: SupabaseClient, q: repo.LeadListQuery): Promise<Lead[]> {
  return (await repo.listLeads(db, q)).map(toLead);
}

export async function getLead(db: SupabaseClient, id: string): Promise<Lead> {
  const row = await repo.getLead(db, id);
  if (!row) throw notFound();
  return toLead(row);
}

export async function createLead(db: SupabaseClient, caller: Caller, body: unknown, allowDuplicate: boolean): Promise<Lead> {
  const businessId = businessOf(caller);
  const i = parse(leadSchema, body);
  if (caller.role === 'sales_executive' && i.ownerId && i.ownerId !== caller.userId)
    throw new ApiError(422, 'INVALID', 'You can add leads for yourself or leave them unassigned', 'ownerId');
  const phone = toE164(i.phone);
  if (!phone) throw new ApiError(422, 'INVALID', 'Enter a 10-digit Indian mobile, or the number with its country code, like +44 7700 900123', 'phone');
  if (!allowDuplicate) {
    const dup = await repo.findDuplicate(db, phone);
    if (dup) throw new ApiError(409, 'DUPLICATE', `This number may belong to ${dup.customer_name}.`, 'phone');
  }
  try {
    const id = await repo.insertLead(db, {
      business_id: businessId, project_id: i.projectId, customer_name: i.customerName, phone_e164: phone, email: i.email || null,
      language: i.language || null, source: i.source, owner_id: i.ownerId || null, requirements: toRequirements(i),
    }, allowDuplicate);
    return getLead(db, id);
  } catch (e) {
    if (e instanceof repo.DbError && e.code === '23505') throw new ApiError(409, 'DUPLICATE', e.message, 'phone'); // the same lead twice in one moment
    // The ownership rule was checked above, so a refusal here means the project isn't one of this business's.
    if (e instanceof repo.DbError && (e.code === '42501' || e.code === '23503' || e.code === '22P02')) throw new ApiError(422, 'INVALID', 'Pick a project', 'projectId');
    throw e;
  }
}

export async function updateLead(db: SupabaseClient, caller: Caller, id: string, body: unknown): Promise<Lead> {
  businessOf(caller);
  const current = await repo.getLead(db, id);
  if (!current) throw notFound();
  if (caller.role === 'sales_executive' && !current.owner_id) throw unassigned();
  const i = parse(leadEditSchema, body);
  if (caller.role === 'sales_executive' && (i.ownerId || null) !== current.owner_id)
    throw new ApiError(422, 'INVALID', 'Ask your manager to reassign this lead', 'ownerId');
  const patch = {
    customer_name: i.customerName, email: i.email || null, language: i.language || null, project_id: i.projectId, source: i.source,
    owner_id: i.ownerId || null, requirements: { ...current.requirements, projectGuess: undefined, ...toRequirements(i) }, // a person saving the form settles a guessed project
  };
  let changed: boolean;
  try { changed = await repo.updateLead(db, id, patch); } catch (e) {
    if (e instanceof repo.DbError && (e.code === '42501' || e.code === '23503' || e.code === '22P02')) throw new ApiError(422, 'INVALID', 'Pick a project and an active team member', 'projectId');
    throw e;
  }
  if (!changed) throw notFound();
  return getLead(db, id);
}

/** Turns the database's refusals (hints set by the lead functions and triggers) into API errors. */
async function fromDb(e: unknown, db: SupabaseClient, id: string): Promise<never> {
  if (e instanceof repo.DbError) {
    if (e.hint === 'NOT_FOUND') throw await refusedLead(db, id);
    if (e.hint === 'ALREADY_TAKEN') throw new ApiError(409, 'ALREADY_TAKEN', e.message);
    if (e.hint === 'NOT_A_FIT') throw new ApiError(409, 'NOT_A_FIT', e.message);
    if (e.hint === 'FLOW_RUNNING') throw new ApiError(409, 'FLOW_RUNNING', e.message);
    if (e.code === '22023') throw new ApiError(422, 'INVALID', e.message);
    if (e.code === '23503' && e.message.includes('flat_bookings')) throw new ApiError(409, 'HAS_BOOKING', 'This customer has a flat booking, so the lead stays in the FMS');
    // The app can be live before the database update that brings the function.
    if (e.code === 'PGRST202') throw new ApiError(409, 'NOT_READY', 'This is not ready yet. Run the latest database update first.');
  }
  throw e;
}

export async function moveStage(db: SupabaseClient, caller: Caller, id: string, body: unknown): Promise<Lead> {
  businessOf(caller);
  const { to } = parse(stageMoveSchema, body);
  let changed = false;
  try { changed = await repo.updateLead(db, id, { stage: to }); } catch (e) { await fromDb(e, db, id); }
  if (!changed) throw await refusedLead(db, id);
  return getLead(db, id);
}

/** Marks the lead Qualified or Not a fit, or takes the mark back; the database keeps the reason and writes the history. */
export async function setQualification(db: SupabaseClient, caller: Caller, id: string, body: unknown): Promise<Lead> {
  businessOf(caller);
  const { value, reason } = parse(qualificationSchema, body);
  try { await repo.rpc<null>(db, 'set_lead_qualification', { p_lead: id, p_value: value, p_reason: reason || null }); } catch (e) { await fromDb(e, db, id); }
  return getLead(db, id);
}

export async function assign(db: SupabaseClient, caller: Caller, body: unknown): Promise<Lead[]> {
  businessOf(caller);
  if (caller.role !== 'business_admin' && caller.role !== 'sales_manager') throw new ApiError(403, 'FORBIDDEN', 'Only managers can reassign leads');
  const { ids, ownerId } = parse(assignSchema, body);
  let changed: string[] = [];
  try { changed = await repo.updateLeads(db, ids, { owner_id: ownerId }); } catch (e) {
    if (e instanceof repo.DbError && (e.code === '42501' || e.code === '23503' || e.code === '22P02')) throw new ApiError(422, 'INVALID', 'That team member doesn’t exist', 'ownerId');
    throw e;
  }
  if (!changed.length) throw notFound();
  return (await repo.listLeadsByIds(db, changed)).map((r: LeadRow) => toLead(r));
}

export async function claim(db: SupabaseClient, caller: Caller, id: string): Promise<Lead> {
  businessOf(caller);
  try { await repo.rpc<string>(db, 'claim_lead', { p_lead: id }); } catch (e) { await fromDb(e, db, id); }
  return getLead(db, id);
}

/** Removes the lead with its history; the database allows the owner, a manager or the admin and audits it. */
export async function remove(db: SupabaseClient, caller: Caller, id: string): Promise<{ id: string }> {
  businessOf(caller);
  try { await repo.rpc<null>(db, 'delete_lead', { p_lead: id }); } catch (e) { await fromDb(e, db, id); }
  return { id };
}

export async function revealPhone(db: SupabaseClient, caller: Caller, id: string): Promise<{ phone: string }> {
  businessOf(caller);
  try { return { phone: await repo.rpc<string>(db, 'reveal_lead_phone', { p_lead: id }) }; } catch (e) { return fromDb(e, db, id); }
}

export async function timeline(db: SupabaseClient, id: string): Promise<TimelineEvent[]> {
  await getLead(db, id); // 404 for a lead the caller can't see, rather than an empty list
  return (await repo.timeline(db, id)).map(toEvent);
}

export async function addNote(db: SupabaseClient, caller: Caller, id: string, body: unknown): Promise<TimelineEvent> {
  businessOf(caller);
  const { body: text } = parse(noteSchema, body);
  try { return toEvent(await repo.rpc<TimelineRow>(db, 'add_lead_note', { p_lead: id, p_body: text })); } catch (e) { return fromDb(e, db, id); }
}

export async function tasks(db: SupabaseClient, id: string): Promise<LeadTask[]> {
  await getLead(db, id);
  return (await repo.tasks(db, id)).map(toTask);
}

export async function addTask(db: SupabaseClient, caller: Caller, id: string, body: unknown): Promise<LeadTask> {
  businessOf(caller);
  const t = parse(taskSchema, body);
  try { return toTask(await repo.rpc<TaskRow>(db, 'add_lead_task', { p_lead: id, p_title: t.title, p_due: t.due })); } catch (e) { return fromDb(e, db, id); }
}

export async function toggleTask(db: SupabaseClient, caller: Caller, taskId: string): Promise<LeadTask> {
  businessOf(caller);
  try { return toTask(await repo.rpc<TaskRow>(db, 'toggle_lead_task', { p_task: taskId })); } catch (e) { return fromDb(e, db, taskId); }
}

type FlowRow = { lead_id: string; customer_name: string; kind: 'move' | 'close'; to_stage: FlowRunResult['moved'][number]['to'] | null; reason: string };
/** "Check replies and bookings now": the rules run in the database (run_follow_up_cycle). Nothing is sent. */
export async function runFlow(db: SupabaseClient, caller: Caller): Promise<FlowRunResult> {
  businessOf(caller);
  let rows: FlowRow[] = [];
  try { rows = await repo.rpc<FlowRow[]>(db, 'run_follow_up_cycle', {}); } catch (e) {
    if (e instanceof repo.DbError && e.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only an admin or a sales manager can run the follow-up check');
    throw e;
  }
  return {
    moved: rows.filter((r) => r.kind === 'move').map((r) => ({ id: r.lead_id, name: r.customer_name, to: r.to_stage!, reason: r.reason })),
    closed: rows.filter((r) => r.kind === 'close').map((r) => ({ id: r.lead_id, name: r.customer_name, reason: r.reason })),
  };
}

export async function reopenFlow(db: SupabaseClient, caller: Caller, id: string): Promise<Lead> {
  businessOf(caller);
  try { await repo.rpc<null>(db, 'reopen_follow_ups', { p_lead: id }); } catch (e) { await fromDb(e, db, id); }
  return getLead(db, id);
}
