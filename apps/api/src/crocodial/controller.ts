import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;
type StatusRow = { connected: boolean; connected_at: string | null; last_synced_at: string | null; last_error: string | null; syncing: boolean;
  staff: { employeeId: number; name: string; email: string | null; profileId: string | null }[] };
const tokenBody = z.object({ token: z.string().trim().min(10, 'Paste the token from Crocodial').max(512) });
const staffBody = z.object({ profileId: z.string().uuid('Pick someone in your team').nullable() });

/** Crocodial (staff calling app): the business admin connects it; the database itself syncs every 10 minutes. */
export const crocodialController = {
  status: async (c: C) => {
    const { data, error } = await userDb(c.env, c.get('caller').token).rpc('crocodial_status').single<StatusRow>();
    if (error) throw dbError(error, 'crocodial status');
    return ok(c, { connected: data.connected, connectedAt: data.connected_at, lastSyncedAt: data.last_synced_at, lastError: data.last_error,
      syncing: data.syncing, staff: data.staff });
  },
  connect: async (c: C) => {
    const r = tokenBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, 'token');
    const { error } = await userDb(c.env, c.get('caller').token).rpc('connect_crocodial', { p_token: r.data.token });
    if (error) throw dbError(error, 'connect crocodial', 'token');
    return ok(c, { connected: true });
  },
  disconnect: async (c: C) => {
    const { error } = await userDb(c.env, c.get('caller').token).rpc('disconnect_crocodial');
    if (error) throw dbError(error, 'disconnect crocodial');
    return ok(c, { connected: false });
  },
  matchStaff: async (c: C) => {
    const employee = Number(c.req.param('employeeId'));
    if (!Number.isSafeInteger(employee) || employee <= 0) throw new ApiError(404, 'NOT_FOUND', 'Staff member not found');
    const r = staffBody.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, 'profileId');
    const { error } = await userDb(c.env, c.get('caller').token).rpc('match_crocodial_staff', { p_employee: employee, p_profile: r.data.profileId });
    if (error) throw dbError(error, 'match crocodial staff', 'profileId');
    return ok(c, { employeeId: employee, profileId: r.data.profileId });
  },
};

function dbError(error: { code: string; message: string }, what: string, field?: string) {
  if (error.code === '42501') return new ApiError(403, 'FORBIDDEN', 'Only a business admin can manage the Crocodial connection');
  if (error.code === '22023') return new ApiError(422, 'INVALID', error.message, field);
  return new Error(`${what} failed: ${error.code}`);
}
