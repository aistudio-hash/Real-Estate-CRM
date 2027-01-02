/** Demo website details: kept in this browser tab only. A picked photo is shown from the visitor's own device and never leaves it; nobody is notified. */
import {
  FILE_KINDS, mergeChanges, missingForWebsite, PROJECT_FIELDS, projectChangeSchema, projectFileNoteSchema, projectFileSchema, websiteDetailsSchema,
  type PlatformWebsiteRequest, type ProjectWebsiteInfo, type WebsiteChange, type WebsiteRequestStatus,
} from '@fms/shared/website-details';
import type { ID, ProjectDetail } from '../types';
import type { WebsiteDetailsRepository } from '../repositories';

export function createMockWebsiteDetails(delay: <T>(v: T) => Promise<T>, fail: (msg: string, field?: string) => Promise<never>, projects: ProjectDetail[]) {
  const store = new Map<ID, ProjectWebsiteInfo>();
  const of = (id: ID) => { if (!store.has(id)) store.set(id, { details: {}, files: [], requests: [] }); return store.get(id)!; };
  const holding = (fileId: ID) => [...store.values()].find((p) => p.files.some((f) => f.id === fileId));
  let seq = 0;
  // Two samples on the last project, so the Super Admin's list is not empty (this data does not survive a new sign-in).
  const sample = projects.filter((p) => p.kind !== 'resale').at(-1);
  if (sample) of(sample.id).requests = [
    { id: 'wr-sample-2', kind: 'change', status: 'sent', changes: [{ field: 'possession', old: 'Jun 2028', new: 'Sep 2028' }], note: 'Please update this before Sunday', by: 'Kavya Rao', at: '2026-12-30T05:30:00.000Z' },
    { id: 'wr-sample-1', kind: 'new', status: 'sent', changes: [], note: '', by: 'Kavya Rao', at: '2026-12-29T09:00:00.000Z' },
  ];
  /** As private.website_change in the database: nothing before the project was sent, then one request until the team starts on it. */
  const tell = (p: ProjectWebsiteInfo, changes: WebsiteChange[], note = '') => {
    if (!p.requests.some((r) => r.kind === 'new') || (!changes.length && !note)) return;
    const open = p.requests.find((r) => r.kind === 'change' && (r.status === 'queued' || r.status === 'sent'));
    const all = mergeChanges(open?.changes ?? [], changes), notes = [open?.note, note].filter(Boolean).join('\n');
    p.requests = p.requests.filter((r) => r !== open);
    if (all.length || notes) p.requests.unshift({ id: open?.id ?? `wr${++seq}`, kind: 'change', status: 'sent', changes: all, note: notes, by: 'Kavya Rao', at: new Date().toISOString() });
  };
  const diff = (fields: string[], was: object, now: object): WebsiteChange[] => fields.map((field) => ({ field, old: String((was as Record<string, unknown>)[field] ?? ''), new: String((now as Record<string, unknown>)[field] ?? '') })).filter((c) => c.old !== c.new);
  const mine: WebsiteDetailsRepository = {
    get: (projectId) => delay(of(projectId)),
    save: (projectId, raw) => {
      const r = websiteDetailsSchema.safeParse(raw);
      if (!r.success) return fail(r.error.issues[0]!.message, String(r.error.issues[0]!.path[0]));
      const p = of(projectId);
      tell(p, diff(Object.keys(r.data), p.details, r.data));
      p.details = r.data;
      return delay(undefined);
    },
    addFile: (projectId, kind, file) => {
      const r = projectFileSchema.safeParse({ kind, name: file.name, mimeType: file.type, sizeBytes: file.size });
      if (!r.success) return fail(r.error.issues[0]!.message);
      const p = of(projectId);
      if (p.files.length >= 100) return fail('A project can have at most 100 files. Remove one first');
      if (!('many' in FILE_KINDS[kind]) && p.files.some((f) => f.kind === kind)) return fail('There is already one. Remove it first');
      p.files.push({ id: `wf${++seq}`, ...r.data, label: '', source: '', url: URL.createObjectURL(file) });
      tell(p, [{ field: 'files', old: '', new: `Added ${r.data.name}` }]);
      return delay(undefined);
    },
    setFile: (fileId, raw) => {
      const f = holding(fileId)?.files.find((x) => x.id === fileId), r = projectFileNoteSchema.safeParse(raw);
      if (!f || !r.success) return fail('File not found');
      Object.assign(f, r.data);
      return delay(undefined);
    },
    removeFile: (fileId) => {
      const p = holding(fileId), f = p?.files.find((x) => x.id === fileId);
      if (!p || !f) return fail('File not found');
      URL.revokeObjectURL(f.url);
      p.files = p.files.filter((x) => x !== f);
      tell(p, [{ field: 'files', old: '', new: `Removed ${f.name}` }]);
      return delay(undefined);
    },
    send: (projectId) => {
      const p = of(projectId), missing = missingForWebsite(p.details, p.files);
      if (missing.length) return fail(`Still missing: ${missing[0]}`);
      if (p.requests.length) return fail('It was already sent. Use Request a change');
      p.requests.push({ id: `wr${++seq}`, kind: 'new', status: 'sent', changes: [], note: '', by: 'Kavya Rao', at: new Date().toISOString() });
      return delay(undefined);
    },
    change: (projectId, raw) => {
      const r = projectChangeSchema.safeParse(raw), project = projects.find((x) => x.id === projectId);
      if (!r.success) return fail(r.error.issues[0]!.message, String(r.error.issues[0]!.path[0]));
      if (!project) return fail('Project not found');
      const { note, prices, ...facts } = r.data;
      if (projects.some((x) => x.id !== projectId && x.name.toLowerCase() === facts.name.toLowerCase())) return fail('You already have a project with this name', 'name');
      const priced = project.unitTypes.flatMap((u) => { const now = prices.find((x) => x.id === u.id); return now && Math.round(now.priceLakh * 1e5) !== u.price ? [{ u, price: Math.round(now.priceLakh * 1e5) }] : []; });
      const changes = [...diff(Object.keys(PROJECT_FIELDS), project, facts), ...priced.map(({ u, price }) => ({ field: `price:${u.configuration}, ${u.carpetSqft} sq ft`, old: String(u.price), new: String(price) }))];
      if (!changes.length && !note) return fail('Nothing is changed yet');
      tell(of(projectId), changes, note);
      Object.assign(project, facts);
      for (const { u, price } of priced) u.price = price;
      if (priced.length) project.startingPrice = Math.min(...project.unitTypes.map((u) => u.price));
      return delay(undefined);
    },
  };
  return {
    ...mine,
    /** The Super Admin's side: every request, open ones first. */
    allRequests: (businessName: (id: ID) => string): PlatformWebsiteRequest[] => projects.flatMap((p) => (store.get(p.id)?.requests ?? []).map((r) => ({
      ...r, business: businessName(p.businessId), projectId: p.id, project: p.name, websiteUrl: p.websiteUrl ?? '' })))
      .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || b.at.localeCompare(a.at)),
    /** Answers what is wrong, or nothing. */
    setRequest: (id: ID, status: WebsiteRequestStatus, url: string): string | undefined => {
      const [projectId, info] = [...store].find(([, x]) => x.requests.some((r) => r.id === id)) ?? [];
      const r = info?.requests.find((x) => x.id === id), project = projects.find((x) => x.id === projectId);
      if (!r || !project) return 'Request not found';
      if (status === 'done' && r.kind === 'new') {
        if (!/^https:\/\/[^\s<>"]+$/.test(url)) return 'Enter the website’s address, starting with https://';
        project.websiteUrl = url; project.websiteStatus = 'published';
      }
      r.status = status; r.at = new Date().toISOString();
    },
  };
}
