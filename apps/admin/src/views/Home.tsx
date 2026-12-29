/**
 * Business overview: slim welcome banner, four number cards beside the leads and bookings chart, leads by stage beside
 * units sold, your tasks and lead sources, then what needs you, recent activity, hot leads and featured projects.
 */
import { useState, type PointerEvent } from 'react';
import { Link } from '@/lib/router';
import { ArrowRight, ArrowUpRight, Check, Handshake, ListChecks, MessagesSquare, Plus } from 'lucide-react';
import { Building2, CalendarCheck, KeyRound, Phone, UserPlus, UsersRound, type IconComponent } from '@/components/ui/icons';
import { STAGES } from '@/data/stages';
import type { FunnelStage, ProjectDetail } from '@/data/types';
import { HeroPhoto } from './home/HeroPhoto';
import { HotLeads } from './home/Showcase';
import { NeedsYou, SoldGauge, SourceRing, StageBars, TrendCard } from './home/Overview';
import { useDashboard, useLeads, useProjects, useToggleTask } from '@/data/queries';
import { env } from '@/lib/env';
import { formatCount, formatINR, todayIST } from '@/lib/format';
import { cn } from '@/lib/cn';
import { stageVar } from '@fms/design-tokens';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { useSession } from '@/store/session';
import { SalesQueue } from '@/components/domain/SalesQueue';
import { MetricCard } from '@/components/ui/metric-card';
import { useLeadForm } from '@/store/leadForm';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { ProjectStatusPill } from '@/components/domain/PlatformPills';
import { CountUp } from '@/components/ui/count-up';
import { ProgressRing } from '@/components/ui/viz';
import { ProjectCover } from './projects/ProjectCover';
import { ResaleLine } from './projects/ResaleLine';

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
  const openCreate = useLeadForm((s) => s.openCreate);
  const [done, setDone] = useState<Set<string>>(new Set());
  const toggleTask = useToggleTask();

  if (isError) return <ErrorState body={error.message} onRetry={() => refetch()} />;
  const ready = !!data;
  const stock = (projects.data ?? []).map(units).reduce((a, u) => ({ total: a.total + u.total, available: a.available + u.available }), { total: 0, available: 0 });
  const [s, attention] = data ?? [null, []];
  const open = attention.filter((a) => !done.has(a.id)).length;

  return (
    <div className="fms-page">
      <section aria-labelledby="welcome" onPointerMove={follow} onPointerLeave={settle}
        className="fms-hero fms-enter relative isolate overflow-hidden rounded-xl text-white shadow-lg">
        <div className="fms-hero-photo absolute inset-y-0 right-0 -z-20 w-[64%] max-md:w-full max-md:opacity-45" aria-hidden>
          <HeroPhoto />
        </div>
        <div className="fms-hero-wash absolute inset-0 -z-10" aria-hidden />
        <div className="fms-hero-glow absolute -bottom-32 left-[28%] -z-10 size-80" aria-hidden />
        <div className="fms-hero-sweep absolute inset-y-0 left-0 -z-10 w-1/3 motion-reduce:hidden" aria-hidden />
        <div className="px-6 py-5 max-sm:p-5">
          <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-6 gap-y-4"><div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-white/85">
              <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 backdrop-blur-sm">{real ? today() : 'Thursday, 11 December'} · {personal ? 'My sales desk' : 'Sales overview'}</span>
              <SimulatedBadge label="Demo data" />
            </p>
            <h2 id="welcome" className="mt-2 text-2xl font-bold leading-tight tracking-tight max-sm:text-xl">{greeting()}{firstName && <>, <span className="text-[var(--fms-highlight)]">{firstName}</span></>}</h2>
            <p className="mt-1.5 text-base text-white/85">{!ready ? 'Loading your tasks…' : open > 0 ? `${open} ${open === 1 ? 'item needs' : 'items need'} your attention today.` : 'You’re all caught up.'}</p>
            </div><div className="flex flex-wrap items-center gap-3">
              <Button onClick={openCreate} className="focus-visible:outline-white"><Plus />Add lead</Button>
              <Link to="/pipeline" className={buttonVariants({ variant: 'ghost', className: 'group/go border border-white/35 bg-white/10 text-white backdrop-blur-sm hover:border-white/60 hover:bg-white/20 hover:text-white focus-visible:outline-white' })}>View pipeline<ArrowRight className="transition-transform transition-fms group-hover/go:translate-x-0.5" /></Link>
            </div>
          </div>
        </div>
      </section>

      {personal && <QueueRow personal />}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
        <section aria-label="Business numbers this month" className="fms-stagger grid grid-cols-2 gap-4 max-sm:gap-3">
          {!s ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[136px] rounded-xl" />) : <>
            <MetricCard icon={<Building2 />} label="Total properties" value={projects.data ? <CountUp value={projects.data.length} /> : '—'}
              pill={projects.data?.length ? `${projects.data.filter((p) => p.status === 'selling').length} selling` : undefined}
              hint={stock.total ? `${formatCount(stock.available)} of ${formatCount(stock.total)} units available` : 'projects in this workspace'} />
            <MetricCard icon={<UsersRound />} label="New leads" value={<CountUp value={s.newLeads} />}
              delta={s.newLeadsDeltaPct === null ? undefined : { text: `${s.newLeadsDeltaPct}%`, positive: s.newLeadsDeltaPct >= 0 }} hint={`${formatCount(s.qualified)} qualified`} />
            <MetricCard icon={<CalendarCheck />} label="Site visits" value={s.siteVisits === null ? '—' : <CountUp value={s.siteVisits} />}
              pill={s.siteVisitsThisSaturday === null ? undefined : `${s.siteVisitsThisSaturday} on Sat`} hint={s.siteVisits === null ? 'Not connected yet' : 'this month'} />
            <MetricCard icon={<KeyRound />} label="Bookings" value={<CountUp value={s.bookings} />} pill={`${s.conversionPct}% of leads`} hint={s.bookingValue === null ? 'this month' : `${formatINR(s.bookingValue)} booked`} />
          </>}
        </section>
        <TrendCard />
      </div>

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="grid min-w-0 sm:col-span-2 lg:col-span-1">{s ? <StageBars counts={s.stageCounts} /> : <Skeleton className="h-80 rounded-xl" />}</div>
        <div className="flex min-w-0 flex-col gap-4"><SoldGauge {...stock} /><NeedsYou open={open} /></div>
        <SourceRing />
      </div>

      {/* Two columns that each stack freely, so a short card never leaves a hole beside a tall one. */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(336px,1fr)]">
        <div className="grid min-w-0 gap-5">
        {/* Before the activity feed on tablet/phone: what needs you comes first. */}
        <Card className="fms-enter min-w-0">
          <CardHeader title={<span id="needs-you" className="scroll-mt-24">Needs your attention</span>} action={<span className="flex items-center gap-2">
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
                  <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-button text-on-button ring-4 ring-surface transition-[background-color,scale] transition-fms group-hover/act:scale-105 group-hover/act:bg-button-hover" aria-hidden>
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
  const list = (q.data ?? []).filter((p) => p.kind !== 'resale' || p.status === 'selling').sort((a, b) => order[a.status] - order[b.status] || b.leads - a.leads).slice(0, 3);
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
                    <ProjectCover projectId={p.kind === 'resale' ? undefined : p.id} hue={p.hue} name={p.configurations.join(' · ')} className="fms-zoom h-40" />
                    <span className="absolute left-3 top-3 rounded-full shadow-xs [&>span]:bg-surface/90 [&>span]:backdrop-blur"><ProjectStatusPill status={p.status} resale={p.kind === 'resale'} /></span>
                  </div>
                  <div className="flex flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-md font-semibold text-fg group-hover:text-accent-subtle-fg">{p.name}</h3>
                        <p className="truncate text-xs text-fg-muted">{p.locality}, {p.city}</p>
                      </div>
                      {p.startingPrice > 0 && <p className="shrink-0 text-right text-xs text-fg-muted">{p.kind === 'resale' ? 'asking' : 'from'}<span className="block text-sm font-semibold text-fg">{formatINR(p.startingPrice)}</span></p>}
                    </div>
                    {p.kind === 'resale' ? <ResaleLine p={p} /> : <div>
                      <div className="flex justify-between text-xs text-fg-muted"><span>{formatCount(u.available)} of {formatCount(u.total)} available</span><span>{soldPct}% sold</span></div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full origin-left rounded-full bg-accent motion-safe:animate-[fms-bar_800ms_var(--fms-ease-out)_300ms_backwards]" style={{ width: `${soldPct}%` }} /></div>
                    </div>}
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
