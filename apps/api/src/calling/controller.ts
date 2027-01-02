import type { Context } from 'hono';
import { z } from 'zod';
import { alertText, type Alert } from '@fms/shared/alerts';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { asText } from '../http/fields';
import { leadTakenFirst, refusedLead } from '../leads/service';

type C = Context<AppEnv>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOLIFY_ID = /^[A-Za-z0-9_-]{1,64}$/;
const agentBody = z.object({
  agentId: z.string().trim().regex(BOLIFY_ID, 'Paste the agent id from Bolify'),
  dialerId: z.string().trim().regex(BOLIFY_ID, 'Paste the dialer id from Bolify'),
});
const sendingBody = z.object({
  mode: z.enum(['simulated', 'test', 'live'], { message: 'Pick Off, Test or Real' }),
  testNumbers: z.array(z.string().regex(/^\+91[6-9]\d{9}$/, 'Enter each test number like +919876543210')).max(10, 'At most 10 test numbers').default([]),
});
const outcomeBody = z.object({
  outcome: z.enum(['interested', 'call_back', 'not_interested', 'unknown'], { message: 'Pick what happened on the call' }),
  note: z.string().max(2000).optional(),
});
// Only these fields are kept from Bolify's end-of-call report (they are the Body Parameters set on the agent's webhook).
// One that is there but empty goes on as '': the database sees by which fields are there that the call has ended.
const text = (max: number) => z.unknown().transform((v) => (v === null ? '' : asText(v, max))).optional();
const reportBody = z.object({
  phone_number: text(40), call_outcome: text(120), call_summary: text(2000), sentiment_analysis: text(40), recording_url: text(500), call_duration: text(12),
  // The customer's answers (receive_ai_call_report trims them again and fills the lead's requirements).
  property_type: text(80), budget_min_lakh: text(40), budget_max_lakh: text(40), preferred_location: text(80), purchase_purpose: text(80),
  buying_timeline: text(80), home_loan: text(80), site_visit_time: text(80), callback_time: text(80),
});
const whatsappBody = z.object({
  token: z.string().trim().min(8, 'Paste the access token from the WhatsApp platform').max(2048).regex(/^\S+$/, 'The token has no spaces'),
  apiUrl: z.string().trim().max(300).regex(/^https:\/\/[^\s<>"]{4,}$/, 'The API address must start with https://'),
  phoneNumberId: z.string().trim().regex(BOLIFY_ID, 'Paste the phone number id'),
  language: z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/, 'Use a language code like en or en_US').default('en'),
});
const emailBody = z.object({
  key: z.string().trim().regex(/^re_[A-Za-z0-9_]{8,200}$/, 'Paste the Resend API key (it starts with re_)'),
  from: z.string().trim().min(3).max(200),
  replyTo: z.string().trim().max(200).default(''),
});
const testEmailsBody = z.object({ emails: z.array(z.string().trim().email('Enter each test e-mail address in full')).max(10, 'At most 10 test e-mail addresses') });
type MessagingRow = { whatsapp: boolean; wa_api_url: string | null; wa_phone_number_id: string | null; wa_language: string; email: boolean;
  email_from: string | null; email_reply_to: string | null; test_emails: string[] };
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
  /** Public: the WhatsApp platform checks the address with a GET and echoes back the challenge (its docs spell it "challange"). */
  whatsappVerify: (c: C) => c.text(c.req.query('challange') ?? c.req.query('challenge') ?? c.req.query('hub.challenge') ?? '', 200),
  /** Public: replies and delivery updates. The secret is in the address, because the platform's webhook has no header setting. */
  whatsappEvent: async (c: C) => {
    const id = c.req.param('id') ?? ''; const secret = c.req.param('secret') ?? '';
    if (!UUID.test(id) || !/^[0-9a-f]{64}$/.test(secret)) throw new ApiError(401, 'UNAUTHORIZED', 'Not accepted');
    const raw: unknown = await c.req.json().catch(() => ({}));
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY)
      .rpc('receive_whatsapp_event', { p_hook: id, p_secret: secret, p_payload: raw && typeof raw === 'object' ? raw : {} });
    if (error) throw new Error(`whatsapp event failed: ${error.code}`);
    if (data === 'refused') throw new ApiError(401, 'UNAUTHORIZED', 'Not accepted');
    return c.json({ success: true as const, data: { accepted: true } }, 200);
  },
  messaging: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('messaging_connection').single<MessagingRow>();
    if (error) throw dbError(error, 'messaging connection');
    return ok(c, { whatsapp: data.whatsapp ? { apiUrl: data.wa_api_url, phoneNumberId: data.wa_phone_number_id, language: data.wa_language } : null,
      email: data.email ? { from: data.email_from, replyTo: data.email_reply_to } : null, testEmails: data.test_emails });
  },
  connectWhatsapp: async (c: C) => {
    const r = whatsappBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, String(r.error.issues[0]!.path[0] ?? ''));
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('connect_whatsapp', { p_token: r.data.token, p_api_url: r.data.apiUrl,
      p_phone_number_id: r.data.phoneNumberId, p_language: r.data.language }).single<{ hook_id: string; secret: string }>();
    if (error) throw dbError(error, 'connect whatsapp', 'token');
    // Shown once: this whole address goes in the platform's Channels → Webhook setting.
    return ok(c, { address: `/api/v1/hooks/whatsapp/${data.hook_id}/${data.secret}` });
  },
  connectEmail: async (c: C) => {
    const r = emailBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, String(r.error.issues[0]!.path[0] ?? ''));
    const { error } = await userDb(c.env, c.get('caller').token).rpc('connect_email', { p_key: r.data.key, p_from: r.data.from, p_reply_to: r.data.replyTo });
    if (error) throw dbError(error, 'connect email', 'key');
    return ok(c, { connected: true });
  },
  disconnectMessaging: async (c: C) => {
    const channel = c.req.param('channel');
    if (channel !== 'whatsapp' && channel !== 'email') throw new ApiError(404, 'NOT_FOUND', 'Not found');
    const { error } = await userDb(c.env, c.get('caller').token).rpc('disconnect_messaging', { p_channel: channel });
    if (error) throw dbError(error, 'disconnect messaging');
    return ok(c, { connected: false });
  },
  saveTestEmails: async (c: C) => {
    const r = testEmailsBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, 'emails');
    const { error } = await userDb(c.env, c.get('caller').token).rpc('set_test_emails', { p_emails: r.data.emails });
    if (error) throw dbError(error, 'save test emails', 'emails');
    return ok(c, r.data);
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
  flowSpeed: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('flow_settings').single<{ demo_speed: boolean }>();
    if (error) throw dbError(error, 'follow-up settings');
    return ok(c, { demoSpeed: data.demo_speed });
  },
  saveFlowSpeed: async (c: C) => {
    const r = z.object({ demoSpeed: z.boolean() }).safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', 'Send demoSpeed as true or false', 'demoSpeed');
    const { error } = await userDb(c.env, c.get('caller').token).rpc('set_flow_demo_speed', { p_on: r.data.demoSpeed });
    if (error) throw dbError(error, 'save follow-up speed');
    return ok(c, r.data);
  },
  request: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Lead not found');
    const db = userDb(c.env, c.get('caller').token);
    const { data, error } = await db.rpc('request_ai_call', { p_lead: id });
    if (error?.hint === 'NOT_FOUND') throw await refusedLead(db, id);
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
  /** The business's newest AI calls with the lead's name (row security limits them to leads the caller can see). */
  listAll: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).from('ai_calls')
      .select('id, lead_id, status, created_at, outcome, summary, duration_sec, leads(customer_name)')
      .order('created_at', { ascending: false }).limit(50);
    if (error) throw new Error(`ai calls read failed: ${error.code}`);
    type Row = { id: string; lead_id: string; status: string; created_at: string; outcome: string | null; summary: string | null; duration_sec: number | null;
      leads: { customer_name: string } | null };
    return ok(c, (data as unknown as Row[]).map((r) => ({ id: r.id, leadId: r.lead_id, customerName: r.leads?.customer_name ?? '', status: r.status,
      createdAt: r.created_at, outcome: r.outcome, summary: r.summary, durationSec: r.duration_sec })));
  },
  /** The bell on real data, newest first: requests and recharges, and for a client's people also new leads, AI call results, visits and WhatsApp replies. */
  notifications: async (c: C) => {
    const db = userDb(c.env, c.get('caller').token);
    const [{ data, error }, own] = await Promise.all([db.from('timeline_events')
      .select('id, lead_id, kind, title, at, leads(customer_name)')
      .or('kind.in.(created,ai_call,site_visit),title.like.Replied*').order('at', { ascending: false }).limit(20), db.rpc('my_alerts')]);
    if (error) throw new Error(`notifications read failed: ${error.code}`);
    if (own.error && own.error.code !== 'PGRST202') throw new Error(`alerts read failed: ${own.error.code}`);  // PGRST202: 20270102000100 has not been run yet
    const { amuwa, alerts } = (own.data ?? { amuwa: false, alerts: [] }) as { amuwa: boolean; alerts: Alert[] };
    type Row = { id: string; lead_id: string; kind: string; title: string; at: string; leads: { customer_name: string } | null };
    // Each has its own limit: a busy day of leads must not push out an answer from Amuwa.
    return ok(c, [...alerts.map((a) => { const t = alertText(a); return { id: a.id, leadId: null, customerName: t.from, kind: a.what, title: t.text, at: a.at, link: t.link }; }),
      ...(amuwa ? [] : (data as unknown as Row[])).map((r) => ({ id: r.id, leadId: r.lead_id, customerName: r.leads?.customer_name ?? '', kind: r.kind, title: r.title, at: r.at }))]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)));
  },
  /** The Inbox on real data: the WhatsApp and e-mail lines of every lead the caller may see (sent, and WhatsApp replies). */
  inbox: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).from('timeline_events')
      // timeline_events has no created_at: the time of an event is `at` (asking for created_at made every Inbox load fail).
      .select('id, lead_id, kind, title, body, at, leads(customer_name)')
      .in('kind', ['whatsapp', 'email']).order('at', { ascending: false }).order('id').limit(300);
    if (error) throw new Error(`inbox read failed: ${error.code}`);
    type Row = { id: string; lead_id: string; kind: 'whatsapp' | 'email'; title: string; body: string | null; at: string; leads: { customer_name: string } | null };
    return ok(c, (data as unknown as Row[]).map((r) => ({ id: r.id, leadId: r.lead_id, customerName: r.leads?.customer_name ?? '', channel: r.kind,
      title: r.title, body: r.body, at: r.at, inbound: r.title.startsWith('Replied') })));
  },
  recordOutcome: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!UUID.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Call not found');
    const r = outcomeBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, String(r.error.issues[0]!.path[0] ?? ''));
    const db = userDb(c.env, c.get('caller').token);
    const { error } = await db.rpc('record_ai_call_outcome', { p_call: id, p_outcome: r.data.outcome, p_note: r.data.note ?? null });
    if (error?.hint === 'NOT_FOUND') await leadTakenFirst(db, 'ai_calls', id);
    if (error) throw dbError(error, 'record ai call outcome', 'outcome');
    return ok(c, { id, outcome: r.data.outcome });
  },
};
