/** AI calling dashboard: today's numbers, calls happening now, and recent calls. Every call is simulated. */
import { Link, useNavigate } from '@/lib/router';
import type { ColumnDef } from '@tanstack/react-table';
import { Headphones } from 'lucide-react';
import { BadgeCheck, PhoneCall, Settings2, Timer } from '@/components/ui/icons';
import { useCallStats, useCalls, useLeads } from '@/data/queries';
import type { AICall, Lead } from '@/data/types';
import { formatCount, formatWhen } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { Waveform } from '@/components/domain/LiveCall';
import { mmss, OUTCOME_TONE } from './callUtils';

export function AiCallingPage() {
  const calls = useCalls();
  const stats = useCallStats();
  const { data: leads = [] } = useLeads();
  const navigate = useNavigate();
  const lead = (c: AICall) => leads.find((l) => l.id === c.leadId);
  const live = (calls.data ?? []).filter((c) => c.status === 'live');
  const recent = (calls.data ?? []).filter((c) => c.status !== 'live');
  const s = stats.data;

  const columns: ColumnDef<AICall, unknown>[] = [
    { id: 'lead', header: 'Lead', accessorFn: (c) => lead(c)?.customerName ?? '', cell: ({ getValue }) => <span className="font-semibold text-fg">{getValue() as string}</span> },
    { id: 'outcome', header: 'Outcome', accessorFn: (c) => c.outcome ?? '', cell: ({ row: { original: c } }) => <Badge tone={OUTCOME_TONE[c.status]}>{c.outcome}</Badge> },
    { id: 'lang', header: 'Language', accessorKey: 'language', cell: ({ getValue }) => <span className="text-fg-secondary">{getValue() as string}</span> },
    { id: 'dur', header: 'Duration', accessorKey: 'durationSec', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{(getValue() as number) ? mmss(getValue() as number) : '—'}</span> },
    { id: 'when', header: 'When', accessorKey: 'startedAt', cell: ({ getValue }) => <span className="whitespace-nowrap text-fg-secondary">{formatWhen(getValue() as string)}</span> },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="AI calling" description={<>Your AI agent qualifies new leads by phone in their language. <SimulatedBadge label="All calls simulated" /></>}
        actions={<Link to="/ai-calling/agent" className={buttonVariants({ variant: 'secondary' })}><Settings2 />Agent settings</Link>} />

      <div className="grid grid-cols-4 gap-4 max-xl:grid-cols-2 max-sm:grid-cols-1">
        {s ? <>
          <MetricCard icon={<PhoneCall />} tone="ai" ring={{ value: s.connectedPct, label: "Calls connected" }} label="Calls today" value={formatCount(s.placedToday)} hint={`${s.connectedPct}% connected`} />
          <MetricCard icon={<BadgeCheck />} tone="success" ring={{ value: s.qualifiedPct, label: "Qualified of connected calls" }} label="Qualified" value={`${s.qualifiedPct}%`} hint="of connected calls" />
          <MetricCard icon={<Timer />} tone="info" label="Average call" value={mmss(s.avgDurationSec)} hint="minutes : seconds" />
          <Card className="flex flex-col gap-1 p-5 max-sm:p-4">
            <p className="text-sm font-medium text-fg-secondary">Minutes this month</p>
            <p className="tabular text-2xl font-semibold tracking-tight text-fg">{formatCount(s.minutesThisMonth)}<span className="text-sm font-medium text-fg-muted"> / {formatCount(s.minutesLimit)}</span></p>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-label="Minutes used" aria-valuenow={s.minutesThisMonth} aria-valuemin={0} aria-valuemax={s.minutesLimit} aria-valuetext={`${Math.round((s.minutesThisMonth / s.minutesLimit) * 100)}% of plan`}>
              <span className="block h-full rounded-full bg-[var(--fms-chart-1)]" style={{ width: `${(s.minutesThisMonth / s.minutesLimit) * 100}%` }} />
            </div>
          </Card>
        </> : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}
      </div>

      <section aria-labelledby="live-h" className="flex flex-col gap-3">
        <h3 id="live-h" className="flex items-center gap-2 text-md font-semibold text-fg"><span className="size-2 animate-pulse rounded-full bg-ai motion-reduce:animate-none" aria-hidden />Live now · {live.length}</h3>
        {calls.isPending ? <Skeleton className="h-40" /> : live.length === 0 ? <EmptyState icon={<PhoneCall />} title="No calls right now" body="Calls run within your calling hours." /> : (
          <ul className="grid grid-cols-3 gap-4 max-xl:grid-cols-2 max-md:grid-cols-1">
            {live.map((c) => <LiveCard key={c.id} c={c} lead={lead(c)} />)}
          </ul>
        )}
      </section>

      <Card>
        <CardHeader title="Recent calls" description="Summaries are written by the AI after each call (simulated)." />
        {calls.isError ? <div className="p-4"><ErrorState body={calls.error.message} onRetry={() => calls.refetch()} /></div> : (
          <DataTable data={recent} loading={calls.isPending} columns={columns} caption="Recent AI calls" getRowId={(c) => c.id} onRowClick={(c) => navigate(`/ai-calling/calls/${c.id}`)}
            renderCard={(c) => (
              <span className="block">
                <span className="flex items-center justify-between gap-2"><span className="font-semibold text-fg">{lead(c)?.customerName}</span><Badge tone={OUTCOME_TONE[c.status]}>{c.outcome}</Badge></span>
                <span className="mt-1 block text-xs text-fg-muted">{c.language} · {c.durationSec ? mmss(c.durationSec) : 'not connected'} · {formatWhen(c.startedAt)}</span>
              </span>
            )} />
        )}
      </Card>
    </div>
  );
}

function LiveCard({ c, lead }: { c: AICall; lead?: Lead }) {
  const last = c.transcript[Math.min(3, c.transcript.length - 1)];
  return (
    <li>
      <Card className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0"><p className="truncate font-semibold text-fg">{lead?.customerName}</p><p className="text-xs text-fg-muted">{c.agentName} (AI) · {c.language}</p></div>
          <Badge tone="ai">Live</Badge>
        </div>
        <Waveform bars={32} />
        <p className="line-clamp-2 text-sm text-fg-secondary">{last?.translation ?? last?.text}</p>
        <Link to={`/ai-calling/calls/${c.id}`} className={buttonVariants({ variant: 'ai', className: 'mt-auto' })}><Headphones />Listen in</Link>
      </Card>
    </li>
  );
}
