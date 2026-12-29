/** Demo website details: kept in this browser tab only. A picked photo is shown from the visitor's own device and never leaves it. */
import { FILE_KINDS, projectFileNoteSchema, projectFileSchema, websiteDetailsSchema, type ProjectFile, type ProjectWebsiteInfo } from '@fms/shared/website-details';
import type { ID } from '../types';
import type { WebsiteDetailsRepository } from '../repositories';

export function createMockWebsiteDetails(delay: <T>(v: T) => Promise<T>, fail: (msg: string, field?: string) => Promise<never>): WebsiteDetailsRepository {
  const store = new Map<ID, ProjectWebsiteInfo>();
  const of = (id: ID) => { if (!store.has(id)) store.set(id, { details: {}, files: [] }); return store.get(id)!; };
  const find = (fileId: ID): ProjectFile | undefined => [...store.values()].flatMap((p) => p.files).find((f) => f.id === fileId);
  let seq = 0;
  return {
    get: (projectId) => delay(of(projectId)),
    save: (projectId, raw) => {
      const r = websiteDetailsSchema.safeParse(raw);
      if (!r.success) return fail(r.error.issues[0]!.message, String(r.error.issues[0]!.path[0]));
      of(projectId).details = r.data;
      return delay(undefined);
    },
    addFile: (projectId, kind, file) => {
      const r = projectFileSchema.safeParse({ kind, name: file.name, mimeType: file.type, sizeBytes: file.size });
      if (!r.success) return fail(r.error.issues[0]!.message);
      const p = of(projectId);
      if (p.files.length >= 100) return fail('A project can have at most 100 files. Remove one first');
      if (!('many' in FILE_KINDS[kind]) && p.files.some((f) => f.kind === kind)) return fail('There is already one. Remove it first');
      p.files.push({ id: `wf${++seq}`, ...r.data, label: '', source: '', url: URL.createObjectURL(file) });
      return delay(undefined);
    },
    setFile: (fileId, raw) => {
      const f = find(fileId), r = projectFileNoteSchema.safeParse(raw);
      if (!f || !r.success) return fail('File not found');
      Object.assign(f, r.data);
      return delay(undefined);
    },
    removeFile: (fileId) => {
      const f = find(fileId);
      if (!f) return fail('File not found');
      URL.revokeObjectURL(f.url);
      for (const p of store.values()) p.files = p.files.filter((x) => x.id !== fileId);
      return delay(undefined);
    },
  };
}
