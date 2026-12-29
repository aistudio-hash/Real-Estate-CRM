/** The photos, plans and papers for a project's website. Each file is saved the moment it is picked. */
import { useRef, useState } from 'react';
import { FileText, Trash2, Upload } from 'lucide-react';
import { FILE_KINDS, MAX_FILE_MB, PHOTO_LABELS, PHOTO_SOURCES, typesFor, type FileKind, type KindInfo, type ProjectFile, type ProjectFileNote } from '@fms/shared/website-details';
import { env } from '@/lib/env';
import { useWebsiteDetails, useWebsiteDetailsChange } from '@/data/queries';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { confirmAction, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { Select } from '@/components/ui/input';

const KINDS = Object.entries(FILE_KINDS) as [FileKind, KindInfo][];
const RESALE_KINDS: FileKind[] = ['main_photo', 'photo', 'video', 'floor_plan'];
const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The demo has one role for everything; on real data only a business admin changes things (the database decides again). */
export const useCanEdit = () => useSession((s) => env.data !== 'api' || actsAsBusinessAdmin(s));

/** The same list on a project's own page, where everyone in the business sees it. */
export function ProjectFiles({ projectId, homes, resale }: { projectId: string; homes: string[]; resale?: boolean }) {
  const q = useWebsiteDetails(projectId);
  const canEdit = useCanEdit();
  if (q.isPending) return <Skeleton className="h-40" />;
  if (!q.data) return <Card><ErrorState title="Couldn’t load the photos" body={q.error?.message} onRetry={() => q.refetch()} /></Card>;
  return <WebsiteFiles projectId={projectId} files={q.data.files} homes={homes} canEdit={canEdit} resale={resale} />;
}

export function WebsiteFiles({ projectId, files, homes, canEdit, resale }: { projectId: string; files: ProjectFile[]; homes: string[]; canEdit: boolean; resale?: boolean }) {
  const add = useWebsiteDetailsChange<{ kind: FileKind; file: File }>(projectId, (r, v) => r.addFile(projectId, v.kind, v.file));
  const [sending, setSending] = useState<{ kind: FileKind; left: number } | null>(null);

  const pick = async (kind: FileKind, list: File[]) => {
    for (const [i, file] of list.entries()) {
      setSending({ kind, left: list.length - i });
      // One after the other: a phone on mobile data finishes some of them instead of failing all.
      await add.mutateAsync({ kind, file }).catch((e: Error) => toast({ tone: 'error', title: `${file.name} was not added`, body: e.message }));
    }
    setSending(null);
  };

  return (
    <Card>
      <CardHeader title={resale ? 'Photos and videos' : 'Photos, videos and papers'} description={canEdit ? `Each file is saved as soon as you add it. Up to ${MAX_FILE_MB} MB each.` : 'Your business admin adds them.'} />
      <CardBody className="flex flex-col divide-y divide-[var(--fms-border-subtle)] pt-0">
        {KINDS.filter(([kind]) => !resale || RESALE_KINDS.includes(kind)).map(([kind, k]) => {
          const mine = files.filter((f) => f.kind === kind);
          return (
            <section key={kind} aria-label={k.label} className="flex flex-col gap-3 py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0"><h3 className="text-sm font-semibold text-fg">{k.label}{k.many && mine.length > 0 && <span className="ml-1.5 font-normal text-fg-muted">{mine.length}</span>}</h3><p className="text-xs text-fg-muted">{k.hint}</p></div>
                {canEdit && (k.many || !mine.length) && (
                  <PickButton label={`Add ${k.label.replace(/^(?=[A-Z][a-z])./, (c) => c.toLowerCase())}`} kind={k} busy={sending !== null}
                    text={sending?.kind === kind ? `Adding ${sending.left}…` : 'Add'} onPick={(list) => pick(kind, list)} />
                )}
              </div>
              {mine.length > 0 && <ul className="grid grid-cols-3 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1">{mine.map((f) => <FileItem key={f.id} f={f} projectId={projectId} homes={homes} canEdit={canEdit} />)}</ul>}
            </section>
          );
        })}
      </CardBody>
    </Card>
  );
}

function PickButton({ label, text, kind, busy, onPick }: { label: string; text: string; kind: KindInfo; busy: boolean; onPick: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" hidden multiple={kind.many} aria-label={label} accept={typesFor(kind).join(',')}
        onChange={(e) => { const list = [...(e.target.files ?? [])]; e.target.value = ''; if (list.length) onPick(list); }} />
      <Button type="button" variant="secondary" disabled={busy} aria-label={text === 'Add' ? label : undefined} onClick={() => input.current?.click()}><Upload />{text}</Button>
    </>
  );
}

function FileItem({ f, projectId, homes, canEdit }: { f: ProjectFile; projectId: string; homes: string[]; canEdit: boolean }) {
  const note = useWebsiteDetailsChange<ProjectFileNote>(projectId, (r, v) => r.setFile(f.id, v));
  const remove = useWebsiteDetailsChange<void>(projectId, (r) => r.removeFile(f.id));
  const onError = (e: Error) => toast({ tone: 'error', title: 'Couldn’t change it', body: e.message });
  const labels = f.kind === 'photo' ? PHOTO_LABELS : f.kind === 'floor_plan' ? homes : [];
  const isPhoto = f.kind === 'photo' || f.kind === 'main_photo';
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-md border border-default p-2.5">
      {f.kind === 'video' ? <video src={f.url} controls playsInline preload="metadata" aria-label={f.name} className="h-32 w-full rounded-sm bg-black object-contain" /> : <a href={f.url} target="_blank" rel="noopener" className="block overflow-hidden rounded-sm bg-sunken">
        {f.mimeType === 'application/pdf' ? <span className="grid h-32 place-items-center text-fg-muted"><FileText className="size-8" aria-hidden /></span>
          : <img src={f.url} alt="" loading="lazy" className={`h-32 w-full ${isPhoto ? 'object-cover' : 'object-contain'}`} />}
        <span className="sr-only">Open {f.name} (opens in a new tab)</span>
      </a>}
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 flex-1 gap-1.5 text-xs text-fg-secondary"><span className="truncate" title={f.name}>{f.name}</span><span className="shrink-0 text-fg-muted">{size(f.sizeBytes)}</span></p>
        {canEdit && <Button type="button" variant="ghost" size="icon" loading={remove.isPending} aria-label={`Remove ${f.name}`}
          onClick={async () => { if (await confirmAction({ title: 'Remove this file?', body: f.name, confirmLabel: 'Remove' })) remove.mutate(undefined, { onError }); }}><Trash2 /></Button>}
      </div>
      {labels.length > 0 && (
        <Select aria-label={`What ${f.name} shows`} disabled={!canEdit || note.isPending} value={f.label} onChange={(e) => note.mutate({ label: e.target.value, source: f.source }, { onError })}>
          <option value="">{f.kind === 'photo' ? 'What does it show?' : 'Which home?'}</option>{labels.map((l) => <option key={l}>{l}</option>)}
        </Select>
      )}
      {isPhoto && (
        <Select aria-label={`Is ${f.name} real`} disabled={!canEdit || note.isPending} value={f.source} onChange={(e) => note.mutate({ label: f.label, source: e.target.value as ProjectFileNote['source'] }, { onError })}>
          <option value="">Is it real?</option>{Object.entries(PHOTO_SOURCES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      )}
    </li>
  );
}
