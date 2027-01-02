import type { Context } from 'hono';
import type { PostgrestError } from '@supabase/supabase-js';
import { z } from 'zod';
import { balanceOf, chargeSchema, declineSchema, paymentSchema, planSchema, receivedIn, rechargeRequestSchema, renewSchema, type BillEntry, type ClientAccount, type ClientPackage } from '@fms/shared/billing';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { idParam } from '../leads/controller';
import { dayInIndia } from '../leads/mappers';
import { parse, platformError } from '../platform/controller';

type C = Context<AppEnv>;
/** One database function, as the signed-in person: it checks the level (20261231000500_billing.sql). */
export async function run<T = null>(c: C, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await userDb(c.env, c.get('caller').token).rpc(name, args);
  if (error) refuse(error);
  return data as T;
}
function refuse(e: PostgrestError): never {
  if (e.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'You do not have access to this');
  return platformError(e);
}

type AccountFacts = Omit<ClientPackage, 'requests'> & { businessId: string; monthlyFee: number; entries: BillEntry[] };

/** Bills and packages of Amuwa's clients, and the client's own package. Nothing here stops access, messages or calls. */
export const billingController = {
  accounts: async (c: C) => {
    const today = dayInIndia(new Date().toISOString());
    return ok(c, (await run<AccountFacts[]>(c, 'billing_accounts')).map(({ entries, users, ...a }): ClientAccount =>
      ({ ...a, userLimit: users.included, balance: balanceOf(entries, today), receivedThisMonth: receivedIn(entries, today.slice(0, 7)) })));
  },
  // Newest first, as the list shows them.
  entries: async (c: C) => ok(c, (await run<BillEntry[]>(c, 'billing_entries', { p_business: idParam(c) })).reverse()),
  requests: async (c: C) => ok(c, await run(c, 'billing_requests')),
  savePlan: async (c: C) => {
    const i = await parse(c, planSchema);
    return ok(c, await run(c, 'save_package', { p_business: idParam(c), p_fee: i.monthlyFee, p_users: i.userLimit, p_messages: i.messages, p_calls: i.calls, p_pages: i.pages, p_crocodial: i.crocodialUsers }));
  },
  renew: async (c: C) => {
    const i = await parse(c, renewSchema);
    return ok(c, await run(c, 'renew_package', { p_business: idParam(c), p_starts: i.startsOn, p_ends: i.endsOn, p_amount: i.amount, p_due: i.due }), 201);
  },
  addCharge: async (c: C) => {
    const i = await parse(c, z.intersection(chargeSchema, z.object({ requestId: z.guid().optional() })));
    return ok(c, await run(c, 'add_charge', { p_business: idParam(c), p_kind: i.kind, p_amount: i.amount, p_due: i.due, p_credits: i.credits, p_note: i.note, p_request: i.requestId ?? null }), 201);
  },
  addPayment: async (c: C) => {
    const i = await parse(c, paymentSchema);
    return ok(c, await run(c, 'add_payment', { p_business: idParam(c), p_amount: i.amount, p_on: i.on, p_method: i.method, p_reference: i.reference, p_note: i.note }), 201);
  },
  changeDue: async (c: C) => {
    const i = await parse(c, z.object({ due: z.iso.date('Pick a date') }));
    return ok(c, await run(c, 'change_bill_due', { p_entry: idParam(c), p_due: i.due }));
  },
  cancel: async (c: C) => {
    const i = await parse(c, z.object({ reason: z.string().max(200, 'Keep it under 200 characters') }));
    return ok(c, await run(c, 'cancel_bill_entry', { p_entry: idParam(c), p_reason: i.reason }));
  },
  decline: async (c: C) => {
    const i = await parse(c, declineSchema);
    return ok(c, await run(c, 'decline_recharge', { p_request: idParam(c), p_reason: i.reason }));
  },

  /** The client's own; Amuwa's people name the client. Null: no package yet. */
  myPackage: async (c: C) => ok(c, await run<ClientPackage | null>(c, 'client_package', { p_business: z.guid().safeParse(c.req.query('businessId')).data ?? null })),
  ask: async (c: C) => {
    const i = await parse(c, rechargeRequestSchema);
    return ok(c, await run(c, 'ask_recharge', { p_pot: i.pot, p_quantity: i.quantity, p_note: i.note }), 201);
  },
};
