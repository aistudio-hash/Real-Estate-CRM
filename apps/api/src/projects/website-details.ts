import type { Context } from 'hono';
import { FILE_TYPES, missingForWebsite, projectChangeSchema, projectFileNoteSchema, projectFileSchema, websiteDetailsSchema, type ProjectFile, type ProjectWebsiteInfo } from '@fms/shared/website-details';
import type { AppEnv } from '../app';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';
import { body, dbOf, idParam } from '../leads/controller';
import { parse } from '../leads/service';

type C = Context<AppEnv>;
const BUCKET = 'project-media';

async function call<T>(c: C, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await dbOf(c).rpc(fn, args);
  if (!error) return data as T;
  if (error.hint === 'NOT_FOUND') throw new ApiError(404, 'NOT_FOUND', error.message);
  if (error.hint?.startsWith('FIELD:')) throw new ApiError(422, 'INVALID', error.message, error.hint.slice(6));
  if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', error.message);
  if (error.code === '22023') throw new ApiError(422, 'INVALID', error.message);
  // The app can be live before the database update that brings the functions.
  if (error.code === 'PGRST202') throw new ApiError(409, 'NOT_READY', 'This is not ready yet. Run the latest database update first.');
  throw new Error(`website details failed: ${error.code}`);
}

type Stored = Omit<ProjectWebsiteInfo, 'files'> & { files: (Omit<ProjectFile, 'url'> & { path: string })[] };
const read = (c: C) => call<Stored>(c, 'project_website_details', { p_project: idParam(c) });

/** A project's website details and files. The database decides who may read and change them; files go straight from the browser to the storage. */
export const websiteDetailsController = {
  get: async (c: C) => {
    const info = await read(c);
    const links = new Map<string, string>();
    if (info.files.length) {
      const { data, error } = await dbOf(c).storage.from(BUCKET).createSignedUrls(info.files.map((f) => f.path), 3600);
      if (error) throw new Error(`file links failed: ${error.message}`);
      for (const l of data) if (l.path && l.signedUrl) links.set(l.path, l.signedUrl);
    }
    return ok(c, { details: info.details, requests: info.requests, files: info.files.map(({ path, ...f }) => ({ ...f, url: links.get(path) ?? '' })) });
  },
  save: async (c: C) => {
    await call(c, 'save_project_website_details', { p_project: idParam(c), p_details: parse(websiteDetailsSchema, await body(c)) });
    return ok(c, null);
  },
  /** Asks the website team for the page. Only when nothing they need is missing. */
  send: async (c: C) => {
    const info = await read(c), missing = missingForWebsite(info.details, info.files);
    if (missing.length) throw new ApiError(422, 'INCOMPLETE', `Still missing: ${missing[0]}`);
    await call(c, 'send_project_website', { p_project: idParam(c) });
    return ok(c, null, 201);
  },
  /** Corrects the project itself; once the website team has it, they are told what changed. */
  change: async (c: C) => {
    const { note, ...facts } = parse(projectChangeSchema, await body(c));
    await call(c, 'change_project', { p_project: idParam(c), p: facts, p_note: note });
    return ok(c, null);
  },
  /** Step 1: a link the browser uploads one file to. Our server picks the name; the storage checks the folder, the type and the size. */
  startUpload: async (c: C) => {
    const project = idParam(c), file = parse(projectFileSchema, await body(c)), business = c.get('caller').businessId;
    if (!business) throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can change this');
    await call(c, 'project_website_details', { p_project: project });
    const path = `${business}/${project}/${crypto.randomUUID()}.${FILE_TYPES[file.mimeType]}`;
    const { data, error } = await dbOf(c).storage.from(BUCKET).createSignedUploadUrl(path);
    if (error) throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can change this');
    return ok(c, { path, url: data.signedUrl });
  },
  /** Step 2: the upload is done; the database looks in the storage whether the file is really there. */
  addFile: async (c: C) => {
    const i = (await body(c)) as { path?: unknown; kind?: unknown; name?: unknown };
    await call(c, 'add_project_file', { p_project: idParam(c), p_path: String(i.path ?? ''), p_kind: String(i.kind ?? ''), p_name: String(i.name ?? '') });
    return ok(c, null, 201);
  },
  setFile: async (c: C) => {
    const i = parse(projectFileNoteSchema, await body(c));
    await call(c, 'set_project_file', { p_file: idParam(c), p_label: i.label, p_source: i.source });
    return ok(c, null);
  },
  removeFile: async (c: C) => {
    const path = await call<string>(c, 'remove_project_file', { p_file: idParam(c) });
    const { data, error } = await dbOf(c).storage.from(BUCKET).remove([path]);
    if (error || !data.length) throw new ApiError(409, 'NOT_REMOVED', 'The file could not be removed. Try again');
    return ok(c, null);
  },
};
