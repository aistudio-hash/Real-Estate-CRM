/** The photos, plans and papers for a project's website. Each file is saved the moment it is picked. */
import { useRef, useState } from 'react';
import { FileText, Trash2, Upload } from 'lucide-react';
import { FILE_KINDS, PHOTO_LABELS, PHOTO_SOURCES, type FileKind, type ProjectFile, type ProjectFileNote } from '@fms/shared/website-details';
import { useWebsiteDetailsChange } from '@/data/queries';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { confirmAction, toast } from '@/components/ui/feedback';
import { Select } from '@/components/ui/input';

const KINDS = Object.entries(FILE_KINDS) as [FileKind, { label: string; hint: string; many?: boolean; pdf?: boolean }][];
const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function WebsiteFiles({ projectId, files, homes, canEdit }: { projectId: string; files: ProjectFile[]; homes: string[]; canEdit: boolean }) {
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
      <CardHeader title="Photos and papers" description="Each file is saved as soon as you add it. Up to 25 MB each." />
      <CardBody className="flex flex-col divide-y divide-[var(--fms-border-subtle)] pt-0">
        {KINDS.map(([kind, k]) => {
          const mine = files.filter((f) => f.kind === kind);
          return (
            <section key={kind} aria-label={k.label} className="flex flex-col gap-3 py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0"><h3 className="text-sm font-semibold text-fg">{k.label}{k.many && mine.length > 0 && <span className="ml-1.5 font-normal text-fg-muted">{mine.length}</span>}</h3><p className="text-xs text-fg-muted">{k.hint}</p></div>
                {canEdit && (k.many || !mine.length) && (
                  <PickButton label={`Add ${k.label.replace(/^(?=[A-Z][a-z])./, (c) => c.toLowerCase())}`} many={!!k.many} pdf={!!k.pdf} busy={sending !== null}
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

function PickButton({ label, text, many, pdf, busy, onPick }: { label: string; text: string; many: boolean; pdf: boolean; busy: boolean; onPick: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" hidden multiple={many} aria-label={label} accept={`image/jpeg,image/png,image/webp${pdf ? ',application/pdf' : ''}`}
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
      <a href={f.url} target="_blank" rel="noopener" className="block overflow-hidden rounded-sm bg-sunken">
        {f.mimeType === 'application/pdf' ? <span className="grid h-32 place-items-center text-fg-muted"><FileText className="size-8" aria-hidden /></span>
          : <img src={f.url} alt="" loading="lazy" className={`h-32 w-full ${isPhoto ? 'object-cover' : 'object-contain'}`} />}
        <span className="sr-only">Open {f.name} (opens in a new tab)</span>
      </a>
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
