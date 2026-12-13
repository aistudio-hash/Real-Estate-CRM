/** Business overview with assignment queues and project performance. */
import { useState } from 'react';
import { Link } from '@/lib/router';
import { ArrowUpRight, Bot, CalendarCheck, Check, KeyRound, Phone, Plus, UserRoundCheck, UsersRound } from 'lucide-react';
import { STAGES } from '@/data/stages';
import type { FunnelStage } from '@/data/types';
import { useDashboard, useLeads, useProjects, useToggleTask } from '@/data/queries';
import { env } from '@/lib/env';
import { formatCount, formatINR, formatINRRange } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { useSession } from '@/store/session';
import { SalesQueue } from '@/components/domain/SalesQueue';
import { MetricCard } from '@/components/ui/metric-card';
import { useLeadForm } from '@/store/leadForm';
import { Avatar, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { Pipeline } from '@/components/domain/Pipeline';
import { QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';
import { Waveform } from '@/components/domain/LiveCall';

// Real data: AI calling arrives with a later phase; the header shows today's date.
const real = env.data === 'api';
const today = () => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());

export function HomePage() {
  const { data, isError, error, refetch } = useDashboard();
  const personal = useSession((state) => state.session?.role === 'sales_executive');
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
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-fg-muted">{real ? today() : 'Thursday, 11 December'} · Business overview</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-fg">{personal ? 'My sales desk' : 'Sales overview'}</h2>
          <p className="mt-1 text-sm text-fg-secondary">{!ready ? 'Loading your tasks…' : open > 0 ? `${open} ${open === 1 ? 'item needs' : 'items need'} your attention today.` : 'You’re all caught up.'}</p>
        </div>
        <div className="flex items-center gap-3">
          <SimulatedBadge label="Demo data" />
          <Button onClick={openCreate}><Plus />Add lead</Button>
        </div>
      </section>

      <section aria-label="Business numbers this month" className={cn("metric-strip", personal && "order-2")}>
        {!s ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px] rounded-lg" />) : <>
          <MetricCard icon={<UsersRound />} label="New leads" value={formatCount(s.newLeads)} delta={s.newLeadsDeltaPct === null ? undefined : { text: `${s.newLeadsDeltaPct}%`, positive: s.newLeadsDeltaPct >= 0 }}
            hint={s.newLeadsDeltaPct === null ? 'this month' : 'vs last month'} />
          <MetricCard icon={<UserRoundCheck />} label="Qualified" value={formatCount(s.qualified)} hint={`${s.newLeads ? Math.round((s.qualified / s.newLeads) * 100) : 0}% of new leads`} />
          <MetricCard icon={<CalendarCheck />} label="Site visits" value={s.siteVisits === null ? '—' : formatCount(s.siteVisits)} hint={s.siteVisitsThisSaturday === null ? 'Not connected yet' : `${s.siteVisitsThisSaturday} this Saturday`} />
          <MetricCard icon={<KeyRound />} label="Bookings" value={formatCount(s.bookings)} hint={s.bookingValue === null ? `${s.conversionPct}% conversion` : `${formatINR(s.bookingValue)} · ${s.conversionPct}% conversion`} />
        </>}
      </section>

      <div className={cn(!personal && 'grid items-start gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]')}>
        <SalesQueue personal={personal} />
        {!personal && <ProjectComparison />}
      </div>
      <div className="order-3 grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(336px,1fr)] lg:grid-rows-[auto_1fr]">
        <Card className="min-w-0 lg:row-span-2">
          <CardHeader title="Pipeline" description={<>Select a stage to see its leads<span className="max-sm:hidden">. Percentages compare each count with the previous stage.</span></>} action={<Link to="/pipeline" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Open<ArrowUpRight /></Link>} />
          <CardBody className="pt-3">
            {s ? <Pipeline counts={s.stageCounts} selected={stage} onSelect={setStage} /> : <Skeleton className="h-64" />}
            <div className="mt-4 rounded-md border border-default">
              <p aria-live="polite" className="rounded-t-md border-b border-subtle bg-page px-4 py-2.5 text-xs font-medium text-fg-secondary">{stageLabel} · {real ? `${(sample.data?.length ?? 0) > 6 ? 'first 6' : stageLeads.length} in this stage` : `sample of ${stageLeads.length} from demo data`}</p>
              {sample.isPending || sample.isPlaceholderData ? <Skeleton className="h-32" /> : sample.isError ? <ErrorState body={sample.error.message} onRetry={() => sample.refetch()} /> : stageLeads.length === 0 ? <EmptyState title={real ? `No leads in ${stageLabel}` : `No sample leads in ${stageLabel}`} className="py-6" /> : (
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
        <Card className="min-w-0 max-lg:order-first">
          <CardHeader title="Needs your attention" action={<Badge tone={open ? 'accent' : 'neutral'}>{ready ? `${open} open` : 'Loading…'}</Badge>} />
          <CardBody className="pt-5">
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
                    <li key={a.id} className={cn('flex items-center gap-3 py-3 transition-colors transition-fms', isDone && 'bg-page')}>
                      {real && a.kind === 'lead' ? <Link to={`/leads/${a.leadId}`} aria-label={`Open ${name} to assign an owner`} className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-fg-muted hover:border-accent"><ArrowUpRight className="size-3.5" aria-hidden /></Link> : (
                      <button aria-pressed={isDone} aria-label={isDone ? `Mark ${name} as not done` : `Mark ${name} as done`}
                        onClick={tick}
                        className={cn('grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors transition-fms after:absolute after:-inset-2.5 relative',
                          isDone ? 'border-accent bg-accent text-on-accent' : 'border-fg-muted hover:border-accent')}>
                        {isDone && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
                      </button>)}
                      <div className="min-w-0 flex-1">
                        <p className={cn('truncate text-sm font-medium text-fg', isDone && 'line-through')}>{real ? <Link to={`/leads/${a.leadId}`} className="hover:underline">{name}</Link> : name}</p>
                        <p className="mt-0.5 text-xs text-fg-muted">{a.reason}</p>
                      </div>
                      {isDone ? <Badge tone="success">Done</Badge> : a.urgency === 'overdue' ? <Badge tone="error">Overdue</Badge> : a.urgency === 'new' ? <Badge tone="info">New</Badge> : <Badge tone="neutral">{a.due ?? 'Today'}</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card className="min-w-0 p-5 max-sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-md font-semibold"><Bot className="size-5 text-ai" aria-hidden />AI calling</h2>
            <SimulatedBadge />
          </div>
          {real ? <p className="mt-3 text-sm text-fg-muted">Not connected yet.</p> : !s ? <Skeleton className="mt-3 h-20" /> : s.aiCalls ? (
            <>
              <p className="mt-4 text-sm text-fg-secondary"><strong className="tabular text-lg text-fg">{formatCount(s.aiCalls.placed)}</strong> calls this month</p>
              <p className="text-sm text-fg-secondary">{s.aiCalls.qualifiedPct}% qualified ({s.aiCalls.qualifiedDeltaPts > 0 && '+'}{s.aiCalls.qualifiedDeltaPts} pts)</p>
              <div className="mt-4 flex items-center justify-between gap-3 border-t border-subtle pt-4">
                <Waveform bars={22} active={s.aiCalls.liveNow > 0} />
                <Link to="/ai-calling" className={buttonVariants({ variant: 'ai', size: 'sm' })}><Phone aria-hidden />{s.aiCalls.liveNow} live now<ArrowUpRight aria-hidden /></Link>
              </div>
            </>
          ) : <p className="mt-3 text-sm text-fg-muted">No calls this month.</p>}
        </Card>
      </div>
    </div>
  );
}

function ProjectComparison() {
  const businessId = useSession(s => s.activeBusinessId ?? s.session?.businessId);
  const query = useProjects(businessId ?? undefined);
  const projects = [...(query.data ?? [])].sort((a, b) => b.leads - a.leads).slice(0, 4);
  return (
    <section aria-labelledby="project-comparison" className="min-w-0">
      <div className="mb-2 flex min-h-9 items-center justify-between gap-2">
        <h2 id="project-comparison" className="text-md font-semibold">Project performance</h2>
        <Link to="/projects" className="inline-flex items-center gap-1 text-sm font-semibold text-accent-subtle-fg hover:underline">All projects<ArrowUpRight className="size-4" aria-hidden /></Link>
      </div>
      {query.isError ? <ErrorState body={query.error.message} onRetry={() => query.refetch()} /> :
        query.isPending ? <Skeleton className="h-32" /> :
        projects.length === 0 ? <p className="text-sm text-fg-muted">No projects yet.</p> :
          <table className="w-full text-right text-sm tabular max-sm:text-xs" aria-labelledby="project-comparison">
            <thead className="text-xs text-fg-secondary"><tr>
              <th scope="col" className="py-2 text-left">Project</th>
              <th scope="col">Leads</th><th scope="col" className="px-2">Bookings</th><th scope="col">% of leads</th>
            </tr></thead>
            <tbody className="divide-y divide-subtle">
              {projects.map(p => (
                <tr key={p.id}>
                  <th scope="row" className="max-w-32 text-left font-semibold">
                    <Link className="block truncate py-2.5 pr-2 text-accent-subtle-fg hover:underline" to={`/projects/${p.id}`}>{p.name}</Link>
                  </th>
                  <td>{formatCount(p.leads)}</td><td className="px-2">{formatCount(p.bookings)}</td>
                  <td>{p.leads ? (100 * p.bookings / p.leads).toFixed(1) + '%' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>}
    </section>
  );
}
