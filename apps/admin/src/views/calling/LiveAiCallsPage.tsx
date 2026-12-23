/** AI calling on real data: the calls the FMS placed through Bolify, the ones going on now, and how each one ended. */
import { Link, useNavigate } from '@/lib/router';
import type { ColumnDef } from '@tanstack/react-table';
import { PhoneCall } from '@/components/ui/icons';
import { useRecentAiCalls } from '@/data/queries';
import type { LiveAiCall } from '@/data/repositories';
import { formatWhen } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { Waveform } from '@/components/domain/LiveCall';
import { mmss } from './callUtils';

type Tone = 'success' | 'neutral' | 'warning' | 'error' | 'ai';
const STATUS: Record<LiveAiCall['status'], { label: string; tone: Tone }> = {
  waiting: { label: 'Waits for the morning', tone: 'neutral' },
  placing: { label: 'Calling', tone: 'ai' }, placed: { label: 'On the call', tone: 'ai' }, completed: { label: 'Done', tone: 'success' },
  no_result: { label: 'No result', tone: 'warning' }, failed: { label: 'Failed', tone: 'error' }, simulated: { label: 'Simulated', tone: 'neutral' },
};
const OUTCOME: Record<NonNullable<LiveAiCall['outcome']>, string> = {
  interested: 'Interested', call_back: 'Call back', not_interested: 'Not interested', unknown: 'Unclear',
};
const isLive = (c: LiveAiCall) => c.status === 'placing' || c.status === 'placed';
/** The database can know a status or an outcome before this page does. */
const statusOf = (c: LiveAiCall) => STATUS[c.status] ?? { label: 'Not known', tone: 'neutral' };
const result = (c: LiveAiCall) => (c.outcome ? OUTCOME[c.outcome] ?? OUTCOME.unknown : statusOf(c).label);
const resultTone = (c: LiveAiCall): Tone => (c.outcome === 'interested' ? 'success' : c.outcome === 'not_interested' ? 'neutral' : c.outcome ? 'warning' : statusOf(c).tone);

export function LiveAiCallsPage() {
  const calls = useRecentAiCalls();
  const navigate = useNavigate();
  const all = calls.data ?? [];
  const live = all.filter(isLive);
  const recent = all.filter((c) => !isLive(c));

  const columns: ColumnDef<LiveAiCall, unknown>[] = [
    { id: 'lead', header: 'Lead', accessorKey: 'customerName', cell: ({ getValue }) => <span className="font-semibold text-fg">{getValue() as string}</span> },
    { id: 'result', header: 'Result', accessorFn: result, cell: ({ row: { original: c } }) => <Badge tone={resultTone(c)}>{result(c)}</Badge> },
    { id: 'summary', header: 'Summary', accessorKey: 'summary', cell: ({ getValue }) => <span className="line-clamp-2 max-w-md text-fg-secondary">{(getValue() as string | null) ?? '—'}</span> },
    { id: 'dur', header: 'Length', accessorKey: 'durationSec', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{getValue() ? mmss(getValue() as number) : '—'}</span> },
    { id: 'when', header: 'When', accessorKey: 'createdAt', cell: ({ getValue }) => <span className="whitespace-nowrap text-fg-secondary">{formatWhen(getValue() as string)}</span> },
  ];

  return (
    <div className="fms-page">
      <PageHeader title="AI calling" description="Your AI agent calls new leads by phone. What the customer says fills the lead's requirements, and the result moves the lead on." />

      <section aria-labelledby="live-h" className="flex flex-col gap-3">
        <h3 id="live-h" className="flex items-center gap-2 text-md font-semibold text-fg"><span className="size-2 animate-pulse rounded-full bg-ai motion-reduce:animate-none" aria-hidden />Live now · {live.length}</h3>
        {calls.isPending ? <Skeleton className="h-32" /> : live.length === 0 ? <EmptyState icon={<PhoneCall />} title="No calls right now" body="A call starts by itself a few seconds after a new lead is added." /> : (
          <ul className="grid grid-cols-3 gap-4 max-xl:grid-cols-2 max-md:grid-cols-1">
            {live.map((c) => (
              <li key={c.id}>
                <Card className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-semibold text-fg">{c.customerName}</p>
                    <Badge tone="ai">{STATUS[c.status].label}</Badge>
                  </div>
                  <Waveform bars={32} />
                  <p className="text-xs text-fg-muted">Started {formatWhen(c.createdAt)}</p>
                  <Link to={`/leads/${c.leadId}`} className={buttonVariants({ variant: 'ai', className: 'mt-auto' })}>Watch the answers come in</Link>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Card>
        <CardHeader title="Recent calls" description="The AI writes the summary after each call. Open a call to see the lead." />
        {calls.isError ? <div className="p-4"><ErrorState body={calls.error.message} onRetry={() => calls.refetch()} /></div> : (
          <DataTable data={recent} loading={calls.isPending} columns={columns} caption="Recent AI calls" getRowId={(c) => c.id} onRowClick={(c) => navigate(`/leads/${c.leadId}`)}
            renderCard={(c) => (
              <span className="block">
                <span className="flex items-center justify-between gap-2"><span className="min-w-0 font-semibold text-fg [overflow-wrap:anywhere]">{c.customerName}</span><Badge tone={resultTone(c)} className="shrink-0">{result(c)}</Badge></span>
                <span className="mt-1 block text-xs text-fg-muted">{c.durationSec ? mmss(c.durationSec) : 'no length'} · {formatWhen(c.createdAt)}</span>
              </span>
            )} />
        )}
      </Card>
    </div>
  );
}
