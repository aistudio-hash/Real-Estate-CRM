/** Site photos and videos of a project or resale property: everyone in the business sees them, the business admin adds and removes them. */
import { Images, Trash2 } from 'lucide-react';
import { env } from '@/lib/env';
import { useProjectMedia, useRemoveProjectMedia } from '@/data/queries';
import { MEDIA_MAX_MB } from '@/data/schemas';
import type { ProjectMedia as Media } from '@/data/types';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { confirmAction, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { AddFilesButton, useUploadMedia } from './MediaUpload';

export function ProjectMedia({ projectId, projectName }: { projectId: string; projectName: string }) {
  const canEdit = useSession((s) => env.data !== 'api' || actsAsBusinessAdmin(s));
  const q = useProjectMedia(projectId);
  const remove = useRemoveProjectMedia(projectId);
  const { busy, upload } = useUploadMedia();

  const ask = async (m: Media) => {
    if (!await confirmAction({ title: `Remove this ${m.kind}?`, body: 'It is deleted for everyone and cannot be brought back.', confirmLabel: 'Remove' })) return;
    remove.mutate(m.id, { onError: (e) => toast({ tone: 'error', title: 'Couldn’t remove it', body: e.message }) });
  };

  return (
    <Card>
      <CardHeader title="Photos & videos" description={`Site photos and videos, up to ${MEDIA_MAX_MB} MB each.`}
        action={canEdit && <AddFilesButton busy={busy} onFiles={(files) => upload(projectId, projectName, files)} />} />
      <CardBody className="pt-3">
        {q.isPending ? <Skeleton className="h-40" /> : q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} />
          : !q.data.length ? <EmptyState icon={<Images />} title="No photos or videos yet" body={canEdit ? 'Add them from your phone or computer.' : 'Your business admin can add them.'} /> : (
            <ul className="grid grid-cols-4 gap-3 max-lg:grid-cols-3 max-sm:grid-cols-2" aria-label="Photos and videos">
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
