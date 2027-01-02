import type { Context } from 'hono';
import { z } from 'zod';
import { businessFrom, setupTasks, fileEnding, ONBOARDING_FILES, onboardingCode, onboardingFileSchema, onboardingSaveSchema, tally, type OnboardingAnswers, type OnboardingFile } from '@fms/shared/onboarding';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { platformError } from '../platform/controller';

type C = Context<AppEnv>;
type Answer = { result: 'ok' | 'unknown' | 'closed' | 'busy'; code?: string; sent?: boolean; answers?: OnboardingAnswers | null };
type FormRow = { id: string; code: string; answers: OnboardingAnswers; sent_at: string | null; business_id: string | null; approved_at: string | null; updated_at: string };
const BUCKET = 'client-onboarding';
const LINK_SECONDS = 3600;
const visitor = (c: C) => userDb(c.env, c.env.SUPABASE_ANON_KEY);
const db = (c: C) => userDb(c.env, c.get('caller').token);

async function parse<T extends z.ZodType>(c: C, schema: T): Promise<z.infer<T>> {
  const r = schema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message);
  return r.data;
}
/** What a client reads when their form can't be saved. */
function refuse(result: Answer['result']) {
  if (result === 'closed') throw new ApiError(409, 'CLOSED', 'Your details are already approved. Contact us to change something.');
  if (result === 'busy') throw new ApiError(429, 'RATE_LIMITED', 'Many forms are being started right now. Your answers are kept here, we try again by ourselves.');
  if (result === 'unknown') throw new ApiError(404, 'NOT_FOUND', 'We can’t find this form any more');
}

/** The form at /client-onboarding. Public: no session, the form's own code (always in the body, so no log has it) lets the client back in. */
export const clientOnboardingController = {
  open: async (c: C) => {
    const { code } = await parse(c, z.object({ code: onboardingCode }));
    const { data, error } = await visitor(c).rpc('open_client_onboarding', { p_code: code });
    if (error) throw new Error(`onboarding open failed: ${error.code}`);
    return ok(c, data as Answer);
  },
  save: async (c: C) => {
    const { code, answers, send } = await parse(c, onboardingSaveSchema);
    if (send && tally(answers as OnboardingAnswers).missing) throw new ApiError(422, 'INVALID', 'Some needed answers are still empty');
    const { data, error } = await visitor(c).rpc('save_client_onboarding', { p_code: code ?? null, p_answers: answers, p_send: send });
    if (error?.code === '23514') throw new ApiError(422, 'INVALID', 'This form is too long to save. Shorten the longest answers.');
    if (error) throw new Error(`onboarding save failed: ${error.code}`);
    const answer = data as Answer;
    refuse(answer.result);
    return ok(c, { code: answer.code, sent: answer.sent });
  },
  /** A one-time address to send a file to; the bucket checks its type and size again. */
  addFile: async (c: C) => {
    const body = await parse(c, onboardingFileSchema.extend({ code: onboardingCode }));
    const ending = fileEnding(body.name), file = `${crypto.randomUUID()}.${ending}`;
    const { data, error } = await visitor(c).storage.from(BUCKET).createSignedUploadUrl(`${body.code}/${file}`);
    if (error) {
      if (/row-level security/i.test(error.message)) throw new ApiError(403, 'FORBIDDEN', 'This form can’t take more files');
      throw new Error(`onboarding upload failed: ${error.message}`);
    }
    return ok(c, { uploadUrl: data.signedUrl, type: ONBOARDING_FILES[ending], file }, 201);
  },
};

const listForms = async (c: C) => {
  const { data, error } = await db(c).rpc('client_onboardings');
  if (error) platformError(error);
  return data as FormRow[];
};
const oneForm = async (c: C) => {
  const row = (await listForms(c)).find((f) => f.id === c.req.param('id'));
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Form not found');
  return row;
};

/** Super Admin: every client's form, its files, and turning a sent form into a business. The database checks the role again. */
export const platformOnboardingController = {
  list: async (c: C) => ok(c, (await listForms(c)).map((f) => ({ id: f.id, code: f.code, answers: f.answers, sentAt: f.sent_at, businessId: f.business_id, approved: !!f.approved_at, updatedAt: f.updated_at }))),
  /** Links to the form's files that work for an hour. They download under the client's own file name. */
  files: async (c: C) => {
    const { code, answers } = await oneForm(c);
    const named = Object.values(answers.v).flatMap((v): (string | OnboardingFile)[] => (Array.isArray(v) ? v : [])).filter((x) => typeof x === 'object');
    if (!named.length) return ok(c, {});
    const { data, error } = await db(c).storage.from(BUCKET).createSignedUrls(named.map((x) => `${code}/${x.f}`), LINK_SECONDS);
    if (error) throw new Error(`onboarding file links failed: ${error.message}`);
    return ok(c, Object.fromEntries(data.flatMap((d, i) => (d.signedUrl ? [[named[i]!.f, `${d.signedUrl}&download=${encodeURIComponent(named[i]!.n)}`]] : []))));
  },
  approve: async (c: C) => {
    const { plan, leadId } = await parse(c, z.object({ plan: z.enum(['Standard', 'Growth', 'Enterprise'], 'Pick a plan'), leadId: z.guid('Pick a person').optional() }));
    const { id, answers } = await oneForm(c);
    const { data, error } = await db(c).rpc('approve_client_onboarding', { p_id: id, p: { ...businessFrom(answers), plan, leadId, tasks: setupTasks(answers) } });
    if (error) platformError(error);
    return ok(c, { businessId: data as string }, 201);
  },
  remove: async (c: C) => {
    const { id, code } = await oneForm(c);
    const files = db(c).storage.from(BUCKET);
    const { data, error } = await files.list(code, { limit: 200 });
    if (error) throw new Error(`onboarding files list failed: ${error.message}`);
    if (data.length) {
      const gone = await files.remove(data.map((f) => `${code}/${f.name}`));
      if (gone.error) throw new Error(`onboarding files remove failed: ${gone.error.message}`);
    }
    const removed = await db(c).rpc('remove_client_onboarding', { p_id: id });
    if (removed.error) platformError(removed.error);
    return ok(c, null);
  },
};
