/**
 * Site photos and videos of a project or resale property: a Google Drive link that everyone in the business can open and the
 * business admin changes. Files uploaded before the link replaced uploading are still shown and can be removed.
 */
import { useState, type FormEvent } from 'react';
import { ExternalLink, Images, Trash2 } from 'lucide-react';
import { env } from '@/lib/env';
import { useProjectMedia, useRemoveProjectMedia, useSetMediaLink } from '@/data/queries';
import { mediaLinkSchema } from '@/data/schemas';
import type { ProjectMediaFile } from '@/data/types';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { confirmAction, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { DriveLinkField } from './DriveLinkField';

export function ProjectMedia({ projectId, projectName }: { projectId: string; projectName: string }) {
  const canEdit = useSession((s) => env.data !== 'api' || actsAsBusinessAdmin(s));
  const q = useProjectMedia(projectId);
  const remove = useRemoveProjectMedia(projectId);
  const save = useSetMediaLink();
  const [draft, setDraft] = useState<string | null>(null); // null: not editing
  const [error, setError] = useState<string>();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const url = mediaLinkSchema.safeParse(draft);
    if (!url.success) { setError(url.error.issues[0]!.message); return; }
    setError(undefined);
    save.mutate({ id: projectId, url: url.data }, {
      onSuccess: () => { setDraft(null); toast({ tone: 'success', title: url.data ? 'Google Drive link saved' : 'Google Drive link removed' }); },
      onError: (err) => setError(err.message),
    });
  };
  const ask = async (m: ProjectMediaFile) => {
    if (!await confirmAction({ title: `Remove this ${m.kind}?`, body: 'It is deleted for everyone and cannot be brought back.', confirmLabel: 'Remove' })) return;
    remove.mutate(m.id, { onError: (e) => toast({ tone: 'error', title: 'Couldn’t remove it', body: e.message }) });
  };

  if (q.isPending) return <Skeleton className="h-40" />;
  if (q.isError) return <Card><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></Card>;
  const { link, files } = q.data;
  return (
    <Card>
      <CardHeader title="Photos & videos" description="Site photos and videos, kept in Google Drive." />
      <CardBody className="flex flex-col gap-4 pt-3">
        {draft !== null ? (
          <form onSubmit={submit} noValidate className="flex flex-col gap-3">
            <DriveLinkField error={error} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" loading={save.isPending}>Save link</Button>
              <Button variant="secondary" onClick={() => { setDraft(null); setError(undefined); }}>Cancel</Button>
            </div>
          </form>
        ) : link ? (
          <>
            <p className="select-all break-all rounded-md bg-sunken px-3 py-2 text-sm font-medium">{link}</p>
            <div className="flex flex-wrap gap-2">
              <a href={link} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'primary' })}><ExternalLink />Open Google Drive<span className="sr-only"> (opens in a new tab)</span></a>
              {canEdit && <Button variant="ghost" onClick={() => setDraft(link)}>Change link</Button>}
            </div>
          </>
        ) : <EmptyState icon={<Images />} title="No Google Drive link yet" body={canEdit ? 'Put the site photos and videos in a Google Drive folder and add its link here.' : 'Your business admin can add it.'}
          action={canEdit && <Button onClick={() => setDraft('')}>Add Google Drive link</Button>} />}
        {files.length > 0 && <>
          <h3 className="text-sm font-semibold text-fg">Uploaded earlier</h3>
          <ul className="grid grid-cols-4 gap-3 max-lg:grid-cols-3 max-sm:grid-cols-2" aria-label="Photos and videos">
            {files.map((m, i) => (
              <li key={m.id} className="relative overflow-hidden rounded-md border border-subtle bg-sunken">
                {m.kind === 'video' ? <video src={m.url} controls playsInline preload="metadata" aria-label={`Video ${i + 1} of ${projectName}`} className="aspect-[4/3] w-full bg-black object-contain" />
                  : <a href={m.url} target="_blank" rel="noopener noreferrer"><img src={m.url} alt={`Photo ${i + 1} of ${projectName} (opens in a new tab)`} loading="lazy" className="aspect-[4/3] w-full object-cover" /></a>}
                {canEdit && <button type="button" aria-label={`Remove ${m.kind} ${i + 1}`} disabled={remove.isPending} onClick={() => ask(m)}
                  className="absolute right-1.5 top-1.5 grid size-10 place-items-center rounded-full bg-black/75 text-white hover:bg-black"><Trash2 className="size-4" aria-hidden /></button>}
              </li>
            ))}
          </ul>
        </>}
      </CardBody>
    </Card>
  );
}
