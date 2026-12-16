/**
 * Business overview: welcome banner, headline numbers, sales performance, lead conversion, what needs you,
 * recent activity and featured projects, then the team queue and project comparison.
 */
import { useState } from 'react';
import { Link } from '@/lib/router';
import { ArrowUpRight, Check, Plus } from 'lucide-react';
import { Bot, Building2, CalendarCheck, KeyRound, Phone, UsersRound } from '@/components/ui/icons';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useReducedMotion } from 'motion/react';
import { STAGES } from '@/data/stages';
import type { FunnelStage, ProjectDetail, ReportRange } from '@/data/types';
import { HotLeads, PlatformRow } from './home/Showcase';
import { useDashboard, useLeads, useProjects, useReport, useToggleTask } from '@/data/queries';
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
import { ProjectStatusPill } from '@/components/domain/PlatformPills';
import { Segmented } from '@/components/ui/controls';
import { CountUp } from '@/components/ui/count-up';
import { Architecture } from '@/components/ui/Architecture';
import { Donut, DistributionBar, ProgressRing } from '@/components/ui/viz';
import { PROJECT_STATUS_LABEL } from '@/components/domain/PlatformPills';
import { ProjectCover } from './projects/ProjectCover';

// Real data: AI calling arrives with a later phase; the header shows today's date.
const real = env.data === 'api';
const today = () => new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' }).format(new Date());
const greeting = () => {
  const h = Number(new Intl.DateTimeFormat('en-IN', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(new Date()));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};
/** Real data stores the last activity as a timestamp, the demo as ready-made text. */
const when = (v: string) => {
  const t = /^\d{4}-\d\d-\d\dT/.test(v) ? Date.parse(v) : NaN;
  if (Number.isNaN(t)) return v;
  const mins = Math.round((t - Date.now()) / 60_000);
  const rtf = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
  if (Math.abs(mins) < 60) return rtf.format(mins, 'minute');
  if (Math.abs(mins) < 1440) return rtf.format(Math.round(mins / 60), 'hour');
  return rtf.format(Math.round(mins / 1440), 'day');
};
const units = (p: ProjectDetail) => p.unitTypes.reduce((a, u) => ({ total: a.total + u.total, available: a.available + u.available }), { total: 0, available: 0 });

export function HomePage() {
  const { data, isError, error, refetch } = useDashboard();
  const personal = useSession((state) => state.session?.role === 'sales_executive');
  const firstName = useSession((state) => state.session?.name.split(' ')[0] ?? '');
  const businessId = useSession((st) => st.activeBusinessId ?? st.session?.businessId);
  const projects = useProjects(businessId ?? undefined);
  // Same cached query as the sales chart's default period: feeds the KPI sparklines.
  const trend = useReport('12m').data?.trend;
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
      <PlatformRow />
      <HotLeads />
      <section aria-labelledby="welcome" className="fms-banner fms-enter relative isolate overflow-hidden rounded-xl p-6 text-white shadow-lg max-sm:p-5">
        <Architecture className="pointer-events-none absolute -bottom-10 right-0 -z-10 w-[420px] opacity-25 max-md:hidden" />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white/70">{real ? today() : 'Thursday, 11 December'} · {personal ? 'My sales desk' : 'Sales overview'}</p>
            <h2 id="welcome" className="mt-1 text-2xl font-semibold tracking-tight max-sm:text-xl">{greeting()}{firstName && `, ${firstName}`}</h2>
            <p className="mt-1 text-sm text-white/80">{!ready ? 'Loading your tasks…' : open > 0 ? `${open} ${open === 1 ? 'item needs' : 'items need'} your attention today.` : 'You’re all caught up.'}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SimulatedBadge label="Demo data" />
            <Link to="/pipeline" className={buttonVariants({ variant: 'ghost', className: 'border border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:outline-white' })}>View pipeline</Link>
            <Button onClick={openCreate} className="bg-white text-[var(--fms-navy)] hover:bg-white/90 hover:shadow-[0_8px_20px_-8px_rgb(0_0_0/.5)] focus-visible:outline-white"><Plus />Add lead</Button>
          </div>
        </div>
      </section>

      {personal && <QueueRow personal />}

      <section aria-label="Business numbers this month" className="metric-strip">
        {!s ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px] rounded-lg" />) : <>
          {(() => {
            const u = projects.data?.reduce((a, p) => { const x = units(p); return { total: a.total + x.total, available: a.available + x.available }; }, { total: 0, available: 0 });
            return <MetricCard icon={<Building2 />} label="Total properties"
              value={projects.data ? <CountUp value={projects.data.length} /> : '—'}
              ring={u?.total ? { value: ((u.total - u.available) / u.total) * 100, label: 'Units sold' } : undefined}
              hint={!u ? 'Loading projects…' : u.total ? `${formatCount(u.available)} of ${formatCount(u.total)} units available` : 'projects in this workspace'} />;
          })()}
          <MetricCard icon={<UsersRound />} tone="info" spark={trend && { data: trend.map((t) => t.leads), label: 'Leads per month, last 12 months' }} label="New leads" value={<CountUp value={s.newLeads} />} delta={s.newLeadsDeltaPct === null ? undefined : { text: `${s.newLeadsDeltaPct}%`, positive: s.newLeadsDeltaPct >= 0 }}
            progress={s.newLeads ? (s.qualified / s.newLeads) * 100 : undefined}
            hint={`${formatCount(s.qualified)} qualified (${s.newLeads ? Math.round((s.qualified / s.newLeads) * 100) : 0}%)`} />
          <MetricCard icon={<CalendarCheck />} tone="success" label="Site visits" value={s.siteVisits === null ? '—' : <CountUp value={s.siteVisits} />} hint={s.siteVisitsThisSaturday === null ? 'Not connected yet' : `${s.siteVisitsThisSaturday} this Saturday`} />
          <MetricCard icon={<KeyRound />} tone="warning" spark={trend && { data: trend.map((t) => t.bookings), label: 'Bookings per month, last 12 months' }} label="Bookings" value={<CountUp value={s.bookings} />} hint={s.bookingValue === null ? `${s.conversionPct}% conversion` : `${formatINR(s.bookingValue)} · ${s.conversionPct}% conversion`} />
        </>}
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(336px,1fr)]">
        <SalesPerformance />
        {/* Tasks come first on tablet/phone: what needs you beats the overview. */}
        <Card className="fms-enter min-w-0 max-lg:order-first">
          <CardHeader title="Needs your attention" action={<span className="flex items-center gap-2">
            {ready && attention.length > 0 && <ProgressRing value={((attention.length - open) / attention.length) * 100} label="Ticked off today" size={34} stroke={4}>{attention.length - open}/{attention.length}</ProgressRing>}
            <Badge tone={open ? 'accent' : 'neutral'}>{ready ? `${open} open` : 'Loading…'}</Badge></span>} />
          <CardBody className="pt-5">
            {!ready ? <Skeleton className="h-64" /> : attention.length === 0 ? <EmptyState icon={<Check />} title="Nothing needs you right now" body="Overdue tasks, today’s tasks and new leads without an owner show up here." className="py-6" /> : (
              <ul className="fms-stagger -my-3 flex flex-col divide-y divide-subtle">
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

      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(336px,1fr)]">
        <Card className="fms-enter min-w-0">
          <CardHeader title="Lead conversion" description={<>Select a stage to see its leads<span className="max-sm:hidden">. Percentages compare each count with the previous stage.</span></>}
            action={<span className="flex items-center gap-2">{s && <Badge tone="accent">{s.conversionPct}% booked</Badge>}<Link to="/pipeline" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Open<ArrowUpRight /></Link></span>} />
          <CardBody className="pt-3">
            {s ? <Pipeline counts={s.stageCounts} selected={stage} onSelect={setStage} /> : <Skeleton className="h-64" />}
            <div className="mt-4 rounded-md border border-default">
              <p aria-live="polite" className="rounded-t-md border-b border-subtle bg-page px-4 py-2.5 text-xs font-medium text-fg-secondary">{stageLabel} · {real ? `${(sample.data?.length ?? 0) > 6 ? 'first 6' : stageLeads.length} in this stage` : `sample of ${stageLeads.length} from demo data`}</p>
              {sample.isPending || sample.isPlaceholderData ? <Skeleton className="h-32" /> : sample.isError ? <ErrorState body={sample.error.message} onRetry={() => sample.refetch()} /> : stageLeads.length === 0 ? <EmptyState title={real ? `No leads in ${stageLabel}` : `No sample leads in ${stageLabel}`} className="py-6" /> : (
                <ul key={stage} className="fms-stagger divide-y divide-subtle">
                  {stageLeads.map((l) => (
                    <li key={l.id}>
                      <Link to={`/leads/${l.id}`} className="flex items-center gap-3 px-4 py-3 transition-colors transition-fms hover:bg-hover">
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

        <div className="flex min-w-0 flex-col gap-5">
          <RecentActivity />
          <PropertyStatus projects={projects} />
        <Card className="fms-enter min-w-0 p-5 max-sm:p-4">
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

      <FeaturedProperties projects={projects} />
      {!personal && <QueueRow personal={false} />}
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

/** Team (or personal) queue beside the project comparison, each on its own panel. */
function QueueRow({ personal }: { personal: boolean }) {
  return (
    <div className={cn('grid items-start gap-5', !personal && 'xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]')}>
      <Card className="fms-enter min-w-0 px-5 pb-3 pt-4 max-sm:px-4"><SalesQueue personal={personal} /></Card>
      {!personal && <Card className="fms-enter min-w-0 px-5 pb-3 pt-4 max-sm:px-4" style={{ ['--i' as string]: 1 }}><ProjectComparison /></Card>}
    </div>
  );
}

type Tip = readonly { payload?: { label: string; leads: number; bookings: number } }[];
/** Bookings per period from the reports query, with leads alongside in the tooltip. */
function SalesPerformance() {
  const [range, setRange] = useState<ReportRange>('12m');
  const q = useReport(range);
  const still = useReducedMotion();
  const r = q.data;
  const totals = r?.trend.reduce((a, t) => ({ leads: a.leads + t.leads, bookings: a.bookings + t.bookings }), { leads: 0, bookings: 0 });
  return (
    <Card className="fms-enter min-w-0">
      <CardHeader title="Sales performance" description="Bookings per period"
        action={<Segmented label="Period" value={range} onChange={setRange} options={[{ value: '30d', label: '30 days' }, { value: '90d', label: '90 days' }, { value: '12m', label: '12 months' }]} />}
        className="flex-wrap" />
      <CardBody className="pt-3">
        {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !r || !totals ? <Skeleton className="h-64" /> : <>
          <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-2">
            <div><dt className="text-xs text-fg-muted">Bookings</dt><dd className="tabular text-xl font-semibold text-fg"><CountUp value={totals.bookings} /></dd></div>
            <div><dt className="text-xs text-fg-muted">Leads</dt><dd className="tabular text-xl font-semibold text-fg"><CountUp value={totals.leads} /></dd></div>
            {r.bookingValue !== null && <div><dt className="text-xs text-fg-muted">Booking value</dt><dd className="tabular text-xl font-semibold text-fg">{formatINR(r.bookingValue)}</dd></div>}
          </dl>
          {totals.leads === 0 ? <EmptyState title="No leads in this period" className="py-6" /> : (
            <div className="h-56 w-full" role="img" aria-label={`Bookings per period, ${r.trend.map((t) => `${t.label} ${t.bookings}`).join(', ')}. Full figures are in Reports.`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r.trend} margin={{ top: 4, right: 4, bottom: 0, left: -12 }}>
                  <defs>
                    <linearGradient id="fms-bar-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--fms-chart-1)" stopOpacity={1} />
                      <stop offset="100%" stopColor="var(--fms-chart-1)" stopOpacity={0.55} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--fms-chart-grid)" />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--fms-text-muted)', fontSize: 12 }} dy={6} interval="preserveStartEnd" />
                  <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={40} tick={{ fill: 'var(--fms-text-muted)', fontSize: 12 }} />
                  <Tooltip cursor={{ fill: 'var(--fms-bg-hover)' }} content={(p) => {
                    const d = (p.payload as Tip | undefined)?.[0]?.payload;
                    return p.active && d ? (
                      <div className="rounded-md border border-default bg-raised px-3 py-2 text-xs shadow-md">
                        <p className="mb-1 font-semibold text-fg">{d.label}</p>
                        <p className="text-fg-secondary">Bookings <span className="tabular font-semibold text-fg">{formatCount(d.bookings)}</span></p>
                        <p className="text-fg-secondary">Leads <span className="tabular font-semibold text-fg">{formatCount(d.leads)}</span></p>
                      </div>
                    ) : null;
                  }} />
                  <ReferenceLine y={totals.bookings / r.trend.length} stroke="var(--fms-text-muted)" strokeDasharray="4 4" strokeOpacity={0.6}
                    label={{ value: 'Average', position: 'insideTopLeft', fill: 'var(--fms-text-muted)', fontSize: 11 }} />
                  <Bar dataKey="bookings" name="Bookings" radius={[6, 6, 0, 0]} maxBarSize={36}
                    isAnimationActive={!still} animationDuration={800} animationEasing="ease-out">
                    {/* The latest period stands out; earlier ones step back. */}
                    {r.trend.map((t, i) => <Cell key={t.label} fill="url(#fms-bar-fill)" fillOpacity={i === r.trend.length - 1 ? 1 : 0.45} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          {totals.leads > 0 && <p className="mt-2 text-xs text-fg-muted">Latest period highlighted · dashed line is the average.</p>}
          <Link to="/reports" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-accent-subtle-fg hover:underline">Full report<ArrowUpRight className="size-4" aria-hidden /></Link>
        </>}
      </CardBody>
    </Card>
  );
}

/** The leads touched most recently (real data lists them newest first). */
function RecentActivity() {
  const q = useLeads();
  const items = (q.data ?? []).slice(0, 5);
  return (
    <Card className="fms-enter min-w-0">
      <CardHeader title="Recent activities" action={<Link to="/leads" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>All leads<ArrowUpRight /></Link>} />
      <CardBody className="pt-4">
        {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : q.isPending ? <Skeleton className="h-48" /> : items.length === 0 ? <EmptyState title="No activity yet" className="py-6" /> : (
          <ol className="fms-stagger relative flex flex-col gap-4 before:absolute before:inset-y-2 before:left-[13px] before:w-px before:bg-subtle">
            {items.map((l) => (
              <li key={l.id} className="relative flex items-start gap-3">
                <Avatar name={l.customerName} size="sm" tone="accent" className="ring-4 ring-surface" />
                <div className="min-w-0 flex-1">
                  <Link to={`/leads/${l.id}`} className="block truncate text-sm font-medium text-fg hover:underline">{l.customerName}</Link>
                  <p className="truncate text-xs text-fg-muted">{when(l.lastActivity)}</p>
                </div>
                <Badge tone="neutral" className="shrink-0">{STAGES.find((x) => x.id === l.stage)?.label}</Badge>
              </li>
            ))}
          </ol>
        )}
      </CardBody>
    </Card>
  );
}

/** Up to three projects, selling ones first, as photo cards that lift on hover. */
function FeaturedProperties({ projects: q }: { projects: ReturnType<typeof useProjects> }) {
  const order = { selling: 0, pre_launch: 1, sold_out: 2, paused: 3 } as const;
  const list = [...(q.data ?? [])].sort((a, b) => order[a.status] - order[b.status] || b.leads - a.leads).slice(0, 3);
  if (q.isSuccess && list.length === 0) return null;
  return (
    <section aria-labelledby="featured" className="fms-enter min-w-0">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id="featured" className="text-md font-semibold">Featured properties</h2>
        <Link to="/projects" className="inline-flex items-center gap-1 text-sm font-semibold text-accent-subtle-fg hover:underline">All projects<ArrowUpRight className="size-4" aria-hidden /></Link>
      </div>
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : q.isPending ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-72 rounded-lg" />)}</div>
      ) : (
        <ul className="fms-stagger grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((p) => {
            const u = units(p);
            const soldPct = u.total ? Math.round(((u.total - u.available) / u.total) * 100) : 0;
            return (
              <li key={p.id} className="min-w-0">
                <Link to={`/projects/${p.id}`} className="fms-lift group block h-full overflow-hidden rounded-lg border border-default bg-surface shadow-xs">
                  <div className="relative overflow-hidden">
                    <ProjectCover projectId={p.id} hue={p.hue} name={p.configurations.join(' · ')} className="fms-zoom h-40" />
                    <span className="absolute left-3 top-3 rounded-full shadow-xs [&>span]:bg-surface/90 [&>span]:backdrop-blur"><ProjectStatusPill status={p.status} /></span>
                  </div>
                  <div className="flex flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-md font-semibold text-fg group-hover:text-accent-subtle-fg">{p.name}</h3>
                        <p className="truncate text-xs text-fg-muted">{p.locality}, {p.city}</p>
                      </div>
                      {p.startingPrice > 0 && <p className="shrink-0 text-right text-xs text-fg-muted">from<span className="block text-sm font-semibold text-fg">{formatINR(p.startingPrice)}</span></p>}
                    </div>
                    <div>
                      <div className="flex justify-between text-xs text-fg-muted"><span>{formatCount(u.available)} of {formatCount(u.total)} available</span><span>{soldPct}% sold</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full origin-left rounded-full bg-accent motion-safe:animate-[fms-bar_800ms_var(--fms-ease-out)_300ms_backwards]" style={{ width: `${soldPct}%` }} /></div>
                    </div>
                    <p className="flex gap-4 text-xs text-fg-secondary"><span><strong className="tabular text-fg">{formatCount(p.leads)}</strong> leads</span><span><strong className="tabular text-fg">{formatCount(p.bookings)}</strong> bookings</span></p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Projects by sales status, and how many of their units are still available. */
function PropertyStatus({ projects: q }: { projects: ReturnType<typeof useProjects> }) {
  if (!q.data?.length) return null;
  const statuses = (['selling', 'pre_launch', 'sold_out', 'paused'] as const).map((st) => ({ label: PROJECT_STATUS_LABEL[st], value: q.data.filter((p) => p.status === st).length }));
  const u = q.data.reduce((a, p) => { const x = units(p); return { total: a.total + x.total, available: a.available + x.available }; }, { total: 0, available: 0 });
  return (
    <Card className="fms-enter min-w-0">
      <CardHeader title="Property status" description="Projects by sales status" action={<Link to="/projects" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Projects<ArrowUpRight /></Link>} />
      <CardBody className="flex flex-col gap-5 pt-4">
        <Donut data={statuses.filter((x) => x.value > 0)} label="Projects by sales status" size={120}
          centre={<span><span className="block text-lg font-semibold tabular text-fg">{q.data.length}</span><span className="text-[11px] text-fg-muted">projects</span></span>} />
        {u.total > 0 && <div>
          <p className="mb-2 text-xs font-medium text-fg-secondary">Units across all projects</p>
          <DistributionBar label="Units across all projects" data={[{ label: 'Available', value: u.available, color: 'var(--fms-chart-2)' }, { label: 'Sold', value: u.total - u.available, color: 'var(--fms-accent)' }]} />
        </div>}
      </CardBody>
    </Card>
  );
}
