/**
 * Lead sources — where leads come from and how good they are.
 * Every connector here is simulated: the "Connect a source" flow shows what the real set-up will look like,
 * with a placeholder endpoint and no secret ever displayed.
 */
import { useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, Copy, Download, Upload } from 'lucide-react';
import { Inbox, IndianRupee, Plug, Trophy, Waypoints } from '@/components/ui/icons';
import { ProjectOptions } from '@/components/domain/ProjectOptions';
import { useConnectSource, useDisconnectSource, useProjects, useSources } from '@/data/queries';
import type { ConnectedSource } from '@/data/repositories';
import { env } from '@/lib/env';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import type { LeadSourceStat, SourceChannel } from '@/data/types';
import { formatCount, formatINR } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { FormError, FormField } from '@/components/ui/form';
import { Select } from '@/components/ui/input';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { ErrorState, toast } from '@/components/ui/feedback';
import { Donut } from '@/components/ui/viz';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { CrocodialCard } from './CrocodialCard';
import { ImportLeadsDialog } from './ImportLeadsDialog';
import { sheetScript } from '@/data/sheetScript';

// Real data: sources are connected for real (a private address and a secret per source); cost per lead needs ad spend, not known yet.
const real = env.data === 'api';
const CONNECTABLE = ['99acres', 'MagicBricks', 'Housing.com', 'Meta Ads', 'Google Ads', '3D website', 'Website chat'] as const;

function VolumeBar({ value, max }: { value: number; max: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-28 overflow-hidden rounded-full bg-sunken max-lg:w-20" aria-hidden>
        <span className="block h-full rounded-full bg-[var(--fms-chart-1)]" style={{ width: `${(value / max) * 100}%` }} />
      </span>
      <span className="tabular text-sm font-semibold text-fg">{formatCount(value)}</span>
    </span>
  );
}

export function LeadSourcesPage() {
  const q = useSources();
  const [connect, setConnect] = useState(false);
  const [importing, setImporting] = useState(false);
  const canImport = useSession((st) => real && (actsAsBusinessAdmin(st) || st.session?.role === 'sales_manager'));
  const canConnect = useSession((st) => !real || actsAsBusinessAdmin(st));
  const disconnect = useDisconnectSource();
  const data = q.data ?? [];
  const max = Math.max(1, ...data.map((s) => s.leads30d));
  const total = data.reduce((a, s) => a + s.leads30d, 0);
  const paid = data.filter((s) => s.costPerLead);
  const blendedCpl = paid.length ? Math.round(paid.reduce((a, s) => a + s.costPerLead! * s.leads30d, 0) / paid.reduce((a, s) => a + s.leads30d, 0)) : 0;
  const best = [...data].filter((s) => s.leads30d >= 50).sort((a, b) => b.qualifiedPct - a.qualifiedPct)[0];

  const columns: ColumnDef<LeadSourceStat, unknown>[] = [
    { id: 'name', header: 'Source', accessorKey: 'name', cell: ({ row: { original: s } }) => <span><span className="block font-semibold text-fg">{s.name}</span>{s.channel !== s.name && <span className="block text-xs text-fg-muted">{s.channel}</span>}</span> },
    { id: 'leads', header: 'Leads · 30 days', accessorKey: 'leads30d', cell: ({ row: { original: s } }) => <VolumeBar value={s.leads30d} max={max} /> },
    { id: 'q', header: 'Qualified', accessorKey: 'qualifiedPct', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{getValue() as number}%</span> },
    { id: 'cpl', header: 'Cost per lead', accessorFn: (s) => s.costPerLead ?? -1, cell: ({ row: { original: s } }) => <span className="tabular text-fg-secondary">{s.costPerLead ? formatINR(s.costPerLead, { compact: false }) : real ? '—' : 'Free'}</span> },
    { id: 'status', header: 'Connection', accessorKey: 'status', cell: ({ row: { original: s } }) => s.status === 'simulated' ? <SimulatedBadge label="Connected · simulated" /> : s.status === 'connected' ? <span className="flex items-center gap-2"><Badge tone="success">Connected</Badge>{canConnect && <Button size="sm" variant="ghost" aria-label={`Turn off ${s.name}`}
      onClick={(e) => { e.stopPropagation(); disconnect.mutate(s.id, { onSuccess: () => toast({ tone: 'success', title: `${s.name} turned off`, body: 'Its secret no longer works. Connect it again for a new one.' }), onError: (err) => toast({ tone: 'error', title: 'Couldn’t turn it off', body: err.message }) }); }}>Turn off</Button>}</span> : <Badge tone="outline">Entered by team</Badge> },
    { id: 'last', header: 'Last lead', accessorKey: 'lastLead', enableSorting: false, cell: ({ getValue }) => <span className="whitespace-nowrap text-fg-secondary">{getValue() as string}</span> },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Lead sources" description={<>Portals, ads and your website feed leads into the funnel. <SimulatedBadge label="All connections simulated" /></>}
        actions={<>{canImport && <Button variant="secondary" onClick={() => setImporting(true)}><Upload />Import from file</Button>}
          {canConnect && <Button onClick={() => setConnect(true)}><Plug />Connect a source</Button>}</>} />
      <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
        <MetricCard icon={<Inbox />} label="Leads · last 30 days" value={formatCount(total)} hint={`from ${data.length} sources`} />
        <MetricCard icon={<Trophy />} tone="success" ring={best ? { value: best.qualifiedPct, label: `${best.name} qualified` } : undefined} label="Best qualifying source" value={best?.name ?? '—'} hint={best ? `${best.qualifiedPct}% qualified (50+ leads)` : undefined} />
        <MetricCard icon={<IndianRupee />} tone="warning" label="Blended cost per lead" value={blendedCpl ? formatINR(blendedCpl, { compact: false }) : '—'} hint={real ? 'needs ad spend from the ad accounts' : 'paid sources only'} className="max-lg:col-span-2 max-sm:col-span-1" />
      </div>
      {total > 0 && (
        <Card className="fms-enter">
          <CardHeader title="Where leads come from" description="Leads in the last 30 days, by source" />
          <CardBody className="pt-4"><Donut label="Leads in the last 30 days by source" size={150} data={[...data].sort((a, b) => b.leads30d - a.leads30d).map((x) => ({ label: x.name, value: x.leads30d }))} /></CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title="All sources" description={real ? 'Sorted by volume. Qualified = marked qualified by the team.' : 'Sorted by volume. Qualified = passed the AI qualification call.'} />
        {q.isError ? <div className="p-4"><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></div> : (
          <DataTable data={data} loading={q.isPending} columns={columns} caption="Lead sources" getRowId={(s) => s.id} pageSize={10}
            renderCard={(s) => (
              <span className="block">
                <span className="flex items-center justify-between gap-2"><span className="font-semibold text-fg">{s.name}</span><span className="text-xs text-fg-muted">{s.lastLead}</span></span>
                <span className="mt-1.5 block"><VolumeBar value={s.leads30d} max={max} /></span>
                <span className="mt-1 block text-xs text-fg-muted">{s.qualifiedPct}% qualified · {s.costPerLead ? formatINR(s.costPerLead, { compact: false }) + ' per lead' : real ? 'cost not known' : 'free'} · {s.status === 'simulated' ? 'simulated connection' : s.status === 'connected' ? 'connected' : 'entered by team'}</span>
              </span>
            )} />
        )}
      </Card>
      {real && canConnect && <CrocodialCard />}
      {canImport && <ImportLeadsDialog open={importing} onOpenChange={setImporting} />}
      {real ? <RealConnectDialog open={connect} onOpenChange={setConnect} /> : <ConnectSourceDialog open={connect} onOpenChange={setConnect} />}
    </div>
  );
}

const SAMPLE = `{
  "name": "Test Lead",
  "phone": "+91 90000 00000",
  "project": "Aaranya Residences",
  "source": "99acres",
  "message": "Interested in 2 BHK"
}`;

function ConnectSourceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [channel, setChannel] = useState<SourceChannel>('Portal');
  const [copied, setCopied] = useState<string | null>(null);
  // Placeholder on a reserved example domain — not a working endpoint.
  const url = `https://hooks.example.com/fms/demo/${channel.toLowerCase()}`;
  const copy = async (what: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 1600); }
    catch { toast({ tone: 'error', title: 'Couldn’t copy', body: 'Select the text and copy it manually.' }); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Connect a lead source" description="Simulated set-up — nothing is connected and no data is received." size="lg"
        footer={<DialogClose asChild><Button variant="secondary">Done</Button></DialogClose>}>
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-md border border-ai-border bg-ai-subtle/50 p-3 text-sm text-fg"><Waypoints className="size-5 shrink-0 text-ai" aria-hidden />
            In the real product, each portal or ad account posts new enquiries to a private address, and they appear in New within seconds.</div>
          <div><p className="mb-2 text-sm font-semibold text-fg">Source type</p>
            <Segmented label="Source type" value={channel} onChange={setChannel} options={(['Portal', 'Ads', 'Website'] as const).map((c) => ({ value: c, label: c }))} /></div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2"><p className="text-sm font-semibold text-fg">Webhook address <SimulatedBadge label="Placeholder" /></p>
              <Button size="sm" variant="ghost" onClick={() => copy('url', url)}>{copied === 'url' ? <Check className="text-success motion-safe:animate-[fms-pop_var(--fms-duration-state)_var(--fms-ease-spring)]" /> : <Copy />}{copied === 'url' ? 'Copied' : 'Copy'}</Button></div>
            <code className="block break-all rounded-md bg-sunken px-3 py-2.5 font-mono text-sm text-fg" data-testid="webhook-url">{url}</code>
            <p className="mt-1.5 text-xs text-fg-muted">The signing secret is created when the real connection is set up, and is never shown here.</p>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2"><p className="text-sm font-semibold text-fg">Sample payload</p>
              <Button size="sm" variant="ghost" onClick={() => copy('json', SAMPLE)}>{copied === 'json' ? <Check className="text-success motion-safe:animate-[fms-pop_var(--fms-duration-state)_var(--fms-ease-spring)]" /> : <Copy />}{copied === 'json' ? 'Copied' : 'Copy'}</Button></div>
            <pre tabIndex={0} aria-label="Sample payload" className="overflow-x-auto rounded-md bg-sunken p-3 font-mono text-xs leading-relaxed text-fg">{SAMPLE}</pre>
          </div>
          <p className="sr-only" aria-live="polite">{copied ? 'Copied to clipboard' : ''}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function download(text: string, source: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = `fms-${source.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-sheet.gs`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Real data: creates the source's private address and shows its secret this once (only a hash is kept). */
function RealConnectDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const connect = useConnectSource();
  const projects = useProjects();
  const [name, setName] = useState<string>(CONNECTABLE[0]);
  const [projectId, setProjectId] = useState('');
  const [made, setMade] = useState<ConnectedSource | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setMade(null); connect.reset(); } };
  const url = made ? `${window.location.origin}${made.address}` : '';
  const script = made ? sheetScript(made.name, url, made.secret) : '';
  const copy = async (what: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 1600); }
    catch { toast({ tone: 'error', title: 'Couldn’t copy', body: 'Select the text and copy it manually.' }); }
  };
  const field = (what: string, label: string, value: string) => (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2"><p className="text-sm font-semibold text-fg">{label}</p>
        <Button size="sm" variant="ghost" onClick={() => copy(what, value)}>{copied === what ? <Check className="text-success motion-safe:animate-[fms-pop_var(--fms-duration-state)_var(--fms-ease-spring)]" /> : <Copy />}{copied === what ? 'Copied' : 'Copy'}</Button></div>
      <code className="block break-all rounded-md bg-sunken px-3 py-2.5 font-mono text-sm text-fg">{value}</code>
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent title="Connect a lead source" description={made ? 'Give these two to the portal or ad account. The secret is shown only now.' : 'Each source gets its own private address and secret.'} size="lg"
        footer={made ? <DialogClose asChild><Button>Done</Button></DialogClose> : <><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
          <Button loading={connect.isPending} onClick={() => connect.mutate({ name, projectId: projectId || undefined }, { onSuccess: setMade })}>Create address</Button></>}>
        {made ? (
          <div className="space-y-5">
            {field('url', 'Address (POST)', url)}
            {field('secret', 'Secret key (send as “Authorization: Bearer …”)', made.secret)}
            <p className="rounded-md border border-warning-border bg-warning-subtle p-3 text-sm text-fg">Copy the secret now. It is stored only in a form that can’t be read back; if it is lost, create a new address.</p>
            <div className="rounded-md border border-border p-3">
              <p className="text-sm font-semibold text-fg">Leads come into a Google Sheet?</p>
              <p className="mt-1 text-sm text-fg-muted">This script is made for this source, with its address and secret already inside. In the sheet open Extensions, then Apps Script, paste it in place of everything, save, then run <span className="font-mono">setup</span> once. New rows then arrive here on their own.</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => copy('script', script)}>{copied === 'script' ? <Check className="text-success motion-safe:animate-[fms-pop_var(--fms-duration-state)_var(--fms-ease-spring)]" /> : <Copy />}{copied === 'script' ? 'Copied' : 'Copy script'}</Button>
                <Button size="sm" variant="secondary" onClick={() => download(script, made.name)}><Download />Download .gs file</Button>
              </div>
            </div>
            <div><p className="mb-1.5 text-sm font-semibold text-fg">What to send</p>
              <pre tabIndex={0} aria-label="Sample payload" className="overflow-x-auto rounded-md bg-sunken p-3 font-mono text-xs leading-relaxed text-fg">{SAMPLE}</pre></div>
            <p className="sr-only" aria-live="polite">{copied ? 'Copied to clipboard' : ''}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <FormError message={connect.error?.message} />
            <FormField label="Source">{(a) => <Select {...a} value={name} onChange={(e) => setName(e.target.value)}>{CONNECTABLE.map((n) => <option key={n}>{n}</option>)}</Select>}</FormField>
            <FormField label="Project for its leads" hint="Used when the enquiry doesn’t name one of your projects">{(a) => (
              <Select {...a} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Your first project</option><ProjectOptions projects={projects.data ?? []} forNew />
              </Select>)}</FormField>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
