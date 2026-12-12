import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONNECTABLE = ['3D website', 'Meta Ads', '99acres', 'Google Ads', 'MagicBricks', 'Housing.com', 'Website chat'] as const;
const sourceBody = z.object({ name: z.enum(CONNECTABLE, { message: 'Pick a source' }), projectId: z.string().regex(UUID, 'Pick a project').optional() });
// Only these fields are kept from what a portal sends; anything else is dropped before it is stored.
const capturePayload = z.object({
  name: z.string().max(200).optional(), phone: z.string().max(40).optional(), email: z.string().max(200).optional(),
  project: z.string().max(120).optional(), message: z.string().max(2000).optional(),
});
const refused = () => new ApiError(401, 'UNAUTHORIZED', 'Not accepted');

type StatRow = { name: string; channel: string; status: string; source_id: string | null; leads_30d: number; qualified_pct: number; last_lead_at: string | null };

/** Lead capture (phase 2): the private address portals and ads post to, and the sources page. */
export const captureController = {
  /** Public: no session. The secret travels as a Bearer token and is checked (as a hash) by the database. */
  capture: async (c: C) => {
    const id = c.req.param('id') ?? '';
    const secret = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!UUID.test(id) || !secret) throw refused();
    const body = capturePayload.safeParse(await c.req.json().catch(() => ({})));
    const payload = body.success ? body.data : {};
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY).rpc('capture_lead', { p_source: id, p_secret: secret, p_payload: payload })
      .single<{ result: 'created' | 'duplicate' | 'refused' | 'invalid'; lead_id: string | null }>();
    if (error) throw new Error(`capture failed: ${error.code}`);
    if (data.result === 'refused') throw refused();
    if (data.result === 'invalid') throw new ApiError(422, 'INVALID', 'A name and a 10-digit Indian mobile number are needed');
    return ok(c, { result: data.result, leadId: data.lead_id }, data.result === 'created' ? 201 : 200);
  },
  list: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('lead_source_stats');
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Lead sources are for people in a business'); throw new Error(`sources failed: ${error.code}`); }
    return ok(c, (data as StatRow[]).map((s) => ({ id: s.source_id ?? s.name, name: s.name, channel: s.channel, status: s.status, leads30d: s.leads_30d,
      qualifiedPct: s.qualified_pct, lastLead: s.last_lead_at })));
  },
  create: async (c: C) => {
    const r = sourceBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) { const issue = r.error.issues[0]!; throw new ApiError(422, 'INVALID', issue.message, issue.path.length ? String(issue.path[0]) : undefined); }
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('create_lead_source', { p_name: r.data.name, p_project: r.data.projectId ?? null })
      .single<{ id: string; secret: string }>();
    if (error) {
      if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can add lead sources');
      if (error.code === '22023') throw new ApiError(422, 'INVALID', error.message, 'projectId');
      throw new Error(`create source failed: ${error.code}`);
    }
    return ok(c, { id: data.id, name: r.data.name, secret: data.secret, address: `/api/v1/capture/${data.id}` }, 201);
  },
};
