import type { Context } from 'hono';
import { z } from 'zod';
import { brandSchema, FEATURE_KEYS, featureRuleSchema, requestReplySchema, requestSchema, type FeatureRule } from '@fms/shared/control';
import { projectUpdateSchema, workTaskSchema } from '@fms/shared/work';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { run } from '../billing/controller';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { idParam } from '../leads/controller';
import { parse } from '../platform/controller';

type C = Context<AppEnv>;
const client = (c: C) => ({ p_business: z.guid().safeParse(c.req.query('businessId')).data ?? null });
const task = async (c: C, id: string | null) => {
  const i = await parse(c, workTaskSchema);
  return run(c, 'save_task', { p_id: id, p_business: i.businessId, p_title: i.title, p_details: i.details, p_assignee: i.assigneeId, p_status: i.status, p_priority: i.priority, p_due: i.due });
};

/** Amuwa's tasks and updates, client requests, feature switches and a client's look. The database checks who may (20261231000600_control.sql). */
export const controlController = {
  people: async (c: C) => ok(c, await run(c, 'work_people')),
  tasks: async (c: C) => ok(c, await run(c, 'work_tasks')),
  addTask: async (c: C) => ok(c, await task(c, null), 201),
  saveTask: async (c: C) => ok(c, await task(c, idParam(c))),
  setStatus: async (c: C) => {
    const i = await parse(c, z.object({ status: z.enum(['todo', 'doing', 'review', 'done']) }));
    return ok(c, await run(c, 'set_task_status', { p_id: idParam(c), p_status: i.status }));
  },
  addNote: async (c: C) => {
    const i = await parse(c, z.object({ text: z.string().max(2_000, 'Write a note of up to 1,000 characters') }));
    return ok(c, await run(c, 'add_task_note', { p_id: idParam(c), p_text: i.text }), 201);
  },
  updates: async (c: C) => ok(c, await run(c, 'project_updates')),
  postUpdate: async (c: C) => {
    const i = await parse(c, projectUpdateSchema);
    return ok(c, await run(c, 'post_project_update', { p_business: i.businessId, p_health: i.health, p_text: i.text }), 201);
  },

  requests: async (c: C) => ok(c, await run(c, 'all_requests')),
  answer: async (c: C) => {
    const i = await parse(c, requestReplySchema);
    return ok(c, await run(c, 'answer_request', { p_id: idParam(c), p_answer: i.answer, p_price: i.price, p_reply: i.reply, p_assignee: i.assigneeId }));
  },
  /** The client's own; Amuwa's people name the client. */
  mine: async (c: C) => ok(c, await run(c, 'my_requests', client(c))),
  ask: async (c: C) => {
    const i = await parse(c, requestSchema);
    return ok(c, await run(c, 'ask_request', { p_kind: i.kind, p_title: i.title, p_details: i.details }), 201);
  },
  decide: async (c: C) => {
    const i = await parse(c, z.object({ yes: z.boolean() }));
    return ok(c, await run(c, 'decide_request', { p_id: idParam(c), p_yes: i.yes }));
  },

  /** Every feature with its rule. The database writes down only what is not open to everyone, and tells a client only about itself. */
  features: async (c: C) => {
    const rules = await run<FeatureRule[]>(c, 'feature_list');
    return ok(c, FEATURE_KEYS.map((feature): FeatureRule => rules.find((r) => r.feature === feature) ?? { feature, rollout: 'everyone', clientIds: [] }));
  },
  setFeature: async (c: C) => {
    const feature = FEATURE_KEYS.find((f) => f === c.req.param('feature'));
    if (!feature) throw new ApiError(404, 'NOT_FOUND', 'Feature not found');
    const i = await parse(c, featureRuleSchema);
    return ok(c, await run(c, 'set_feature', { p_feature: feature, p_rollout: i.rollout, p_clients: i.clientIds.filter((x) => z.guid().safeParse(x).success) }));
  },

  brand: async (c: C) => ok(c, await run(c, 'client_brand', client(c))),
  saveBrand: async (c: C) => {
    const i = await parse(c, brandSchema);
    return ok(c, await run(c, 'save_brand', { p_business: idParam(c), p_colour: i.colour, p_logo: i.logo }));
  },
  /** Public, for the sign-in page: whoever has the client's link sees its name, colour and logo. */
  brandByLink: async (c: C) => {
    const { data, error } = await userDb(c.env, c.env.SUPABASE_ANON_KEY).rpc('brand_by_link', { p_link: c.req.param('link')!.slice(0, 100) });
    if (error) throw new Error(`brand lookup failed: ${error.code}`);
    return ok(c, data);
  },
};
