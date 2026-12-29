/** Photos and videos of a project or resale property, shown from its Google Drive folder. Everyone in the business sees them, the business admin sets the link. */
import { useState, type FormEvent } from 'react';
import { ExternalLink, Images, Trash2 } from 'lucide-react';
import { env } from '@/lib/env';
import { usePhotosFolder, useProjectMedia, useRemoveProjectMedia, useSetPhotosFolder } from '@/data/queries';
import { driveFolder, photosUrlSchema } from '@/data/schemas';
import type { ProjectMedia as Media } from '@/data/types';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { confirmAction, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { PHOTOS_HINT } from './photosFolder';

export function ProjectMedia({ projectId, projectName }: { projectId: string; projectName: string }) {
  const canEdit = useSession((s) => env.data !== 'api' || actsAsBusinessAdmin(s));
  const q = usePhotosFolder(projectId);
  const [editing, setEditing] = useState(false);
  const folder = q.data ? driveFolder(q.data) : null;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader title="Photos & videos" description="From the project’s Google Drive folder." />
        <CardBody className="pt-3">
          {q.isPending ? <Skeleton className="h-40" /> : q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} />
            : editing ? <FolderForm projectId={projectId} url={q.data ?? ''} onDone={() => setEditing(false)} />
            : folder ? <>
              {/* Google's own folder view: always on white, whatever our theme. */}
              <iframe title={`Photos and videos of ${projectName}`} loading="lazy" referrerPolicy="no-referrer" className="h-[32rem] w-full rounded-md border border-subtle bg-white [color-scheme:light]"
                src={`https://drive.google.com/embeddedfolderview?id=${folder.id}${folder.key ? `&resourcekey=${folder.key}` : ''}#grid`} />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <a href={q.data!} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'secondary' })}><ExternalLink />Open in Google Drive<span className="sr-only"> (opens in a new tab)</span></a>
                {canEdit && <Button variant="ghost" onClick={() => setEditing(true)}>Change link</Button>}
                <p className="text-xs text-fg-muted">Can’t see the photos? In Google Drive, share the folder as “Anyone with the link”.</p>
              </div>
            </> : <EmptyState icon={<Images />} title="No photos or videos yet" body={canEdit ? 'Add the link of a Google Drive folder with the project’s photos.' : 'Your business admin can add them.'}
              action={canEdit && <Button onClick={() => setEditing(true)}>Add Drive folder link</Button>} />}
        </CardBody>
      </Card>
      <UploadedEarlier projectId={projectId} projectName={projectName} canEdit={canEdit} />
    </div>
  );
}

function FolderForm({ projectId, url, onDone }: { projectId: string; url: string; onDone: () => void }) {
  const [draft, setDraft] = useState(url);
  const [error, setError] = useState<string>();
  const save = useSetPhotosFolder();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const checked = photosUrlSchema.safeParse(draft);
    if (!checked.success) { setError(checked.error.issues[0]!.message); return; }
    setError(undefined);
    save.mutate({ id: projectId, url: checked.data }, {
      onSuccess: () => { onDone(); toast({ tone: 'success', title: checked.data ? 'Photos link saved' : 'Photos link removed' }); },
      onError: (err) => setError(err.message),
    });
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <FormField label="Google Drive folder link" error={error} hint={url ? `${PHOTOS_HINT} Leave it empty to remove the link.` : PHOTOS_HINT}>
        {(a) => <Input {...a} type="url" inputMode="url" placeholder="https://drive.google.com/drive/folders/…" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />}
      </FormField>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={save.isPending}>Save link</Button>
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

/** Files uploaded before projects used a Drive folder. Shown only when there are any. */
function UploadedEarlier({ projectId, projectName, canEdit }: { projectId: string; projectName: string; canEdit: boolean }) {
  const q = useProjectMedia(projectId);
  const remove = useRemoveProjectMedia(projectId);
  const ask = async (m: Media) => {
    if (!await confirmAction({ title: `Remove this ${m.kind}?`, body: 'It is deleted for everyone and cannot be brought back.', confirmLabel: 'Remove' })) return;
    remove.mutate(m.id, { onError: (e) => toast({ tone: 'error', title: 'Couldn’t remove it', body: e.message }) });
  };
  if (q.isPending || (q.isSuccess && !q.data.length)) return null;
  return (
    <Card>
      <CardHeader title="Uploaded earlier" description="Files added here before the Drive folder." />
      <CardBody className="pt-3">
        {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : (
          <ul className="grid grid-cols-4 gap-3 max-lg:grid-cols-3 max-sm:grid-cols-2" aria-label="Uploaded photos and videos">
            {q.data.map((m, i) => (
              <li key={m.id} className="relative overflow-hidden rounded-md border border-subtle bg-sunken">
                {m.kind === 'video' ? <video src={m.url} controls playsInline preload="metadata" aria-label={`Video ${i + 1} of ${projectName}`} className="aspect-[4/3] w-full bg-black object-contain" />
                  : <a href={m.url} target="_blank" rel="noopener noreferrer"><img src={m.url} alt={`Photo ${i + 1} of ${projectName} (opens in a new tab)`} loading="lazy" className="aspect-[4/3] w-full object-cover" /></a>}
                {canEdit && <button type="button" aria-label={`Remove ${m.kind} ${i + 1}`} disabled={remove.isPending} onClick={() => ask(m)}
                  className="absolute right-1.5 top-1.5 grid size-10 place-items-center rounded-full bg-black/75 text-white hover:bg-black"><Trash2 className="size-4" aria-hidden /></button>}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
