/** Direction D Home: greeting → 4 numbers → pipeline → what needs you → AI calling line. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Bot, Check, Phone, Plus } from 'lucide-react';
import { repositories } from '@/data/repositories';
import { leads as allLeads } from '@/data/mock/dataset';
import { STAGES } from '@/data/stages';
import type { FunnelStage } from '@/data/types';
import { useAsync } from '@/lib/useAsync';
import { formatCount, formatINR, formatINRRange } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { MetricCard } from '@/components/ui/metric-card';
import { Avatar, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { Pipeline } from '@/components/domain/Pipeline';
import { QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';
import { Waveform } from '@/components/domain/LiveCall';

export function HomePage() {
  const { state, reload } = useAsync(() => Promise.all([repositories.dashboard.summary(), repositories.dashboard.attention()]), []);
  const [stage, setStage] = useState<FunnelStage>('site_visit');
  const [done, setDone] = useState<Set<string>>(new Set());

  if (state.status === 'error') return <ErrorState body={state.error.message} onRetry={reload} />;
  const ready = state.status === 'ready';
  const [s, attention] = ready ? state.data : [null, []];
  const stageLeads = allLeads.filter((l) => l.stage === stage);
  const stageLabel = STAGES.find((x) => x.id === stage)!.label;
  const open = attention.filter((a) => !done.has(a.id)).length;

  return (
    <div className="flex flex-col gap-6 max-sm:gap-4">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-fg-muted">Thursday, 11 December</p>
          <h2 className="text-2xl font-bold tracking-tight text-fg max-sm:text-xl">Good morning, Kavya</h2>
          <p className="mt-1 text-sm text-fg-secondary">{open > 0 ? `${open} things need you today. Everything else is on track.` : 'You’re all caught up.'}</p>
        </div>
        <div className="flex gap-2">
          <SimulatedBadge label="Demo data" />
          <Button onClick={() => toast({ tone: 'info', title: 'Add lead', body: 'The add-lead form arrives with the funnel workspace (Sprint 4).' })}><Plus />Add lead</Button>
        </div>
      </section>

      <section aria-label="Key numbers, last 30 days" className="grid grid-cols-4 gap-4 max-xl:grid-cols-2 max-sm:gap-3">
        {!s ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px] rounded-lg" />) : <>
          <MetricCard label="New leads" value={formatCount(s.newLeads)} delta={{ text: `${s.newLeadsDeltaPct}%` }} hint="vs last month" />
          <MetricCard label="Qualified" value={formatCount(s.qualified)} hint={`${Math.round((s.qualified / s.newLeads) * 100)}% of new leads`} />
          <MetricCard label="Site visits" value={formatCount(s.siteVisits)} hint={`${s.siteVisitsThisSaturday} this Saturday`} />
          <MetricCard label="Bookings" value={formatCount(s.bookings)} hint={`${formatINR(s.bookingValue)} · ${s.conversionPct}% conversion`} />
        </>}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(320px,400px)] items-start gap-6 max-lg:grid-cols-1 max-sm:gap-4">
        <Card>
          <CardHeader title="Pipeline" description="Tap a stage to see who’s in it" action={<Link to="/pipeline" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Open<ArrowUpRight /></Link>} />
          <CardBody className="pt-3">
            {s ? <Pipeline counts={s.stageCounts} selected={stage} onSelect={setStage} /> : <Skeleton className="h-64" />}
            <div className="mt-4 rounded-md border border-subtle bg-page">
              <p className="border-b border-subtle px-4 py-2.5 text-xs font-semibold text-fg-muted">{stageLabel} · sample of {stageLeads.length} from demo data</p>
              {stageLeads.length === 0 ? <EmptyState title={`No sample leads in ${stageLabel}`} className="py-6" /> : (
                <ul className="divide-y divide-subtle">
                  {stageLeads.map((l) => (
                    <li key={l.id}>
                      <Link to={`/leads?lead=${l.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                        <Avatar name={l.customerName} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-fg">{l.customerName}</span>
                          <span className="block truncate text-xs text-fg-muted">{l.requirements.propertyType} · {formatINRRange(l.requirements.budgetMin, l.requirements.budgetMax)}</span>
                        </span>
                        <span className="text-right text-xs max-sm:hidden"><span className={cn('block font-medium', l.nextStepOverdue ? 'text-error' : 'text-fg-secondary')}>{l.nextStep}</span></span>
                        <QualificationPill status={l.qualification} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardBody>
        </Card>

        {/* Tasks come first on tablet/phone: what needs you beats the overview. */}
        <Card className="max-lg:order-first">
          <CardHeader title="Needs your attention" description={ready ? `${open} open` : 'Loading…'} />
          <CardBody className="pt-3">
            {!ready ? <Skeleton className="h-64" /> : (
              <ul className="flex flex-col gap-2">
                {attention.map((a) => {
                  const l = allLeads.find((x) => x.id === a.leadId)!;
                  const isDone = done.has(a.id);
                  return (
                    <li key={a.id} className={cn('flex items-center gap-3 rounded-md border border-subtle p-3 transition-opacity transition-fms', isDone && 'opacity-55')}>
                      <button aria-pressed={isDone} aria-label={isDone ? `Mark ${l.customerName} as not done` : `Mark ${l.customerName} as done`}
                        onClick={() => setDone((d) => { const n = new Set(d); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; })}
                        className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors transition-fms after:absolute after:-inset-2.5 relative',
                          isDone ? 'border-accent bg-accent text-on-accent' : 'border-strong hover:border-accent')}>
                        {isDone && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={cn('truncate text-sm font-semibold text-fg', isDone && 'line-through')}>{l.customerName}</p>
                        <p className="truncate text-xs text-fg-muted">{a.reason}</p>
                      </div>
                      {a.urgency === 'overdue' ? <Badge tone="error">Overdue</Badge> : a.urgency === 'new' ? <Badge tone="info">New</Badge> : <Badge tone="neutral">{a.due ?? 'Today'}</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="flex flex-wrap items-center gap-4 border-ai-border bg-ai-subtle/40 p-4 max-sm:gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-ai-subtle text-ai"><Bot className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">AI calling {s && <span className="font-normal text-fg-secondary">· {formatCount(s.aiCalls.placed)} calls this month, {s.aiCalls.qualifiedPct}% qualified (+{s.aiCalls.qualifiedDeltaPts} pts)</span>}</p>
          <p className="text-xs text-fg-muted">Simulated — no real calls are placed in this prototype.</p>
        </div>
        <Waveform bars={14} className="max-sm:hidden" />
        <Button variant="ai" size="sm" className="max-sm:w-full" onClick={() => toast({ tone: 'info', title: 'Live calls (simulated)', body: '3 demo calls in progress.' })}><Phone />{s?.aiCalls.liveNow ?? 0} live now</Button>
      </Card>
    </div>
  );
}
