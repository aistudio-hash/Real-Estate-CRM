/** The website team's list: new project pages and changes, from every business. New → Working → Live (a change: Done). */
import { useState } from 'react';
import { FILE_KINDS, PHOTO_SOURCES, WEBSITE_GROUPS, type PlatformWebsiteRequest } from '@fms/shared/website-details';
import { useBusinesses, useProject, useProjectMedia, useSetWebsiteRequest, useWebsiteDetails, useWebsiteRequests } from '@/data/queries';
import { formatINR, formatWhen } from '@/lib/format';
import { Globe } from '@/components/ui/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { WhatChanged } from '@/views/projects/ProjectChange';

type Tab = 'new' | 'working' | 'done';
const tabOf = (r: PlatformWebsiteRequest): Tab => r.status === 'working' || r.status === 'done' ? r.status : 'new';

export function WebsiteRequestsPage() {
  const all = useWebsiteRequests(), clients = useBusinesses().data;
  // Amuwa's project people get the requests of their own clients.
  const q = { ...all, data: all.data?.filter((r) => clients?.some((c) => c.name === r.business)) };
  const [tab, setTab] = useState<Tab>('new');
  const count = (t: Tab) => q.data?.filter((r) => tabOf(r) === t).length ?? 0;
  const rows = q.data?.filter((r) => tabOf(r) === tab) ?? [];
  return (
    <div className="fms-page">
      <PageHeader title="Website requests" description="New project pages and changes that businesses ask for." />
      <Segmented label="Show" value={tab} onChange={setTab} options={[{ value: 'new', label: `New (${count('new')})` }, { value: 'working', label: `Working (${count('working')})` }, { value: 'done', label: `Live (${count('done')})` }]} />
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-60" />
        : !rows.length ? <Card><EmptyState icon={<Globe />} title={tab === 'new' ? 'Nothing new' : tab === 'working' ? 'Nothing being worked on' : 'Nothing live yet'} /></Card>
          : <ul className="flex flex-col gap-4">{rows.map((r) => <li key={r.id}><Request r={r} /></li>)}</ul>}
    </div>
  );
}

function Request({ r }: { r: PlatformWebsiteRequest }) {
  const set = useSetWebsiteRequest();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);  // the address being typed in while a new page goes live
  const move = (status: 'queued' | 'working' | 'done', at = '') => set.mutate({ id: r.id, input: { status, url: at } }, {
    onSuccess: () => { setUrl(null); toast({ tone: 'success', title: `${r.project}: ${status === 'queued' ? 'back to New' : status === 'working' ? 'Working' : r.kind === 'new' ? 'Live' : 'Done'}` }); },
    onError: (e) => { if (url === null) toast({ tone: 'error', title: 'Couldn’t change it', body: e.message }); },
  });
  return (
    <Card><CardBody className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="min-w-0 break-words text-md font-semibold text-fg">{r.project}</h2>
        <Badge tone={r.kind === 'new' ? 'accent' : 'info'}>{r.kind === 'new' ? 'New website' : 'Change'}</Badge>
        <p className="ml-auto text-xs text-fg-muted max-sm:ml-0 max-sm:w-full">{r.business} · {formatWhen(r.at)}{r.by && ` · ${r.by}`}</p>
      </div>
      <WhatChanged r={r} />
      {r.websiteUrl && <a href={r.websiteUrl} target="_blank" rel="noreferrer" className="break-all text-sm font-semibold text-accent-subtle-fg">{r.websiteUrl}</a>}
      <div className="flex flex-wrap gap-2">
        {tabOf(r) === 'new' && <Button size="sm" disabled={set.isPending} onClick={() => move('working')}>Start working</Button>}
        {r.status === 'working' && <Button size="sm" disabled={set.isPending} onClick={() => r.kind === 'new' ? setUrl(r.websiteUrl) : move('done')}>{r.kind === 'new' ? 'It is live' : 'Change is done'}</Button>}
        {r.status === 'working' && <Button size="sm" variant="ghost" disabled={set.isPending} onClick={() => move('queued')}>Back to New</Button>}
        {r.status === 'done' && <Button size="sm" variant="ghost" disabled={set.isPending} onClick={() => move('working')}>Work on it again</Button>}
        <Button size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'All details and files'}</Button>
      </div>
      {open && <Details projectId={r.projectId} />}
    </CardBody>
      <Dialog open={url !== null} onOpenChange={(o) => { if (!o) { setUrl(null); set.reset(); } }}>{url !== null && (
        <DialogContent size="sm" title={`Is ${r.project} live?`} description="The business sees this address on its project."
          footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="website-live" loading={set.isPending}>It is live</Button></>}>
          <form id="website-live" noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); move('done', url); }}>
            <FormError message={set.error?.message} />
            <FormField label="Website address">{(p) => <Input {...p} type="url" inputMode="url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />}</FormField>
          </form>
        </DialogContent>
      )}</Dialog>
    </Card>
  );
}

/** Everything the page is built from: the project's facts, what the business wrote, and its files. */
function Details({ projectId }: { projectId: string }) {
  const p = useProject(projectId), q = useWebsiteDetails(projectId), drive = useProjectMedia(projectId).data?.link;
  if (p.isError || q.isError) return <ErrorState body={(p.error ?? q.error)!.message} onRetry={() => { void p.refetch(); void q.refetch(); }} />;
  if (!p.data || !q.data) return <Skeleton className="h-40" />;
  const { details: d, files } = q.data, f = p.data;
  const facts: [string, string][] = [
    ['RERA', f.reraId || (d.reraPending ? 'Not registered yet' : '')], ['Possession', f.possession], ['Location', [f.locality, f.city, f.pincode].filter(Boolean).join(', ')],
    ['Homes', f.unitTypes.map((u) => `${u.configuration}, ${u.carpetSqft} sq ft, ${formatINR(u.price)}`).join('\n')], ['Amenities', f.amenities.join(', ')],
    ...WEBSITE_GROUPS.flatMap((g) => g.fields.map((x): [string, string] => [x.label, d[x.key] ?? ''])),
  ];
  return (
    <div className="flex flex-col gap-4 border-t border-subtle pt-4">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm max-sm:grid-cols-1">{facts.filter(([, v]) => v).map(([k, v]) => (
        <div key={k} className="min-w-0"><dt className="text-xs text-fg-muted">{k}</dt><dd className="whitespace-pre-line break-words text-fg">{v}</dd></div>
      ))}</dl>
      {!d.rightsConfirmed && <p className="text-sm font-medium text-error">The business has not confirmed that these photos may be used.</p>}
      {drive && <a href={drive} target="_blank" rel="noreferrer" className="break-all text-sm font-semibold text-accent-subtle-fg">More photos and videos in Google Drive</a>}
      {files.length > 0 && <ul className="flex flex-col divide-y divide-subtle text-sm" aria-label="Files">{files.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-x-3 py-2"><a href={x.url} target="_blank" rel="noreferrer" className="min-w-0 break-all font-semibold text-accent-subtle-fg">{x.name}</a>
          <span className="text-xs text-fg-muted">{[FILE_KINDS[x.kind].label, x.label, x.source && PHOTO_SOURCES[x.source]].filter(Boolean).join(' · ')}</span></li>
      ))}</ul>}
    </div>
  );
}
