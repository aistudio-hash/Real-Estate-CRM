import type { Context } from 'hono';
import { mediaLinkSchema } from '@fms/shared/schemas';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;
const BUCKET = 'project-media';
const LINK_SECONDS = 3600;

const projectId = (c: C) => {
  const id = c.req.param('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
  return id;
};
/** The project's folder in storage, once the caller may see the project. The storage policies decide again on every file. */
async function folderOf(c: C) {
  const id = projectId(c);
  const db = userDb(c.env, c.get('caller').token);
  const viewing = c.get('caller').viewBusinessId;
  let query = db.from('projects').select('id, business_id, media_link').eq('id', id);
  if (viewing) query = query.eq('business_id', viewing);
  const { data, error } = await query.maybeSingle<{ id: string; business_id: string; media_link: string | null }>();
  if (error) throw new Error(`project read failed: ${error.code}`);
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
  return { files: db.storage.from(BUCKET), folder: `${data.business_id}/${data.id}`, link: data.media_link };
}

/** Site photos and videos of a project: a Google Drive link, and the files uploaded to the private bucket before that. */
export const projectMediaController = {
  list: async (c: C) => {
    const { files, folder, link } = await folderOf(c);
    // shortcut: shows the newest 200 files of a project, add paging when one has more.
    const { data, error } = await files.list(folder, { limit: 200, sortBy: { column: 'created_at', order: 'desc' } });
    if (error) throw new Error(`project media list failed: ${error.message}`);
    if (!data.length) return ok(c, { link, files: [] });
    const links = await files.createSignedUrls(data.map((f) => `${folder}/${f.name}`), LINK_SECONDS);
    if (links.error) throw new Error(`project media links failed: ${links.error.message}`);
    return ok(c, { link, files: data.flatMap((f, i) => {
      const url = links.data[i]?.signedUrl;
      return url ? [{ id: f.name, kind: String(f.metadata?.mimetype).startsWith('video/') ? 'video' : 'photo', url }] : [];
    }) });
  },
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
  remove: async (c: C) => {
    const file = c.req.param('file') ?? '';
    if (!/^[0-9a-f-]{36}\.[a-z0-9]+$/.test(file)) throw new ApiError(404, 'NOT_FOUND', 'File not found');
    const { files, folder } = await folderOf(c);
    const { data, error } = await files.remove([`${folder}/${file}`]);
    if (error) throw new Error(`project media remove failed: ${error.message}`);
    if (!data.length) throw new ApiError(403, 'FORBIDDEN', 'It is already removed, or you may not remove it');
    return ok(c, null);
  },
};
