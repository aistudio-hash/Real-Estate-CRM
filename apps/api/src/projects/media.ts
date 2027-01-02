import type { Context } from 'hono';
import { mediaLinkSchema } from '@fms/shared/schemas';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;

const projectId = (c: C) => {
  const id = c.req.param('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
  return id;
};
async function linkOf(c: C) {
  const viewing = c.get('caller').viewBusinessId;
  let query = userDb(c.env, c.get('caller').token).from('projects').select('media_link').eq('id', projectId(c));
  if (viewing) query = query.eq('business_id', viewing);
  const { data, error } = await query.maybeSingle<{ media_link: string | null }>();
  if (error) throw new Error(`project link read failed: ${error.code}`);
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
  return data.media_link;
}

/** The Google Drive link of a project, for more photos and videos than the uploaded ones (website-details.ts). */
export const projectMediaController = {
  get: async (c: C) => ok(c, { link: await linkOf(c) }),
  /** Only a business admin may change it (row level security); empty removes it. */
  setLink: async (c: C) => {
    const id = projectId(c);
    const r = mediaLinkSchema.safeParse(((await c.req.json().catch(() => ({}))) as { url?: unknown }).url);
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message, 'url');
    const { data, error } = await userDb(c.env, c.get('caller').token).from('projects').update({ media_link: r.data || null }).eq('id', id).select('id');
    if (error) throw new Error(`project media link failed: ${error.code}`);
    if (!data.length) throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can change the Google Drive link');
    return ok(c, null);
  },
};
