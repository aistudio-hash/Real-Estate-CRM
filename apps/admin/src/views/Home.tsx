/**
 * Business overview: welcome banner, headline numbers, lead conversion and what needs you beside recent
 * activity and sales performance, then hot leads and featured projects.
 */
import { useState, type PointerEvent } from 'react';
import { Link } from '@/lib/router';
import { ArrowRight, ArrowUpRight, Check, Handshake, ListChecks, MessagesSquare, Plus } from 'lucide-react';
import { Building2, CalendarCheck, KeyRound, Phone, UserPlus, UsersRound, type IconComponent } from '@/components/ui/icons';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useReducedMotion } from 'motion/react';
import { STAGES } from '@/data/stages';
import type { FunnelStage, ProjectDetail, ReportRange } from '@/data/types';
import { HotLeads } from './home/Showcase';
import { useDashboard, useLeads, useProjects, useReport, useSiteVisits, useToggleTask } from '@/data/queries';
import { env } from '@/lib/env';
import { formatCount, formatINR, formatINRRange, todayIST } from '@/lib/format';
import { visitDay } from '@/data/visits';
import { cn } from '@/lib/cn';
import { stageVar } from '@fms/design-tokens';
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
import { ProjectStatusPill } from '@/components/domain/PlatformPills';
import { Segmented } from '@/components/ui/controls';
import { CountUp } from '@/components/ui/count-up';
import { ProgressRing, Sparkline } from '@/components/ui/viz';
import villa from '@/assets/hero-villa.webp';
import { ProjectCover } from './projects/ProjectCover';

// Next.js imports an image as { src }, Vite (tests) as a plain URL.
const villaUrl = typeof villa === 'string' ? villa : villa.src;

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
/** The banner photo leans a few pixels towards a mouse (touch and reduced motion leave it still, see .fms-hero-photo). */
const follow = (e: PointerEvent<HTMLElement>) => {
  if (e.pointerType !== 'mouse') return;
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--px', (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(2));
  e.currentTarget.style.setProperty('--py', (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(2));
};
const settle = (e: PointerEvent<HTMLElement>) => { e.currentTarget.style.removeProperty('--px'); e.currentTarget.style.removeProperty('--py'); };
const units = (p: ProjectDetail) => p.unitTypes.reduce((a, u) => ({ total: a.total + u.total, available: a.available + u.available }), { total: 0, available: 0 });

export function HomePage() {
  const { data, isError, error, refetch } = useDashboard();
  const personal = useSession((state) => state.session?.role === 'sales_executive');
  const firstName = useSession((state) => state.session?.name.split(' ')[0] ?? '');
  const businessId = useSession((st) => st.activeBusinessId ?? st.session?.businessId);
  const projects = useProjects(businessId ?? undefined);
  // Same cached query as the sales chart's default period: feeds the KPI sparklines.
  const trend = useReport('12m').data?.trend;
  // Visits per day for the next seven days, counted the same way as the Site visits page's "week ahead".
  const visits = useSiteVisits().data;
  const visitWeek = visits && Array.from({ length: 7 }, (_, i) => { const key = todayIST(new Date(Date.now() + i * 864e5)); return visits.filter((v) => v.status !== 'cancelled' && visitDay(v) === key).length; });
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
    <div className="fms-page">
      <section aria-labelledby="welcome" onPointerMove={follow} onPointerLeave={settle}
        className="fms-hero fms-enter relative isolate overflow-hidden rounded-xl text-white shadow-lg">
        <div className="fms-hero-photo absolute inset-y-0 right-0 -z-20 w-[64%] max-md:w-full max-md:opacity-45" aria-hidden>
          <img src={villaUrl} alt="" width={1500} height={810} fetchPriority="high" className="size-full object-cover object-[50%_58%]" />
        </div>
        <div className="fms-hero-wash absolute inset-0 -z-10" aria-hidden />
        <div className="fms-hero-glow absolute -bottom-32 left-[28%] -z-10 size-80" aria-hidden />
        <svg viewBox="0 0 400 240" className="absolute inset-y-0 left-[34%] -z-10 h-full max-lg:hidden" fill="none" aria-hidden>
          <path d="M10 250C40 130 130 50 330 34" pathLength={1} stroke="var(--fms-highlight)" strokeWidth="1.5" strokeOpacity=".7" strokeDasharray="1" className="motion-safe:animate-[fms-draw_1800ms_var(--fms-ease-out)_300ms_backwards]" />
        </svg>
        <div className="fms-hero-sweep absolute inset-y-0 left-0 -z-10 w-1/3 motion-reduce:hidden" aria-hidden />
        <div className="flex items-center justify-between gap-6 p-8 max-lg:p-6 max-sm:p-5">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-white/85">
              <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 backdrop-blur-sm">{real ? today() : 'Thursday, 11 December'} · {personal ? 'My sales desk' : 'Sales overview'}</span>
              <SimulatedBadge label="Demo data" />
            </p>
            <h2 id="welcome" className="mt-3 text-[34px] font-bold leading-tight tracking-tight max-lg:text-2xl max-sm:text-xl">{greeting()}{firstName && <>, <span className="text-[#5fe0d3]">{firstName}</span></>}</h2>
            <p className="mt-1.5 text-base text-white/85">{!ready ? 'Loading your tasks…' : open > 0 ? `${open} ${open === 1 ? 'item needs' : 'items need'} your attention today.` : 'You’re all caught up.'}</p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button onClick={openCreate} className="bg-[#21bfaf] text-[#001d55] hover:bg-[#4fd3c5] hover:shadow-[0_10px_26px_-8px_#21bfaf] focus-visible:outline-white"><Plus />Add lead</Button>
              <Link to="/pipeline" className={buttonVariants({ variant: 'ghost', className: 'group/go border border-white/35 bg-white/10 text-white backdrop-blur-sm hover:border-white/60 hover:bg-white/20 hover:text-white focus-visible:outline-white' })}>View pipeline<ArrowRight className="transition-transform transition-fms group-hover/go:translate-x-0.5" /></Link>
            </div>
          </div>
          {trend && trend.length > 1 && (
            <div className="shrink-0 rounded-lg border border-white/25 bg-[#001d55]/45 px-4 py-3 shadow-lg backdrop-blur-md max-xl:hidden">
              <p className="text-xs font-medium text-white/85">Leads, last 12 months</p>
              <p className="tabular mt-0.5 text-xl font-bold"><CountUp value={trend.reduce((a, t) => a + t.leads, 0)} /></p>
              <div className="mt-2 [--fms-chart-1:#5fe0d3] [--fms-text-muted:rgb(255_255_255/.6)]"><Sparkline data={trend.map((t) => t.leads)} label="Leads per month, last 12 months" width={168} height={44} /></div>
            </div>
          )}
        </div>
      </section>

      {personal && <QueueRow personal />}

      <section aria-label="Business numbers this month" className="metric-strip">
        {!s ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[136px] rounded-lg" />) : <>
          {(() => {
            const u = projects.data?.reduce((a, p) => { const x = units(p); return { total: a.total + x.total, available: a.available + x.available }; }, { total: 0, available: 0 });
            return <MetricCard icon={<Building2 />} label="Total properties"
              value={projects.data ? <CountUp value={projects.data.length} /> : '—'}
              hint={!u ? 'Loading projects…' : u.total ? `${formatCount(u.available)} of ${formatCount(u.total)} units available (${Math.round(((u.total - u.available) / u.total) * 100)}% sold)` : 'projects in this workspace'} />;
          })()}
          <MetricCard icon={<UsersRound />} spark={trend && { data: trend.map((t) => t.leads), label: 'Leads per month, last 12 months' }} label="New leads" value={<CountUp value={s.newLeads} />} delta={s.newLeadsDeltaPct === null ? undefined : { text: `${s.newLeadsDeltaPct}%`, positive: s.newLeadsDeltaPct >= 0 }}
            hint={`${formatCount(s.qualified)} qualified (${s.newLeads ? Math.round((s.qualified / s.newLeads) * 100) : 0}%)`} />
          <MetricCard icon={<CalendarCheck />} spark={visitWeek?.some(Boolean) ? { data: visitWeek, label: 'Visits per day, next 7 days' } : undefined} label="Site visits" value={s.siteVisits === null ? '—' : <CountUp value={s.siteVisits} />} hint={s.siteVisitsThisSaturday === null ? 'Not connected yet' : `${s.siteVisitsThisSaturday} this Saturday`} />
          <MetricCard icon={<KeyRound />} spark={trend && { data: trend.map((t) => t.bookings), label: 'Bookings per month, last 12 months' }} label="Bookings" value={<CountUp value={s.bookings} />} hint={s.bookingValue === null ? `${s.conversionPct}% conversion` : `${formatINR(s.bookingValue)} · ${s.conversionPct}% conversion`} />
        </>}
      </section>

      {/* Two columns that each stack freely, so a short card never leaves a hole beside a tall one. */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(336px,1fr)]">
        <div className="grid min-w-0 gap-5">
        <Card className="fms-enter min-w-0">
          <CardHeader className="max-sm:flex-wrap" title="Lead conversion" description={<>Select a stage to see its leads<span className="max-sm:hidden">. Percentages compare each count with the previous stage.</span></>}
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
        {/* Before the activity feed on tablet/phone: what needs you comes first. */}
        <Card className="fms-enter min-w-0">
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
                      {isDone ? <Badge tone="success">Done</Badge> : a.urgency === 'overdue' ? <Badge tone="error">Overdue</Badge> : a.urgency === 'new' ? <Badge tone="info">New</Badge> : <Badge tone="neutral">{!a.due || a.due === todayIST() ? 'Today' : a.due}</Badge>}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardBody>
        </Card>
        </div>
        <div className="grid min-w-0 gap-5">
          <RecentActivity />
          <SalesPerformance />
        </div>
      </div>

      <HotLeads />

      <FeaturedProperties projects={projects} />
    </div>
  );
}

/** A sales rep's own queue (overdue, today, unassigned) at the top of their desk. */
function QueueRow({ personal }: { personal: boolean }) {
  return <Card className="fms-enter min-w-0 px-5 pb-3 pt-4 max-sm:px-4"><SalesQueue personal={personal} /></Card>;
}

type Tip = readonly { payload?: { label: string; leads: number; bookings: number } }[];
/** Bookings per period from the reports query, with leads alongside in the tooltip. */
function SalesPerformance() {
  const [range, setRange] = useState<ReportRange>('12m');
  const q = useReport(range);
  const still = useReducedMotion();
  const r = q.data;
  const totals = r?.trend.reduce((a, t) => ({ leads: a.leads + t.leads, bookings: a.bookings + t.bookings }), { leads: 0, bookings: 0 });
  const average = r && totals ? totals.bookings / r.trend.length : 0;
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
            <div className="relative h-56 w-full" role="img" aria-label={`Bookings per period, ${r.trend.map((t) => `${t.label} ${t.bookings}`).join(', ')}. Full figures are in Reports.`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r.trend} margin={{ top: 8, right: 20, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="fms-bar-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--fms-highlight)" />
                      <stop offset="100%" stopColor="var(--fms-button)" />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} stroke="var(--fms-chart-grid)" />
                  {/* At most six evenly spaced dates, so long labels such as "Dec 25" never touch. */}
                  <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--fms-border-strong)' }} tick={{ fill: 'var(--fms-text-muted)', fontSize: 12 }} tickMargin={10} height={34} interval={Math.ceil(r.trend.length / 6) - 1} />
                  <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={32} tickMargin={6} tick={{ fill: 'var(--fms-text-muted)', fontSize: 12 }} />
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
                  {/* Named in the legend below, never on the plot, where it used to collide with bars and dates. */}
                  {average > 0 && <ReferenceLine y={average} stroke="var(--fms-text-muted)" strokeDasharray="4 4" strokeOpacity={0.7} />}
                  <Bar dataKey="bookings" name="Bookings" radius={[6, 6, 0, 0]} maxBarSize={36}
                    isAnimationActive={!still} animationDuration={800} animationEasing="ease-out">
                    {/* The latest period stands out; earlier ones step back. */}
                    {r.trend.map((t, i) => <Cell key={t.label} fill="url(#fms-bar-fill)" fillOpacity={i === r.trend.length - 1 ? 1 : 0.6} className="transition-[fill-opacity] duration-200 hover:[fill-opacity:1]" />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              {totals.bookings === 0 && <p className="pointer-events-none absolute inset-x-0 top-[36%] text-center text-sm text-fg-muted"><span className="rounded-full border border-default bg-surface px-3 py-1.5">No bookings in this period yet</span></p>}
            </div>
          )}
          {totals.bookings > 0 && (
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-muted" aria-label="Legend">
              <li className="flex items-center gap-2"><span className="size-2.5 rounded-[3px] bg-[var(--fms-highlight)]" aria-hidden />Latest period</li>
              <li className="flex items-center gap-2"><span className="w-4 border-t border-dashed border-[var(--fms-text-muted)]" aria-hidden />Average <span className="tabular font-semibold text-fg-secondary">{formatCount(Math.round(average * 10) / 10)}</span></li>
            </ul>
          )}
          <Link to="/reports" className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-accent-subtle-fg hover:underline">Full report<ArrowUpRight className="size-4" aria-hidden /></Link>
        </>}
      </CardBody>
    </Card>
  );
}

/** What kind of step each stage is, for the activity timeline. */
const STAGE_ICON: Record<FunnelStage, IconComponent> = { acquisition: UserPlus, awareness: Phone, qualification: ListChecks, sales_conversation: MessagesSquare, site_visit: CalendarCheck, negotiation: Handshake, booking: KeyRound };

/** The leads touched most recently (real data lists them newest first). */
function RecentActivity() {
  const q = useLeads();
  const items = (q.data ?? []).slice(0, 5);
  return (
    <Card className="fms-enter min-w-0">
      <CardHeader title="Recent activities" action={<Link to="/leads" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>All leads<ArrowUpRight /></Link>} />
      <CardBody className="pt-4">
        {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : q.isPending ? <Skeleton className="h-48" /> : items.length === 0 ? <EmptyState title="No activity yet" className="py-6" /> : (
          <ol className="fms-stagger -mx-2 flex flex-col">
            {items.map((l) => {
              const at = STAGES.findIndex((x) => x.id === l.stage);
              const Icon = STAGE_ICON[l.stage];
              return (
                <li key={l.id} className="group/act relative flex items-center gap-3 rounded-md px-2 py-3 transition-colors transition-fms hover:bg-hover [&:not(:last-child)]:before:absolute [&:not(:last-child)]:before:left-[25px] [&:not(:last-child)]:before:top-1/2 [&:not(:last-child)]:before:h-full [&:not(:last-child)]:before:w-px [&:not(:last-child)]:before:bg-strong">
                  <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-button text-white ring-4 ring-surface transition-[background-color,scale] transition-fms group-hover/act:scale-105 group-hover/act:bg-button-hover" aria-hidden>
                    <Icon className="size-4" />
                    <span className="absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-surface" style={{ background: stageVar(at) }} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link to={`/leads/${l.id}`} className="block truncate text-sm font-semibold text-fg hover:underline">{l.customerName}</Link>
                    <p className="truncate text-xs text-fg-muted">{when(l.lastActivity)}</p>
                  </div>
                  <Badge tone="neutral" className="shrink-0">{STAGES[at]?.label}</Badge>
                </li>
              );
            })}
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
    <section aria-labelledby="featured" className="fms-enter fms-offscreen min-w-0">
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
