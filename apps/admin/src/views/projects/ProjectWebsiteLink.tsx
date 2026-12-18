import { useState, type FormEvent } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { Globe } from '@/components/ui/icons';
import { Card, CardBody } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/ui/form';
import { toast } from '@/components/ui/feedback';
import { useSetProjectWebsite } from '@/data/queries';
import { actsAsBusinessAdmin, useSession } from '@/store/session';

/**
 * The project's website on real data. The link is stored on the project: the page builder (n8n) sets it when it publishes,
 * and a business admin can type it in or change it here. The page's form sends its leads to this project.
 */
export function ProjectWebsiteLink({ projectId, url }: { projectId: string; url: string | null }) {
  const canEdit = useSession((s) => actsAsBusinessAdmin(s));
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(url ?? '');
  const [error, setError] = useState<string>();
  const save = useSetProjectWebsite(projectId);

  const copy = async () => {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); toast({ tone: 'success', title: 'Website link copied' }); }
    catch { toast({ tone: 'error', title: 'Couldn’t copy', body: 'Select the link and copy it instead.' }); }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = draft.trim();
    if (v && !/^https?:\/\/\S+$/.test(v)) { setError('Enter a link that starts with https://'); return; }
    setError(undefined);
    save.mutate(v, {
      onSuccess: () => { setEditing(false); toast({ tone: 'success', title: v ? 'Website link saved' : 'Website link removed' }); },
      onError: (err) => setError(err.message),
    });
  };

  return (
    <Card><CardBody className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Globe className="size-5 text-fg-muted" aria-hidden />
        <h2 className="font-semibold">Project website</h2>
        {url ? <Badge tone="success">Live</Badge> : <Badge>Not set</Badge>}
      </div>
      {editing ? (
        <form onSubmit={submit} noValidate className="flex flex-col gap-3">
          <FormField label="Website link" error={error} hint="Leave it empty to remove the link.">
            {(a) => <Input {...a} type="url" inputMode="url" placeholder="https://" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />}
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>Save link</Button>
            <Button variant="secondary" onClick={() => { setEditing(false); setDraft(url ?? ''); setError(undefined); }}>Cancel</Button>
          </div>
        </form>
      ) : url ? (
        <>
          <p className="select-all break-all rounded-md bg-sunken px-3 py-2 font-medium">{url}</p>
          <p className="text-sm text-fg-secondary">Share this link with buyers. Enquiries from its form appear in Leads with the source “3D website”.</p>
          <div className="flex flex-wrap gap-2">
            <a href={url} target="_blank" rel="noopener" className={buttonVariants({ variant: 'primary' })}><ExternalLink />Open website<span className="sr-only"> (opens in a new tab)</span></a>
            <Button variant="secondary" onClick={copy}><Copy />Copy link</Button>
            {canEdit && <Button variant="ghost" onClick={() => setEditing(true)}>Change link</Button>}
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-fg-secondary">No website link yet. The page builder adds it when it publishes this project’s page{canEdit ? ', or you can add it now' : ''}.</p>
          {canEdit && <div><Button variant="secondary" onClick={() => setEditing(true)}>Add website link</Button></div>}
        </>
      )}
    </CardBody></Card>
  );
}
