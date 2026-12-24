import type { Context } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { text } from '../http/fields';

type C = Context<AppEnv>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Only these fields reach the database; anything else the panel sends is dropped.
const chatBody = z.object({ phone: text(40), name: text(200), project: text(120), slot: text(40), result: text(40), note: text(500) });
const landingBody = z.object({ name: text(200), phone: text(40), email: text(200), slot: text(40), home: text(80) });
const visitBody = z.object({ code: z.string().regex(/^[0-9a-f]{32}$/), slot: z.string().datetime({ offset: true }).optional() });
const SORRY = 'Sorry, something went wrong. Please try again.';
type Answer = { result: string; text?: string; [k: string]: unknown };

/** The panel chatbot's "External API Call" steps: answered flat (not in the usual envelope) so the panel can map `result`, `text` and `slots`. */
const chat = (fn: 'whatsapp_slots' | 'whatsapp_book' | 'whatsapp_result') => async (c: C) => {
  const id = c.req.param('id') ?? ''; const secret = c.req.param('secret') ?? '';
  if (!UUID.test(id) || !/^[0-9a-f]{64}$/.test(secret)) return c.json({ result: 'refused' }, 401);
  const body = chatBody.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ result: 'invalid', text: SORRY }, 400);
  const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY).rpc(fn, { p_hook: id, p_secret: secret, p_payload: body.data });
  if (error) throw new Error(`${fn} failed: ${error.code}`);
  const answer = data as Answer;
  if (answer.result === 'refused') return c.json(answer, 401);
  return c.json(answer, 200);
};

const visitChange = (rpc: 'book_visit_link' | 'move_visit_link') => async (c: C) => {
  const body = visitBody.safeParse(await c.req.json().catch(() => null));
  if (!body.data?.slot) throw new ApiError(422, 'INVALID', 'Pick a time for your visit');
  const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY).rpc(rpc, { p_code: body.data.code, p_slot: body.data.slot });
  if (error) throw new Error(`${rpc} failed: ${error.code}`);
  const answer = data as Answer;
  if (answer.result === 'refused') throw new ApiError(404, 'NOT_FOUND', 'This link has stopped working. Open the page again.');
  return ok(c, answer);
};

/** Visit booking from WhatsApp and the landing pages (docs/designs/visit_booking.md). Public: no session. */
export const bookingController = {
  whatsappSlots: chat('whatsapp_slots'),
  whatsappBook: chat('whatsapp_book'),
  whatsappResult: chat('whatsapp_result'),
  /** Free times and the project's public facts, for the landing page's visit form and chat window. */
  landingSlots: async (c: C) => {
    const projectId = c.req.param('projectId') ?? '';
    if (!UUID.test(projectId)) throw new ApiError(404, 'NOT_FOUND', 'This page is not taking bookings right now');
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY).rpc('landing_slots', { p_project: projectId });
    if (error) throw new Error(`landing slots failed: ${error.code}`);
    if ((data as Answer).result === 'refused') throw new ApiError(404, 'NOT_FOUND', 'This page is not taking bookings right now');
    return ok(c, data as Answer);
  },
  /** A booking from the landing page form or chat. A refusal (slot full, …) is a normal answer with the free times to pick from. */
  landingBook: async (c: C) => {
    const projectId = c.req.param('projectId') ?? '';
    const body = landingBody.safeParse(await c.req.json().catch(() => ({})));
    if (!UUID.test(projectId) || !body.data?.slot) throw new ApiError(422, 'INVALID', 'Enter your name and mobile number, and pick a time');
    const { home, ...payload } = body.data;
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY)
      .rpc('book_landing_visit', { p_project: projectId, p_payload: { ...payload, ...(home ? { message: `Home: ${home}. Booked a visit on the landing page.` } : {}) } });
    if (error) throw new Error(`landing booking failed: ${error.code}`);
    const answer = data as Answer;
    if (answer.result === 'refused') throw new ApiError(404, 'NOT_FOUND', 'This page is not taking bookings right now');
    if (answer.result === 'invalid') throw new ApiError(422, 'INVALID', answer.text ?? 'Enter your name and mobile number');
    return ok(c, answer);
  },  /** A personal "Book a visit" link, opened. The code comes in the body, so that the access log never has it. */
  openVisitLink: async (c: C) => {
    const body = visitBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return ok(c, { result: 'unknown' });
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY).rpc('open_visit_link', { p_code: body.data.code });
    if (error) throw new Error(`visit link failed: ${error.code}`);
    return ok(c, data as Answer);
  },
  /** Books for the person the link was sent to. A refusal (time taken, a visit already booked) is a normal answer. */
  bookVisitLink: visitChange('book_visit_link'),
  /** Moves the visit they have. */
  moveVisitLink: visitChange('move_visit_link'),
};
