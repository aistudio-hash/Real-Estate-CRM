import type { Context } from 'hono';
import { z } from 'zod';
import { businessSettingsSchema, inviteSchema, memberActiveSchema, teamSettingsSchema } from '@fms/shared/schemas';
import { idParam } from '../leads/controller';
import { parse } from '../leads/service';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;
type MemberRow = { id: string; name: string; email: string | null; role: string; status: string; mfa_enabled: boolean; last_sign_in_at: string | null; open_leads: number };

// Any provider: Bolna, Retell AI and Vapi have cards, anything else is typed by name ('' = none yet).
const providerSchema = z.object({ provider: z.string().trim().max(60).refine((p) => p === '' || (p.length >= 2 && !/[<>\p{Cc}]/u.test(p)), 'Type the provider’s name') });
const connectionSchema = z.object({
  key: z.string().trim().min(8, 'Paste the API key from your provider’s dashboard').max(512).regex(/^\S+$/, 'The API key has no spaces'),
  phone: z.string().transform((s) => s.replace(/[\s()-]/g, '')).pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Enter the number with its country code, like +919876543210')),
  apiUrl: z.string().trim().max(300).refine((u) => u === '' || /^https:\/\/[^\s<>"]{4,}$/.test(u), 'The API address must start with https://').default(''),
});
type ConnectionRow = { connected: boolean; phone: string | null; key_hint: string | null; api_url: string | null; connected_at: string | null };
const callingError = (error: { code: string; message: string }, what: string, field?: string) => {
  if (error.code === '42501') return new ApiError(403, 'FORBIDDEN', 'Only a business admin can set up AI calling');
  if (error.code === '22023') return new ApiError(422, 'INVALID', error.message, field);
  return new Error(`${what} failed: ${error.code}`);
};

const memberError = (error: { code: string; message: string; hint?: string }) => {
  if (error.code === '42501') return new ApiError(403, 'FORBIDDEN', error.message);
  if (error.hint === 'NOT_FOUND') return new ApiError(404, 'NOT_FOUND', error.message);
  if (error.code === '22023' || error.hint?.startsWith('FIELD:')) return new ApiError(422, 'INVALID', error.message);
  return new Error(`team change failed: ${error.code}`);
};

const forbidden = () => new ApiError(403, 'FORBIDDEN', 'Only admins and managers can see team settings');

/** The team page: people with their two-step status and open leads, and how new leads are shared. */
export const workspaceController = {
  /** The signed-in person's own business, so the screens can name it (the business list is Super Admin only). */
  business: async (c: C) => {
    const caller = c.get('caller');
    if (!caller.businessId) throw new ApiError(404, 'NOT_FOUND', 'No business for this account');
    const { data, error } = await userDb(c.env, caller.token).from('businesses').select('id, name, city, status').eq('id', caller.businessId).single();
    if (error) throw new Error(`business read failed: ${error.code}`);
    return ok(c, data);
  },
  team: async (c: C) => {
    const caller = c.get('caller');
    const db = userDb(c.env, caller.token);
    const { data: rows, error } = await db.rpc('business_team');
    if (error) { if (error.code === '42501') throw forbidden(); throw new Error(`team read failed: ${error.code}`); }
    const data = rows as MemberRow[];
    const { data: b, error: bError } = await db.from('businesses').select('assignment_rule, max_open_leads, user_limit').eq('id', caller.businessId!).single();
    if (bError) throw new Error(`team settings read failed: ${bError.code}`);
    const { data: invites, error: iError } = await db.from('team_invites').select('id, email, full_name, role, status').eq('business_id', caller.businessId!);
    if (iError) throw new Error(`invites read failed: ${iError.code}`);
    const invitedIds = new Set<string>();  // people added by an invite who have not signed in yet
    const sentEmails = new Set((invites ?? []).filter((i) => i.status === 'sent').map((i) => i.email));
    for (const m of data) if (m.email && sentEmails.has(m.email.toLowerCase()) && !m.last_sign_in_at) invitedIds.add(m.id);
    return ok(c, {
      members: [
        ...data.map((m) => ({ id: m.id, name: m.name, email: m.email ?? '', role: m.role, businessId: caller.businessId,
          status: m.status !== 'active' ? 'disabled' : invitedIds.has(m.id) ? 'invited' : 'active', mfaEnabled: m.mfa_enabled, lastActive: m.last_sign_in_at })),
        // Still in the queue, or given up on: the admin sees both and can take them back.
        ...(invites ?? []).filter((i) => i.status !== 'sent').map((i) => ({ id: i.id, name: i.full_name, email: i.email, role: i.role, businessId: caller.businessId,
          status: i.status === 'failed' ? 'invite_failed' : 'invite_waiting', mfaEnabled: false, lastActive: null })),
      ],
      settings: { rule: b.assignment_rule, maxOpenLeads: b.max_open_leads }, places: b.user_limit,
      openLeads: Object.fromEntries(data.map((m) => [m.id, m.open_leads])),
    });
  },
  /** The business admin invites someone: queued here, sent by the background job (jobs/invites.ts). */
  invite: async (c: C) => {
    const caller = c.get('caller');
    const i = parse(inviteSchema, await c.req.json().catch(() => null));
    const { data, error } = await userDb(c.env, caller.token).rpc('invite_team_member', { p_name: i.name, p_email: i.email, p_role: i.role });
    if (error) {
      if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can invite people');
      if (error.hint?.startsWith('FIELD:')) throw new ApiError(422, 'INVALID', error.message, error.hint.slice(6));
      throw new Error(`invite failed: ${error.code}`);
    }
    return ok(c, { id: data as string, name: i.name.trim(), email: i.email.trim().toLowerCase(), role: i.role, businessId: caller.businessId, status: 'invited', mfaEnabled: false, lastActive: null }, 201);
  },
  cancelInvite: async (c: C) => {
    const { error } = await userDb(c.env, c.get('caller').token).rpc('cancel_invite', { p_invite: idParam(c) });
    if (error) throw memberError(error);
    return ok(c, null);
  },
  /** Someone leaves (their leads go to `leadsTo`, or wait for an owner) or comes back. */
  setMemberActive: async (c: C) => {
    const i = parse(memberActiveSchema, await c.req.json().catch(() => null));
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('set_member_active', { p_member: idParam(c), p_active: i.active, p_leads_to: i.leadsTo || null });
    if (error) throw memberError(error);
    return ok(c, { moved: data as number });
  },
  saveSettings: async (c: C) => {
    const r = teamSettingsSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) { const issue = r.error.issues[0]!; throw new ApiError(422, 'INVALID', issue.message, issue.path.length ? String(issue.path[0]) : undefined); }
    const { error } = await userDb(c.env, c.get('caller').token).rpc('save_team_settings', { p_rule: r.data.rule, p_max_open_leads: r.data.maxOpenLeads });
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can change team settings'); throw new Error(`team settings failed: ${error.code}`); }
    return ok(c, r.data);
  },
  settings: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('business_settings');
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Business settings are for people in a business'); throw new Error(`settings read failed: ${error.code}`); }
    return ok(c, data);
  },
  saveBusinessSettings: async (c: C) => {
    const r = businessSettingsSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) { const issue = r.error.issues[0]!; throw new ApiError(422, 'INVALID', issue.message, issue.path.length ? String(issue.path[0]) : undefined); }
    // The form allows a number with or without +91; the database keeps one form.
    const supportPhone = r.data.supportPhone.replace(/^(?=\d)/, '+91');
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('save_business_settings', { p: { ...r.data, supportPhone } });
    if (error) {
      if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can change business settings');
      if (error.code === '23514') throw new ApiError(422, 'INVALID', 'Check the hours and numbers and try again');
      throw new Error(`settings save failed: ${error.code}`);
    }
    return ok(c, data);
  },
  /** AI calling step 1: which voice agent provider the business picked for phase 5 ('' = none yet). Nothing calls out. */
  callingProvider: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('calling_provider');
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'The calling provider is for people in a business'); throw new Error(`calling provider read failed: ${error.code}`); }
    return ok(c, { provider: data });
  },
  saveCallingProvider: async (c: C) => {
    const r = providerSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, 'provider');
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('save_calling_provider', { p: r.data.provider });
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can pick the calling provider'); throw new Error(`calling provider save failed: ${error.code}`); }
    return ok(c, { provider: data });
  },
  /** AI calling step 2: the provider's API key (kept in Vault, never returned) and the number to call from. Nothing calls out. */
  callingConnection: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('calling_connection').single<ConnectionRow>();
    if (error) throw callingError(error, 'calling connection read');
    return ok(c, data.connected ? { phone: data.phone, keyHint: data.key_hint, apiUrl: data.api_url, connectedAt: data.connected_at } : null);
  },
  connectCalling: async (c: C) => {
    const r = connectionSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, String(r.error.issues[0]!.path[0] ?? ''));
    const { error } = await userDb(c.env, c.get('caller').token).rpc('connect_calling', { p_key: r.data.key, p_phone: r.data.phone, p_api_url: r.data.apiUrl });
    if (error) throw callingError(error, 'connect calling', 'key');
    return ok(c, { connected: true });
  },
  disconnectCalling: async (c: C) => {
    const { error } = await userDb(c.env, c.get('caller').token).rpc('disconnect_calling');
    if (error) throw callingError(error, 'disconnect calling');
    return ok(c, { connected: false });
  },
  /** System health: the checks the FMS can make today (admins and managers). */
  health: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('system_health');
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only admins and managers can see system health'); throw new Error(`system health failed: ${error.code}`); }
    return ok(c, data);
  },
};
