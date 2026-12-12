/**
 * Lead sources — where leads come from and how good they are.
 * Every connector here is simulated: the "Connect a source" flow shows what the real set-up will look like,
 * with a placeholder endpoint and no secret ever displayed.
 */
import { useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { Check, Copy, Plug, Waypoints } from 'lucide-react';
import { useSources } from '@/data/queries';
import type { LeadSourceStat, SourceChannel } from '@/data/types';
import { formatCount, formatINR } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { ErrorState, toast } from '@/components/ui/feedback';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';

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
  const data = q.data ?? [];
  const max = Math.max(1, ...data.map((s) => s.leads30d));
  const total = data.reduce((a, s) => a + s.leads30d, 0);
  const paid = data.filter((s) => s.costPerLead);
  const blendedCpl = paid.length ? Math.round(paid.reduce((a, s) => a + s.costPerLead! * s.leads30d, 0) / paid.reduce((a, s) => a + s.leads30d, 0)) : 0;
  const best = [...data].filter((s) => s.leads30d >= 50).sort((a, b) => b.qualifiedPct - a.qualifiedPct)[0];

  const columns: ColumnDef<LeadSourceStat, unknown>[] = [
    { id: 'name', header: 'Source', accessorKey: 'name', cell: ({ row: { original: s } }) => <span><span className="block font-semibold text-fg">{s.name}</span><span className="block text-xs text-fg-muted">{s.channel}</span></span> },
    { id: 'leads', header: 'Leads · 30 days', accessorKey: 'leads30d', cell: ({ row: { original: s } }) => <VolumeBar value={s.leads30d} max={max} /> },
    { id: 'q', header: 'Qualified', accessorKey: 'qualifiedPct', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{getValue() as number}%</span> },
    { id: 'cpl', header: 'Cost per lead', accessorFn: (s) => s.costPerLead ?? -1, cell: ({ row: { original: s } }) => <span className="tabular text-fg-secondary">{s.costPerLead ? formatINR(s.costPerLead, { compact: false }) : 'Free'}</span> },
    { id: 'status', header: 'Connection', accessorKey: 'status', cell: ({ row: { original: s } }) => s.status === 'simulated' ? <SimulatedBadge label="Connected · simulated" /> : <Badge tone="outline">Entered by team</Badge> },
    { id: 'last', header: 'Last lead', accessorKey: 'lastLead', enableSorting: false, cell: ({ getValue }) => <span className="whitespace-nowrap text-fg-secondary">{getValue() as string}</span> },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Lead sources" description={<>Portals, ads and your website feed leads into the funnel. <SimulatedBadge label="All connections simulated" /></>}
        actions={<Button onClick={() => setConnect(true)}><Plug />Connect a source</Button>} />
      <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
        <MetricCard label="Leads · last 30 days" value={formatCount(total)} hint={`from ${data.length} sources`} />
        <MetricCard label="Best qualifying source" value={best?.name ?? '—'} hint={best ? `${best.qualifiedPct}% qualified (50+ leads)` : undefined} />
        <MetricCard label="Blended cost per lead" value={blendedCpl ? formatINR(blendedCpl, { compact: false }) : '—'} hint="paid sources only" className="max-lg:col-span-2 max-sm:col-span-1" />
      </div>
      <Card>
        <CardHeader title="All sources" description="Sorted by volume. Qualified = passed the AI qualification call." />
        {q.isError ? <div className="p-4"><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></div> : (
          <DataTable data={data} loading={q.isPending} columns={columns} caption="Lead sources" getRowId={(s) => s.id} pageSize={10}
            renderCard={(s) => (
              <span className="block">
                <span className="flex items-center justify-between gap-2"><span className="font-semibold text-fg">{s.name}</span><span className="text-xs text-fg-muted">{s.lastLead}</span></span>
                <span className="mt-1.5 block"><VolumeBar value={s.leads30d} max={max} /></span>
                <span className="mt-1 block text-xs text-fg-muted">{s.qualifiedPct}% qualified · {s.costPerLead ? formatINR(s.costPerLead, { compact: false }) + ' per lead' : 'free'} · {s.status === 'simulated' ? 'simulated connection' : 'entered by team'}</span>
              </span>
            )} />
        )}
      </Card>
      <ConnectSourceDialog open={connect} onOpenChange={setConnect} />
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
              <Button size="sm" variant="ghost" onClick={() => copy('url', url)}>{copied === 'url' ? <Check /> : <Copy />}{copied === 'url' ? 'Copied' : 'Copy'}</Button></div>
            <code className="block break-all rounded-md bg-sunken px-3 py-2.5 font-mono text-sm text-fg" data-testid="webhook-url">{url}</code>
            <p className="mt-1.5 text-xs text-fg-muted">The signing secret is created when the real connection is set up, and is never shown here.</p>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2"><p className="text-sm font-semibold text-fg">Sample payload</p>
              <Button size="sm" variant="ghost" onClick={() => copy('json', SAMPLE)}>{copied === 'json' ? <Check /> : <Copy />}{copied === 'json' ? 'Copied' : 'Copy'}</Button></div>
            <pre tabIndex={0} aria-label="Sample payload" className="overflow-x-auto rounded-md bg-sunken p-3 font-mono text-xs leading-relaxed text-fg">{SAMPLE}</pre>
          </div>
          <p className="sr-only" aria-live="polite">{copied ? 'Copied to clipboard' : ''}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
