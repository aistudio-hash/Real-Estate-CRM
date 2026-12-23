import type { SupabaseClient, PostgrestError } from '@supabase/supabase-js';
import type { FunnelStage } from '@fms/shared/types';
import { phoneSearch } from '@fms/shared/phone';
import { LEAD_COLUMNS, type LeadRow } from './mappers';

/** The admin app's LeadQuery, as query-string values. */
export type LeadListQuery = { search?: string; qualification?: string; stage?: FunnelStage; projectId?: string; ownerId?: string; businessId?: string | null; pageSize: number };

/** Database errors keep their Postgres code so the service can tell "not allowed" from a real failure. */
export class DbError extends Error {
  constructor(readonly code: string, message: string, readonly hint?: string) { super(message); this.name = 'DbError'; }
}
const raise = (e: PostgrestError): never => { throw new DbError(e.code, e.message, e.hint ?? undefined); };

/** The database answers at most this many rows per request (max_rows). */
const PAGE = 1000;

/** The newest leads, read page by page: the first page alone, because most lists fit in it, the rest at the same time. */
export async function listLeads(db: SupabaseClient, q: LeadListQuery): Promise<LeadRow[]> {
  const first = await listPage(db, q, 0);
  if (first.length < PAGE) return first;
  const starts = Array.from({ length: Math.ceil(q.pageSize / PAGE) - 1 }, (_, i) => (i + 1) * PAGE);
  const rest = await Promise.all(starts.map((from) => listPage(db, q, from)));
  // A lead that somebody touched between the reads can be in two pages.
  return [...new Map([first, ...rest].flat().map((r) => [r.id, r])).values()];
}

async function listPage(db: SupabaseClient, q: LeadListQuery, from: number): Promise<LeadRow[]> {
  let req = db.from('lead_list').select(LEAD_COLUMNS);
  if (q.businessId) req = req.eq('business_id', q.businessId);
  const phone = phoneSearch(q.search ?? '');
  if (phone) req = 'whole' in phone ? req.in('phone', phone.whole) : req.ilike('phone', `%${phone.part}%`);
  else if (q.search) req = req.ilike('customer_name', `%${q.search.replace(/[%_\\]/g, (m: string) => `\\${m}`)}%`);
  if (q.qualification && q.qualification !== 'all') req = req.eq('qualification', q.qualification);
  if (q.stage) req = req.eq('stage', q.stage);
  if (q.projectId) req = req.eq('project_id', q.projectId);
  if (q.ownerId === 'unassigned') req = req.is('owner_id', null);
  else if (q.ownerId) req = req.eq('owner_id', q.ownerId);
  const { data, error } = await req.order('last_activity_at', { ascending: false }).order('created_at', { ascending: false }).order('id')
    .range(from, Math.min(from + PAGE, q.pageSize) - 1);
  if (error) raise(error);
  return (data ?? []) as unknown as LeadRow[];
}

export async function getLead(db: SupabaseClient, id: string): Promise<LeadRow | null> {
  const { data, error } = await db.from('lead_list').select(LEAD_COLUMNS).eq('id', id).maybeSingle();
  if (error) raise(error);
  return data as unknown as LeadRow | null;
}

export async function findDuplicate(db: SupabaseClient, phone: string): Promise<{ id: string; customer_name: string } | null> {
  const { data, error } = await db.rpc('find_duplicate_lead', { p_phone: phone }).maybeSingle<{ id: string; customer_name: string }>();
  if (error) raise(error);
  return data;
}

export async function insertLead(db: SupabaseClient, row: Record<string, unknown>, allowDuplicate: boolean): Promise<string> {
  // The header tells the trigger leads_twice that a second lead with this number is meant.
  const { data, error } = await db.from('leads').insert(row).select('id').setHeader('x-allow-duplicate', allowDuplicate ? '1' : '0').single<{ id: string }>();
  if (error) raise(error);
  return data!.id;
}

/** Returns false when no row was changed: the lead doesn't exist for this caller or they may not edit it. */
export async function updateLead(db: SupabaseClient, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await db.from('leads').update(patch).eq('id', id).select('id');
  if (error) raise(error);
  return (data ?? []).length > 0;
}

export async function updateLeads(db: SupabaseClient, ids: string[], patch: Record<string, unknown>): Promise<string[]> {
  const { data, error } = await db.from('leads').update(patch).in('id', ids).select('id');
  if (error) raise(error);
  return (data ?? []).map((r: { id: string }) => r.id);
}

export async function listLeadsByIds(db: SupabaseClient, ids: string[]): Promise<LeadRow[]> {
  const { data, error } = await db.from('lead_list').select(LEAD_COLUMNS).in('id', ids);
  if (error) raise(error);
  return (data ?? []) as unknown as LeadRow[];
}

/** Calls one of the lead action functions; their refusals carry a hint the service turns into an API error. */
export async function rpc<T>(db: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) raise(error);
  return data as T;
}

export type TimelineRow = { id: string; lead_id: string; at: string; kind: string; actor_name: string; title: string; body: string | null; meta: Record<string, unknown> | null };
export type TaskRow = { id: string; lead_id: string; title: string; due: string; done: boolean; owner_id: string | null };

export async function timeline(db: SupabaseClient, leadId: string): Promise<TimelineRow[]> {
  const { data, error } = await db.from('timeline_events').select('id, lead_id, at, kind, actor_name, title, body, meta').eq('lead_id', leadId).order('at', { ascending: false });
  if (error) raise(error);
  return (data ?? []) as TimelineRow[];
}

export async function tasks(db: SupabaseClient, leadId: string): Promise<TaskRow[]> {
  const { data, error } = await db.from('lead_tasks').select('id, lead_id, title, due, done, owner_id').eq('lead_id', leadId).order('due');
  if (error) raise(error);
  return (data ?? []) as TaskRow[];
}
