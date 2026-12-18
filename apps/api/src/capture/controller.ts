import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { fromGoogleAds } from './google';

type C = Context<AppEnv>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONNECTABLE = ['3D website', 'Meta Ads', '99acres', 'Google Ads', 'MagicBricks', 'Housing.com', 'Website chat'] as const;
const sourceBody = z.object({ name: z.enum(CONNECTABLE, { message: 'Pick a source' }), projectId: z.string().regex(UUID, 'Pick a project').optional() });
// Only these fields are kept from what a portal sends; anything else is dropped before it is stored.
const capturePayload = z.object({
  name: z.string().max(200).optional(), phone: z.union([z.string().max(40), z.number().transform(String)]).optional(), email: z.string().max(200).optional(),
  project: z.string().max(120).optional(), message: z.string().max(2000).optional(),
});
const importBody = z.object({ rows: z.array(z.unknown()).min(1, 'The file has no rows').max(2000, 'Import at most 2000 rows at a time') });
const refused = () => new ApiError(401, 'UNAUTHORIZED', 'Not accepted');

type StatRow = { name: string; channel: string; status: string; source_id: string | null; leads_30d: number; qualified_pct: number; last_lead_at: string | null };

/** Lead capture (phase 2): the private address portals and ads post to, and the sources page. */
export const captureController = {
  /** Public: no session. The secret travels as a Bearer token and is checked (as a hash) by the database. */
  capture: async (c: C) => {
    const id = c.req.param('id') ?? '';
    const raw: unknown = await c.req.json().catch(() => ({}));
    const google = fromGoogleAds(raw);  // Google Ads sends its key in the body instead of the header
    const secret = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1] ?? google?.secret;
    if (!UUID.test(id) || !secret) throw refused();
    const body = capturePayload.safeParse(google ? google.payload : raw);
    // Google's "Send test data" only checks the address and key: an empty payload is checked, then refused as invalid, never saved as a lead.
    const payload = google?.test || !body.success ? {} : body.data;
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY).rpc('capture_lead', { p_source: id, p_secret: secret, p_payload: payload })
      .single<{ result: 'created' | 'duplicate' | 'refused' | 'invalid'; lead_id: string | null }>();
    if (error) throw new Error(`capture failed: ${error.code}`);
    if (data.result === 'refused') throw refused();
    if (google) return c.json({ success: true as const, data: { accepted: true } }, 200);  // Google wants 200, also for its test
    if (data.result === 'invalid') throw new ApiError(422, 'INVALID', 'A name and a mobile number are needed (with its country code if outside India)');
    // New or already known: the same answer, so the address can't be used to test which numbers are customers.
    return c.json({ success: true as const, data: { accepted: true } }, 202);
  },
  /** Public: a page builder (an n8n workflow) sets the website link of the source's project, with the source's secret. */
  website: async (c: C) => {
    const id = c.req.param('id') ?? '';
    const secret = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!UUID.test(id) || !secret) throw refused();
    const body = (await c.req.json().catch(() => ({}))) as { url?: unknown };
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY)
      .rpc('set_project_website', { p_source: id, p_secret: secret, p_url: typeof body.url === 'string' ? body.url : '' });
    if (error) throw new Error(`set website failed: ${error.code}`);
    if (data === 'refused') throw refused();
    if (data === 'invalid') throw new ApiError(422, 'INVALID', 'Send a link that starts with https://', 'url');
    return ok(c, { saved: true });
  },
  /** Public: a project landing page's form. The visitor's choices travel in the message. */
  landing: async (c: C) => {
    const projectId = c.req.param('projectId') ?? '';
    const body = capturePayload.safeParse(await c.req.json().catch(() => ({})));
    if (!UUID.test(projectId) || !body.success) throw new ApiError(422, 'INVALID', 'Enter your name and mobile number');
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY).rpc('capture_landing_lead', { p_project: projectId, p_payload: body.data })
      .single<{ result: 'created' | 'duplicate' | 'refused' | 'invalid'; lead_id: string | null }>();
    if (error) throw new Error(`landing capture failed: ${error.code}`);
    if (data.result === 'refused') throw new ApiError(404, 'NOT_FOUND', 'This page is not taking enquiries right now');
    if (data.result === 'invalid') throw new ApiError(422, 'INVALID', 'Enter your name and mobile number');
    return c.json({ success: true as const, data: { accepted: true } }, 202);
  },
  list: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('lead_source_stats');
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Lead sources are for people in a business'); throw new Error(`sources failed: ${error.code}`); }
    return ok(c, (data as StatRow[]).map((s) => ({ id: s.source_id ?? s.name, name: s.name, channel: s.channel, status: s.status, leads30d: s.leads_30d,
      qualifiedPct: s.qualified_pct, lastLead: s.last_lead_at })));
  },
  deactivate: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Source not found');
    const { error } = await userDb(c.env, c.get('caller').token).rpc('deactivate_lead_source', { p_source: id });
    if (error) {
      if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can turn off lead sources');
      if (error.code === '22023') throw new ApiError(404, 'NOT_FOUND', 'Source not found');
      throw new Error(`deactivate source failed: ${error.code}`);
    }
    return ok(c, { id, active: false });
  },
  /** A file read in the browser (CSV, Excel, Google Sheet): its rows go through the capture checks as leads of a connected source. */
  importRows: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Source not found');
    const r = importBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, 'rows');
    // Each row keeps only the known fields (the database trims them); anything else becomes {} so row numbers still match the file.
    const rows = r.data.rows.map((x) => { const p = capturePayload.safeParse(x); return p.success ? p.data : {}; });
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('import_leads', { p_source: id, p_rows: rows });
    if (error) {
      if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin or sales manager can import leads');
      if (error.code === '22023') throw new ApiError(422, 'INVALID', error.message, 'rows');
      throw new Error(`import failed: ${error.code}`);
    }
    return ok(c, data as { created: number; duplicate: number; invalid: number; invalidRows: number[] });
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
