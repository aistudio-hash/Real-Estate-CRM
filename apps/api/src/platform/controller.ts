import type { Context } from 'hono';
import type { PostgrestError } from '@supabase/supabase-js';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { idParam } from '../leads/controller';
import { dayInIndia } from '../leads/mappers';
import { teamMemberSchema } from '@fms/shared/billing';
import { adminInviteSchema } from '@fms/shared/schemas';
import { websiteRequestUpdateSchema } from '@fms/shared/website-details';

type C = Context<AppEnv>;
const db = (c: C) => userDb(c.env, c.get('caller').token);

type BusinessRow = {
  id: string; name: string; city: string; status: 'active' | 'suspended'; legal_name: string | null; plan: string; owner_name: string | null;
  owner_email: string | null; languages: string[]; suspended_reason: string | null; created_at: string; people?: number; projects?: number; leads_this_month?: number;
};

/** In the shape the screens already use (BusinessDetail). AI minutes stay 0 until AI calling is connected (phase 5). */
const toBusiness = (b: BusinessRow) => ({
  id: b.id, name: b.name, city: b.city, status: b.status, legalName: b.legal_name ?? b.name, ownerName: b.owner_name ?? '',
  ownerEmail: b.owner_email ?? '', plan: b.plan, createdAt: dayInIndia(b.created_at), users: b.people ?? 0, projects: b.projects ?? 0,
  leadsThisMonth: b.leads_this_month ?? 0, aiMinutesThisMonth: 0, health: b.status === 'suspended' ? 'blocked' : 'healthy',
  healthNote: b.suspended_reason ?? undefined, languages: b.languages,
});

/** Database refusals in plain words: not allowed, bad input, not found. */
export function platformError(e: PostgrestError): never {
  if (e.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only the Super Admin can do this');
  if (e.hint?.startsWith('FIELD:')) throw new ApiError(422, 'INVALID', e.message, e.hint.slice(6));
  if (e.code === '22023') throw new ApiError(422, 'INVALID', e.message);
  if (e.hint === 'NOT_FOUND') throw new ApiError(404, 'NOT_FOUND', e.message);
  throw new Error(`platform call failed: ${e.code} ${e.message}`);
}

const businessBody = z.object({
  name: z.string().trim().min(2, 'Give the business a name').max(80), city: z.string().trim().min(2, 'Add a city').max(60),
  legalName: z.string().trim().max(120).optional().default(''), plan: z.enum(['Standard', 'Growth', 'Enterprise']).default('Standard'),
  ownerName: z.string().trim().max(80).optional().default(''), ownerEmail: z.union([z.literal(''), z.string().trim().email('Check the e-mail address')]).optional().default(''),
  languages: z.array(z.enum(['Hindi', 'English', 'Marathi', 'Gujarati'])).min(1, 'Pick at least one language').default(['English', 'Hindi']),
});
const statusBody = z.object({ status: z.enum(['active', 'suspended']), reason: z.string().trim().max(200).optional() });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const actingBody = z.object({ businessId: z.string().regex(UUID, 'Pick a business'), reason: z.string().trim().max(200) });

export async function parse<T extends z.ZodTypeAny>(c: C, schema: T): Promise<z.infer<T>> {
  const r = schema.safeParse(await c.req.json().catch(() => ({})));
  if (r.success) return r.data;
  const issue = r.error.issues[0]!;
  throw new ApiError(422, 'INVALID', issue.message, issue.path.length ? String(issue.path[0]) : undefined);
}

async function listBusinesses(c: C) {
  const { data, error } = await db(c).rpc('platform_businesses');
  if (error) platformError(error);
  return (data as BusinessRow[]).map(toBusiness);
}

/** Super Admin: businesses, people, audit and acting on behalf. Every rule is checked again by the database. */
export const platformController = {
  businesses: async (c: C) => ok(c, await listBusinesses(c)),
  business: async (c: C) => {
    const b = (await listBusinesses(c)).find((x) => x.id === c.req.param('id'));
    if (!b) throw new ApiError(404, 'NOT_FOUND', 'Business not found');
    return ok(c, b);
  },
  createBusiness: async (c: C) => {
    const i = await parse(c, businessBody);
    const { data, error } = await db(c).rpc('create_business', { p_name: i.name, p_city: i.city, p_legal_name: i.legalName, p_plan: i.plan,
      p_owner_name: i.ownerName, p_owner_email: i.ownerEmail, p_languages: i.languages }).single<BusinessRow>();
    // The owner is invited in the same step: what is wrong with the invite is shown on the owner's own field.
    if (error) platformError({ ...error, hint: error.hint?.replace('FIELD:email', 'FIELD:ownerEmail').replace('FIELD:name', 'FIELD:ownerName') } as PostgrestError);
    return ok(c, toBusiness(data), 201);
  },
  setStatus: async (c: C) => {
    const i = await parse(c, statusBody);
    const { data, error } = await db(c).rpc('set_business_status', { p_business: c.req.param('id'), p_status: i.status, p_reason: i.reason ?? null }).single<BusinessRow>();
    if (error) platformError(error);
    return ok(c, toBusiness(data));
  },
  users: async (c: C) => {
    const businessId = c.req.query('businessId');
    const { data, error } = await db(c).rpc('platform_users', { p_business: businessId && UUID.test(businessId) ? businessId : null });
    if (error) platformError(error);
    return ok(c, (data as { id: string; name: string; email: string | null; role: string; business_id: string | null; status: string; mfa_enabled: boolean; last_sign_in_at: string | null }[])
      .map((u) => ({ id: u.id, name: u.name, email: u.email ?? '', role: u.role, businessId: u.business_id, status: u.status === 'active' ? 'active' : 'disabled',
        mfaEnabled: u.mfa_enabled, lastActive: u.last_sign_in_at })));
  },
  audit: async (c: C) => {
    if (c.get('caller').access !== 'full') throw new ApiError(403, 'FORBIDDEN', 'Only the Super Admin can do this');
    const { data, error } = await db(c).from('audit_events').select('id, at, action, target, severity, actor:profiles(full_name)').order('at', { ascending: false }).limit(200);
    if (error) platformError(error);
    return ok(c, (data as unknown as { id: string; at: string; action: string; target: string; severity: string; actor: { full_name: string } | null }[])
      .map((e) => ({ id: e.id, at: e.at, actor: e.actor?.full_name ?? 'System', action: e.action, target: e.target, severity: e.severity })));
  },
  /** Amuwa's own people. Only full access gets here; the database refuses the rest, and keeps one person with full access. */
  team: async (c: C) => {
    const { data, error } = await db(c).rpc('amuwa_team');
    if (error) platformError(error);
    return ok(c, (data as { id: string; name: string; email: string | null; access: string; client_ids: string[]; status: string }[])
      .map((m) => ({ id: m.id, name: m.name, email: m.email ?? '', access: m.access, clientIds: m.client_ids, status: m.status })));
  },
  addTeamMember: async (c: C) => {
    const i = await parse(c, teamMemberSchema);
    const { data, error } = await db(c).rpc('invite_amuwa_member', { p_name: i.name, p_email: i.email, p_access: i.access, p_clients: i.clientIds });
    if (error) platformError(error);
    return ok(c, { ...i, id: data as string, status: 'invited' }, 201);
  },
  setTeamMember: async (c: C) => {
    const i = await parse(c, teamMemberSchema.pick({ access: true, clientIds: true }).extend({ active: z.boolean() }));
    const { error } = await db(c).rpc('set_amuwa_member', { p_id: idParam(c), p_access: i.access, p_clients: i.clientIds, p_active: i.active });
    if (error) platformError(error);
    return ok(c, null);
  },
  invites: async (c: C) => {
    const { data, error } = await db(c).rpc('platform_invites', { p_business: idParam(c) });
    if (error) platformError(error);
    return ok(c, (data as { id: string; name: string; email: string; status: string; error: string | null }[])
      .map((i) => ({ id: i.id, name: i.name, email: i.email, status: i.status === 'failed' ? 'failed' : 'waiting', error: i.error ?? '' })));
  },
  inviteAdmin: async (c: C) => {
    const i = await parse(c, adminInviteSchema);
    const { error } = await db(c).rpc('platform_invite_admin', { p_business: idParam(c), p_name: i.name, p_email: i.email });
    if (error) platformError(error);
    return ok(c, null, 201);
  },
  websiteRequests: async (c: C) => {
    const { data, error } = await db(c).rpc('platform_website_requests');
    if (error) platformError(error);
    return ok(c, data);
  },
  setWebsiteRequest: async (c: C) => {
    const i = await parse(c, websiteRequestUpdateSchema);
    const { error } = await db(c).rpc('set_website_request', { p_request: idParam(c), p_status: i.status, p_url: i.url });
    if (error) platformError(error);
    return ok(c, null);
  },
  startActing: async (c: C) => {
    const i = await parse(c, actingBody);
    const { data, error } = await db(c).rpc('start_acting', { p_business: i.businessId, p_reason: i.reason }).single<{ business_id: string; expires_at: string }>();
    if (error) platformError(error);
    return ok(c, { businessId: data.business_id, until: data.expires_at });
  },
  stopActing: async (c: C) => {
    const { error } = await db(c).rpc('stop_acting');
    if (error) platformError(error);
    return ok(c, { stopped: true });
  },
};
