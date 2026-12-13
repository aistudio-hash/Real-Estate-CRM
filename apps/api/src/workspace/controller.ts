import type { Context } from 'hono';
import { z } from 'zod';
import { businessSettingsSchema, inviteSchema, teamSettingsSchema } from '@fms/shared/schemas';
import { parse } from '../leads/service';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;
type MemberRow = { id: string; name: string; email: string | null; role: string; status: string; mfa_enabled: boolean; last_sign_in_at: string | null; open_leads: number };

const providerSchema = z.object({ provider: z.enum(['', 'bolna', 'retell', 'vapi']) });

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
    const { data: b, error: bError } = await db.from('businesses').select('assignment_rule, max_open_leads').eq('id', caller.businessId!).single();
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
        ...(invites ?? []).filter((i) => i.status === 'queued' || i.status === 'sending').map((i) => ({ id: i.id, name: i.full_name, email: i.email, role: i.role, businessId: caller.businessId,
          status: 'invited', mfaEnabled: false, lastActive: null })),
      ],
      settings: { rule: b.assignment_rule, maxOpenLeads: b.max_open_leads },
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
    const supportPhone = r.data.supportPhone.startsWith('+91') ? r.data.supportPhone : `+91${r.data.supportPhone}`;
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
    if (!r.success) throw new ApiError(422, 'INVALID', 'Pick Bolna, Retell or Vapi', 'provider');
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('save_calling_provider', { p: r.data.provider });
    if (error) { if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can pick the calling provider'); throw new Error(`calling provider save failed: ${error.code}`); }
    return ok(c, { provider: data });
  },
};
