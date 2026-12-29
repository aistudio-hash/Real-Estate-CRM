import type { Context } from 'hono';
import { MEDIA_TYPES, mediaFileSchema } from '@fms/shared/schemas';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;
const BUCKET = 'project-media';
const LINK_SECONDS = 3600;

/** The project's folder in storage, once the caller may see the project. The storage policies decide again on every file. */
async function folderOf(c: C) {
  const id = c.req.param('id') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
  const db = userDb(c.env, c.get('caller').token);
  const viewing = c.get('caller').viewBusinessId;
  let query = db.from('projects').select('id, business_id').eq('id', id);
  if (viewing) query = query.eq('business_id', viewing);
  const { data, error } = await query.maybeSingle<{ id: string; business_id: string }>();
  if (error) throw new Error(`project read failed: ${error.code}`);
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
  return { files: db.storage.from(BUCKET), folder: `${data.business_id}/${data.id}` };
}

/** Site photos and videos of a project, in a private storage bucket. */
export const projectMediaController = {
  list: async (c: C) => {
    const { files, folder } = await folderOf(c);
    // shortcut: shows the newest 200 files of a project, add paging when one has more.
    const { data, error } = await files.list(folder, { limit: 200, sortBy: { column: 'created_at', order: 'desc' } });
    if (error) throw new Error(`project media list failed: ${error.message}`);
    if (!data.length) return ok(c, []);
    const links = await files.createSignedUrls(data.map((f) => `${folder}/${f.name}`), LINK_SECONDS);
    if (links.error) throw new Error(`project media links failed: ${links.error.message}`);
    return ok(c, data.flatMap((f, i) => {
      const url = links.data[i]?.signedUrl;
      return url ? [{ id: f.name, kind: String(f.metadata?.mimetype).startsWith('video/') ? 'video' : 'photo', url }] : [];
    }));
  },
  /** Gives the browser a one-time address to send the file to; the bucket checks its type and size again. */
  add: async (c: C) => {
    const r = mediaFileSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) throw new ApiError(422, 'INVALID', r.error.issues[0]!.message);
    const { files, folder } = await folderOf(c);
    const { data, error } = await files.createSignedUploadUrl(`${folder}/${crypto.randomUUID()}.${MEDIA_TYPES[r.data.type]}`);
    if (error) {
      if (/row-level security/i.test(error.message)) throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can add photos and videos');
      throw new Error(`project media upload failed: ${error.message}`);
    }
    return ok(c, { uploadUrl: data.signedUrl }, 201);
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
