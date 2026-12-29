import type { Context } from 'hono';
import type { Flat } from '@fms/shared/types';
import { flatBookingSchema, flatCancelSchema, flatDocumentSchema, flatDueSchema, flatHoldSchema, flatListSchema, flatPaymentSchema } from '@fms/shared/schemas';
import type { AppEnv } from '../app';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { body, dbOf, idParam } from '../leads/controller';
import { parse } from '../leads/service';

type C = Context<AppEnv>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The database's refusals (hints set by the flat functions) as API errors. */
function fromDb(e: { code?: string; hint?: string | null; message: string }): never {
  if (e.hint === 'NOT_FOUND') throw new ApiError(404, 'NOT_FOUND', e.message === 'Lead not found' ? 'Only this customer’s own salesperson or a manager can do this' : e.message);
  if (e.hint === 'FLAT_TAKEN' || e.hint === 'CLOSED' || e.hint === 'NOT_A_FIT') throw new ApiError(409, e.hint, e.message);
  if (e.hint?.startsWith('FIELD:')) throw new ApiError(422, 'INVALID', e.message, e.hint.slice(6));
  if (e.code === '42501') throw new ApiError(403, 'FORBIDDEN', e.message);
  if (e.code === '22023') throw new ApiError(422, 'INVALID', e.message);
  // The app can be live before the database update that brings the functions.
  if (e.code === 'PGRST202') throw new ApiError(409, 'NOT_READY', 'This is not ready yet. Run the latest database update first.');
  throw new Error(`flats failed: ${e.code}`);
}
async function change(c: C, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const caller = c.get('caller');
  if (!caller.businessId && caller.realRole === 'super_admin') throw new ApiError(403, 'ACT_ON_BEHALF_REQUIRED', 'Act on behalf of this business to make changes');
  const { data, error } = await dbOf(c).rpc(fn, args);
  if (error) fromDb(error);
  return data;
}
const uuid = (value: string, field: string, message: string) => { if (!UUID.test(value)) throw new ApiError(422, 'INVALID', message, field); return value; };

/** Flats, holds and bookings. Every rule (who may, one booking per flat, the 24-hour hold) is in the database functions. */
export const flatsController = {
  list: async (c: C) => {
    const { data, error } = await dbOf(c).rpc('project_flats', { p_project: idParam(c) });
    if (error) fromDb(error);
    return ok(c, data as Flat[]);
  },
  importList: async (c: C) => ok(c, await change(c, 'import_flats', { p_project: idParam(c), p_rows: parse(flatListSchema, await body(c)).rows })),
  remove: async (c: C) => ok(c, await change(c, 'remove_flat', { p_flat: idParam(c) })),
  hold: async (c: C) => ok(c, await change(c, 'hold_flat', { p_flat: idParam(c), p_lead: uuid(parse(flatHoldSchema, await body(c)).leadId, 'leadId', 'Pick a customer') })),
  release: async (c: C) => ok(c, await change(c, 'release_flat', { p_flat: idParam(c) })),
  book: async (c: C) => {
    const i = parse(flatBookingSchema, await body(c));
    return ok(c, await change(c, 'book_flat', { p_flat: idParam(c), p_lead: uuid(i.leadId, 'leadId', 'Pick a customer'), p_price: i.price,
      p_sold_by: uuid(i.soldBy, 'soldBy', 'Pick a team member'), p_received: i.received }), 201);
  },
  cancel: async (c: C) => ok(c, await change(c, 'cancel_flat_booking', { p_booking: idParam(c), p_reason: parse(flatCancelSchema, await body(c)).reason })),
  recordPayment: async (c: C) => {
    const i = parse(flatPaymentSchema, await body(c));
    return ok(c, await change(c, 'record_flat_payment', { p_booking: idParam(c), p_amount: i.amount, p_received_on: i.receivedOn, p_note: i.note }), 201);
  },
  removePayment: async (c: C) => ok(c, await change(c, 'remove_flat_payment', { p_payment: idParam(c) })),
  setDocument: async (c: C) => {
    const i = parse(flatDocumentSchema, await body(c));
    return ok(c, await change(c, 'set_flat_document', { p_booking: idParam(c), p_document: i.document, p_received: i.received }));
  },
  setDue: async (c: C) => {
    const i = parse(flatDueSchema, await body(c));
    return ok(c, await change(c, 'set_instalment_due', { p_instalment: idParam(c), p_due: i.dueOn, p_all: i.all }));
  },
};
