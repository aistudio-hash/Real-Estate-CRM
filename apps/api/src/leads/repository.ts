import type { SupabaseClient, PostgrestError } from '@supabase/supabase-js';
import type { FunnelStage } from '@fms/shared/types';
import { LEAD_COLUMNS, type LeadRow } from './mappers';

/** The admin app's LeadQuery, as query-string values. */
export type LeadListQuery = { search?: string; qualification?: string; stage?: FunnelStage; projectId?: string; ownerId?: string; pageSize: number };

/** Database errors keep their Postgres code so the service can tell "not allowed" from a real failure. */
export class DbError extends Error {
  constructor(readonly code: string, message: string) { super(message); this.name = 'DbError'; }
}
const raise = (e: PostgrestError): never => { throw new DbError(e.code, e.message); };

export async function listLeads(db: SupabaseClient, q: LeadListQuery): Promise<LeadRow[]> {
  let req = db.from('lead_list').select(LEAD_COLUMNS);
  if (q.search) req = req.ilike('customer_name', `%${q.search.replace(/[%_\\]/g, (m: string) => `\\${m}`)}%`);
  if (q.qualification && q.qualification !== 'all') req = req.eq('qualification', q.qualification);
  if (q.stage) req = req.eq('stage', q.stage);
  if (q.projectId) req = req.eq('project_id', q.projectId);
  if (q.ownerId === 'unassigned') req = req.is('owner_id', null);
  else if (q.ownerId) req = req.eq('owner_id', q.ownerId);
  const { data, error } = await req.order('last_activity_at', { ascending: false }).order('created_at', { ascending: false }).limit(q.pageSize);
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

export async function insertLead(db: SupabaseClient, row: Record<string, unknown>): Promise<string> {
  const { data, error } = await db.from('leads').insert(row).select('id').single<{ id: string }>();
  if (error) raise(error);
  return data!.id;
}

/** Returns false when no row was changed: the lead doesn't exist for this caller or they may not edit it. */
export async function updateLead(db: SupabaseClient, id: string, patch: Record<string, unknown>): Promise<boolean> {
  const { data, error } = await db.from('leads').update(patch).eq('id', id).select('id');
  if (error) raise(error);
  return (data ?? []).length > 0;
}
