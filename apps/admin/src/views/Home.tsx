/** Direction D Home: greeting → 4 numbers → pipeline → what needs you → AI calling line. */
import { useState } from 'react';
import { Link } from '@/lib/router';
import { ArrowUpRight, Bot, Check, Phone, Plus } from 'lucide-react';
import { STAGES } from '@/data/stages';
import type { FunnelStage } from '@/data/types';
import { useDashboard, useLeads, useToggleTask } from '@/data/queries';
import { env } from '@/lib/env';
import { formatCount, formatINR, formatINRRange } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { MetricCard } from '@/components/ui/metric-card';
import { useLeadForm } from '@/store/leadForm';
import { Avatar, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { Pipeline } from '@/components/domain/Pipeline';
import { QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';
import { Waveform } from '@/components/domain/LiveCall';

// Real data: site visits and AI calling arrive with later phases; the header shows today's date.
const real = env.data === 'api';
const today = () => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());

export function HomePage() {
  const { data, isError, error, refetch } = useDashboard();
  const openCreate = useLeadForm((s) => s.openCreate);
  const [stage, setStage] = useState<FunnelStage>('site_visit');
  const [done, setDone] = useState<Set<string>>(new Set());
  const toggleTask = useToggleTask();
  const sample = useLeads({ stage });

  if (isError) return <ErrorState body={error.message} onRetry={() => refetch()} />;
  const ready = !!data;
  const [s, attention] = data ?? [null, []];
  const stageLeads = (sample.data ?? []).slice(0, real ? 6 : undefined);
  const stageLabel = STAGES.find((x) => x.id === stage)!.label;
  const open = attention.filter((a) => !done.has(a.id)).length;

  return (
    <div className="flex flex-col gap-6 max-sm:gap-4">
      <section className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-fg max-sm:text-xl">{real ? today() : 'Thursday, 11 December'}</h2>
          <p className="mt-1 text-sm text-fg-secondary">{open > 0 ? `${open} ${open === 1 ? 'thing needs' : 'things need'} you today. Everything else is on track.` : 'You’re all caught up.'}</p>
        </div>
        <div className="flex gap-2">
          <SimulatedBadge label="Demo data" />
          <Button onClick={openCreate}><Plus />Add lead</Button>
        </div>
      </section>

      <section aria-label="Key numbers, last 30 days" className="grid grid-cols-4 gap-4 max-xl:grid-cols-2 max-sm:gap-3">
        {!s ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px] rounded-lg" />) : <>
          <MetricCard label="New leads" value={formatCount(s.newLeads)} delta={s.newLeadsDeltaPct === null ? undefined : { text: `${s.newLeadsDeltaPct}%` }}
            hint={s.newLeadsDeltaPct === null ? 'this month' : 'vs last month'} />
          <MetricCard label="Qualified" value={formatCount(s.qualified)} hint={`${s.newLeads ? Math.round((s.qualified / s.newLeads) * 100) : 0}% of new leads`} />
          <MetricCard label="Site visits" value={s.siteVisits === null ? '—' : formatCount(s.siteVisits)} hint={s.siteVisitsThisSaturday === null ? 'Not connected yet' : `${s.siteVisitsThisSaturday} this Saturday`} />
          <MetricCard label="Bookings" value={formatCount(s.bookings)} hint={s.bookingValue === null ? `${s.conversionPct}% conversion` : `${formatINR(s.bookingValue)} · ${s.conversionPct}% conversion`} />
        </>}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(320px,400px)] items-start gap-6 max-lg:grid-cols-1 max-sm:gap-4">
        <Card>
          <CardHeader title="Pipeline" description="Tap a stage to see who’s in it" action={<Link to="/pipeline" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Open<ArrowUpRight /></Link>} />
          <CardBody className="pt-3">
            {s ? <Pipeline counts={s.stageCounts} selected={stage} onSelect={setStage} /> : <Skeleton className="h-64" />}
            <div className="mt-4 rounded-md border border-subtle bg-page">
              <p className="border-b border-subtle px-4 py-2.5 text-xs text-fg-muted">{stageLabel} · {real ? `${(sample.data?.length ?? 0) > 6 ? 'first 6' : stageLeads.length} in this stage` : `sample of ${stageLeads.length} from demo data`}</p>
              {sample.isPending || sample.isPlaceholderData ? <Skeleton className="h-32" /> : stageLeads.length === 0 ? <EmptyState title={real ? `No leads in ${stageLabel}` : `No sample leads in ${stageLabel}`} className="py-6" /> : (
                <ul className="divide-y divide-subtle">
                  {stageLeads.map((l) => (
                    <li key={l.id}>
                      <Link to={`/leads/${l.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-hover">
                        <Avatar name={l.customerName} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-fg">{l.customerName}</span>
                          <span className="block truncate text-xs text-fg-muted">{[l.requirements.propertyType, (l.requirements.budgetMin || l.requirements.budgetMax) && formatINRRange(l.requirements.budgetMin, l.requirements.budgetMax)].filter(Boolean).join(' · ') || l.nextStep}</span>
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
            {!ready ? <Skeleton className="h-64" /> : attention.length === 0 ? <EmptyState icon={<Check />} title="Nothing needs you right now" body="Overdue tasks, today’s tasks and new leads without an owner show up here." className="py-6" /> : (
              <ul className="-my-3 flex flex-col divide-y divide-subtle">
                {attention.map((a) => {
                  const name = a.customerName ?? 'Lead';
                  const isDone = done.has(a.id);
                  // Real data: ticking a task marks it done (or not) on the server; a new lead is assigned from its page.
                  const flip = () => setDone((d) => { const n = new Set(d); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; });
                  const tick = () => {
                    flip();
                    if (real && a.kind === 'task') toggleTask.mutate({ taskId: a.id, leadId: a.leadId }, { onError: (e) => { flip(); toast({ tone: 'error', title: 'Couldn’t update the task', body: e.message }); } });
                  };
                  return (
                    <li key={a.id} className={cn('flex items-center gap-3 py-3 transition-opacity transition-fms', isDone && 'opacity-55')}>
                      {real && a.kind === 'lead' ? <Link to={`/leads/${a.leadId}`} aria-label={`Open ${name} to assign an owner`} className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-strong hover:border-accent"><ArrowUpRight className="size-3.5" aria-hidden /></Link> : (
                      <button aria-pressed={isDone} aria-label={isDone ? `Mark ${name} as not done` : `Mark ${name} as done`}
                        onClick={tick}
                        className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors transition-fms after:absolute after:-inset-2.5 relative',
                          isDone ? 'border-accent bg-accent text-on-accent' : 'border-strong hover:border-accent')}>
                        {isDone && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
                      </button>)}
                      <div className="min-w-0 flex-1">
                        <p className={cn('truncate text-sm font-medium text-fg', isDone && 'line-through')}>{real ? <Link to={`/leads/${a.leadId}`} className="hover:underline">{name}</Link> : name}</p>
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

      {real ? (
        <Card className="flex flex-wrap items-center gap-4 p-4 max-sm:gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-sunken text-fg-muted"><Bot className="size-5" aria-hidden /></span>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-fg">AI calling</p><p className="text-xs text-fg-muted">Not connected yet. It arrives with backend phase 5.</p></div>
        </Card>
      ) : (
      <Card className="flex flex-wrap items-center gap-4 border-ai-border bg-ai-subtle/40 p-4 max-sm:gap-3">
        <span className="grid size-10 place-items-center rounded-full bg-ai-subtle text-ai"><Bot className="size-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">AI calling {s?.aiCalls && <span className="font-normal text-fg-secondary">· {formatCount(s.aiCalls.placed)} calls this month, {s.aiCalls.qualifiedPct}% qualified (+{s.aiCalls.qualifiedDeltaPts} pts)</span>}</p>
          <p className="text-xs text-fg-muted">Simulated — no real calls are placed in this prototype.</p>
        </div>
        <Waveform bars={14} className="max-sm:hidden" />
        <Button variant="ai" size="sm" className="max-sm:w-full" onClick={() => toast({ tone: 'info', title: 'Live calls (simulated)', body: '3 demo calls in progress.' })}><Phone />{s?.aiCalls?.liveNow ?? 0} live now</Button>
      </Card>
      )}
    </div>
  );
}
