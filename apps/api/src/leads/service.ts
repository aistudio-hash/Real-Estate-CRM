import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';
import type { Lead } from '@fms/shared/types';
import { leadEditSchema, leadSchema } from '@fms/shared/schemas';
import { toE164 } from '@fms/shared/phone';
import { toRequirements } from '@fms/shared/leads';
import type { Caller } from '../auth/authenticate';
import { ApiError } from '../http/errors';
import { toLead } from './mappers';
import * as repo from './repository';

export function parse<S extends z.ZodType>(schema: S, body: unknown): z.output<S> {
  const r = schema.safeParse(body);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  throw new ApiError(422, 'INVALID', issue.message, issue.path.length ? String(issue.path[0]) : undefined);
}

const notFound = () => new ApiError(404, 'NOT_FOUND', 'Lead not found');

function businessOf(caller: Caller): string {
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
  if (!phone) throw new ApiError(422, 'INVALID', 'Enter a 10-digit Indian mobile number', 'phone');
  if (!allowDuplicate) {
    const dup = await repo.findDuplicate(db, phone);
    if (dup) throw new ApiError(409, 'DUPLICATE', `This number may belong to ${dup.customer_name} (${dup.id}).`, 'phone');
  }
  try {
    const id = await repo.insertLead(db, {
      business_id: businessId, project_id: i.projectId, customer_name: i.customerName, phone_e164: phone, email: i.email || null,
      language: i.language, source: i.source, owner_id: i.ownerId || null, requirements: toRequirements(i),
    });
    return getLead(db, id);
  } catch (e) {
    // The ownership rule was checked above, so a refusal here means the project isn't one of this business's.
    if (e instanceof repo.DbError && (e.code === '42501' || e.code === '23503')) throw new ApiError(422, 'INVALID', 'Pick a project', 'projectId');
    throw e;
  }
}

export async function updateLead(db: SupabaseClient, caller: Caller, id: string, body: unknown): Promise<Lead> {
  businessOf(caller);
  const current = await repo.getLead(db, id);
  if (!current) throw notFound();
  const i = parse(leadEditSchema, body);
  if (caller.role === 'sales_executive' && (i.ownerId || null) !== current.owner_id)
    throw new ApiError(422, 'INVALID', 'Ask your manager to reassign this lead', 'ownerId');
  const patch = {
    customer_name: i.customerName, email: i.email || null, language: i.language, project_id: i.projectId, source: i.source,
    owner_id: i.ownerId || null, requirements: { ...current.requirements, ...toRequirements(i) },
  };
  let changed: boolean;
  try { changed = await repo.updateLead(db, id, patch); } catch (e) {
    if (e instanceof repo.DbError && (e.code === '42501' || e.code === '23503')) throw new ApiError(422, 'INVALID', 'Pick a project and an active team member', 'projectId');
    throw e;
  }
  // Visible but not editable (an executive and someone else's or an unassigned lead): hide it like a missing one.
  if (!changed) throw notFound();
  return getLead(db, id);
}
