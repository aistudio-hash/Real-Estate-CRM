/** A Google Drive folder with more photos and videos: everyone in the business can open it, the business admin changes it. Uploaded files are in WebsiteFiles. */
import { useState, type FormEvent } from 'react';
import { ExternalLink, Images } from 'lucide-react';
import { env } from '@/lib/env';
import { useProjectMedia, useSetMediaLink } from '@/data/queries';
import { mediaLinkSchema } from '@/data/schemas';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { DriveLinkField } from './DriveLinkField';

export function ProjectMedia({ projectId }: { projectId: string }) {
  const canEdit = useSession((s) => env.data !== 'api' || actsAsBusinessAdmin(s));
  const q = useProjectMedia(projectId);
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

  if (q.isPending) return <Skeleton className="h-40" />;
  if (q.isError) return <Card><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></Card>;
  const { link } = q.data;
  return (
    <Card>
      <CardHeader title="Google Drive folder" description="For more photos and videos than you upload here." />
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
      </CardBody>
    </Card>
  );
}
