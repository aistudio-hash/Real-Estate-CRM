import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOLIFY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const agentBody = z.object({
  agentId: z.string().trim().regex(BOLIFY_ID, 'Paste the agent id from Bolify'),
  dialerId: z.string().trim().regex(BOLIFY_ID, 'Paste the dialer id from Bolify'),
});
const sendingBody = z.object({
  mode: z.enum(['simulated', 'test'], { message: 'Pick Simulated or Test' }),
  testNumbers: z.array(z.string().regex(/^\+91[6-9]\d{9}$/, 'Enter each test number like +919876543210')).max(10, 'At most 10 test numbers').default([]),
});
const outcomeBody = z.object({
  outcome: z.enum(['interested', 'call_back', 'not_interested', 'unknown'], { message: 'Pick what happened on the call' }),
  note: z.string().max(2000).optional(),
});
// Only these fields are kept from Bolify's end-of-call report (they are the Body Parameters set on the agent's webhook).
const text = (max: number) => z.union([z.string(), z.number().transform(String)]).transform((s) => s.slice(0, max)).optional();
const reportBody = z.object({
  phone_number: text(40), call_outcome: text(120), call_summary: text(2000), sentiment_analysis: text(40), recording_url: text(500), call_duration: text(12),
});
type CallRow = { id: string; status: string; created_at: string; outcome: string | null; summary: string | null; sentiment: string | null;
  recording_url: string | null; duration_sec: number | null; error: string | null; finished_at: string | null };

const dbError = (error: { code: string; message: string; hint?: string }, what: string, field?: string) => {
  if (error.code === '42501') return new ApiError(403, 'FORBIDDEN', 'Only a business admin can set up AI calling');
  if (error.code === '22023') return new ApiError(422, 'INVALID', error.message, field);
  if (error.hint === 'NOT_FOUND') return new ApiError(404, 'NOT_FOUND', error.message);
  return new Error(`${what} failed: ${error.code}`);
};

/** Live AI calls with Bolify: setup, asking for a call, the outcome by hand, and Bolify's report (public, own secret). */
export const callingController = {
  /** Public: no session. Bolify sends its fixed Authorization header; the database checks it as a hash and stores the report first. */
  report: async (c: C) => {
    const id = c.req.param('id') ?? '';
    const secret = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (!UUID.test(id) || !secret) throw new ApiError(401, 'UNAUTHORIZED', 'Not accepted');
    const body = reportBody.safeParse(await c.req.json().catch(() => ({})));
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY)
      .rpc('receive_ai_call_report', { p_hook: id, p_secret: secret, p_payload: body.success ? body.data : {} });
    if (error) throw new Error(`ai call report failed: ${error.code}`);
    if (data === 'refused') throw new ApiError(401, 'UNAUTHORIZED', 'Not accepted');
    // Stored either way (applied, unmatched or failed): Bolify never retries, so it gets a 200 whenever the secret was right.
    return c.json({ success: true as const, data: { accepted: true } }, 200);
  },
  setAgent: async (c: C) => {
    const r = agentBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, String(r.error.issues[0]!.path[0] ?? ''));
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('set_bolify_agent', { p_agent: r.data.agentId, p_dialer: r.data.dialerId })
      .single<{ hook_id: string; secret: string }>();
    if (error) throw dbError(error, 'set bolify agent', 'agentId');
    // The secret is shown once: it goes in the Authorization header of the agent's end-of-call webhook, as "Bearer <secret>".
    return ok(c, { address: `/api/v1/hooks/bolify/${data.hook_id}`, secret: data.secret });
  },
  sending: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('sending_settings').single<{ mode: string; test_numbers: string[] }>();
    if (error) throw dbError(error, 'sending settings');
    return ok(c, { mode: data.mode, testNumbers: data.test_numbers });
  },
  saveSending: async (c: C) => {
    const r = sendingBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, String(r.error.issues[0]!.path[0] ?? ''));
    const { error } = await userDb(c.env, c.get('caller').token).rpc('set_sending_mode', { p_mode: r.data.mode, p_numbers: r.data.testNumbers });
    if (error) throw dbError(error, 'save sending mode', 'testNumbers');
    return ok(c, r.data);
  },
  request: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Lead not found');
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('request_ai_call', { p_lead: id });
    if (error) throw dbError(error, 'request ai call');
    return ok(c, { id: data as string }, 201);
  },
  list: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Lead not found');
    const { data, error } = await userDb(c.env, c.get('caller').token).from('ai_calls')
      .select('id, status, created_at, outcome, summary, sentiment, recording_url, duration_sec, error, finished_at')
      .eq('lead_id', id).order('created_at', { ascending: false }).limit(50);
    if (error) throw new Error(`ai calls read failed: ${error.code}`);
    return ok(c, (data as CallRow[]).map((r) => ({ id: r.id, status: r.status, createdAt: r.created_at, outcome: r.outcome, summary: r.summary,
      sentiment: r.sentiment, recordingUrl: r.recording_url, durationSec: r.duration_sec, error: r.error, finishedAt: r.finished_at })));
  },
  recordOutcome: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Call not found');
    const r = outcomeBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, String(r.error.issues[0]!.path[0] ?? ''));
    const { error } = await userDb(c.env, c.get('caller').token).rpc('record_ai_call_outcome', { p_call: id, p_outcome: r.data.outcome, p_note: r.data.note ?? null });
    if (error) throw dbError(error, 'record ai call outcome', 'outcome');
    return ok(c, { id, outcome: r.data.outcome });
  },
};
