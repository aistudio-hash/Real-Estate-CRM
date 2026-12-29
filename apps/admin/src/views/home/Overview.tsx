/**
 * Home's overview block: the wide trend chart beside the number cards, then stage bars, a sold gauge over a
 * "needs you" card, and a ring of lead sources with its list. Everything is drawn from data Home already loads.
 */
import { useId, useState, type ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Line, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useReducedMotion } from 'motion/react';
import { STAGES } from '@/data/stages';
import { useReport } from '@/data/queries';
import type { FunnelStage, ReportRange } from '@/data/types';
import { formatCount } from '@/lib/format';
import { Link } from '@/lib/router';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';

const tick = { fill: 'var(--fms-text-muted)', fontSize: 12 };
const TipBox = ({ children }: { children: ReactNode }) => <div className="rounded-lg bg-[var(--fms-navy)] px-3 py-2 text-xs text-white shadow-md">{children}</div>;
const Title = ({ children }: { children: ReactNode }) => <h2 className="text-md font-semibold tracking-tight text-fg">{children}</h2>;

/** Leads as an area and bookings as a line. Their sizes differ about sixty-fold, so each has its own labelled scale. */
export function TrendCard() {
  const [range, setRange] = useState<ReportRange>('12m');
  const q = useReport(range);
  const still = useReducedMotion();
  const id = useId();
  const t = q.data?.trend ?? [];
  const average = t.length ? t.reduce((a, x) => a + x.leads, 0) / t.length : 0;
  return (
    <Card className="flex min-w-0 flex-col p-5 max-sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Title>Leads and bookings</Title>
        <Segmented label="Period" value={range} onChange={setRange} options={[{ value: '30d', label: '30 days' }, { value: '90d', label: '90 days' }, { value: '12m', label: '12 months' }]} />
      </div>
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="mt-3 h-56" /> : !average ? <EmptyState title="No leads in this period" className="py-6" /> : <>
        <div className="mt-3 min-h-52 flex-1" role="img" aria-label={`Leads and bookings per period: ${t.map((x) => `${x.label} ${x.leads} leads, ${x.bookings} bookings`).join('; ')}`}>
          <ResponsiveContainer width="100%" height="100%" minHeight={208}>
            <ComposedChart data={t} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
              <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--fms-highlight)" stopOpacity={0.95} /><stop offset="100%" stopColor="var(--fms-highlight)" stopOpacity={0.05} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="var(--fms-chart-grid)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={tick} tickMargin={8} height={28} interval={Math.max(0, Math.ceil(t.length / 6) - 1)} padding={{ left: 8, right: 8 }} />
              <YAxis yAxisId="leads" tickLine={false} axisLine={false} width={40} tick={tick} allowDecimals={false} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
              <YAxis yAxisId="bookings" orientation="right" tickLine={false} axisLine={false} width={30} tick={tick} allowDecimals={false} tickCount={5} domain={[0, (m: number) => Math.max(4, Math.ceil((m * 1.5) / 4) * 4)]} />
              <Tooltip cursor={{ stroke: 'var(--fms-text-muted)', strokeDasharray: '4 4' }} content={(p) => {
                const d = p.payload?.[0]?.payload as (typeof t)[number] | undefined;
                return p.active && d ? <TipBox><p className="font-semibold">{d.label}</p><p>{formatCount(d.leads)} leads</p><p>{formatCount(d.bookings)} bookings</p></TipBox> : null;
              }} />
              <Area yAxisId="leads" dataKey="leads" type="monotone" stroke="var(--fms-highlight)" strokeWidth={2} fill={`url(#${id})`} isAnimationActive={!still} />
              <ReferenceLine yAxisId="leads" y={average} stroke="var(--fms-text-muted)" strokeDasharray="4 4" />
              <Line yAxisId="bookings" dataKey="bookings" type="monotone" stroke="var(--fms-text-secondary)" strokeWidth={1.75} dot={false} isAnimationActive={!still} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-fg-muted" aria-label="Chart key">
          <li className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-[var(--fms-highlight)]" aria-hidden />Leads (left scale)</li>
          <li className="flex items-center gap-2"><span className="h-0.5 w-4 bg-[var(--fms-text-secondary)]" aria-hidden />Bookings (right scale)</li>
          <li className="flex items-center gap-2"><span className="w-4 border-t border-dashed border-[var(--fms-text-muted)]" aria-hidden />Average leads</li>
        </ul>
      </>}
    </Card>
  );
}

/** Leads per stage as striped bars. */
export function StageBars({ counts }: { counts: Record<FunnelStage, number> }) {
  const still = useReducedMotion();
  const id = useId();
  const phone = useMediaQuery('(max-width: 639px)'); // names do not fit side by side: slant them
  const data = STAGES.map((s) => ({ label: s.label, n: counts[s.id] }));
  return (
    <Card className="flex min-w-0 flex-col p-5 max-sm:p-4">
      <div className="flex items-center justify-between gap-2"><Title>Leads by pipeline stage</Title>
        <Link to="/pipeline" className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'rounded-full border border-strong' })}>Open<ArrowUpRight /></Link></div>
      <div className="mt-3 h-60 min-w-0 flex-1" role="img" aria-label={`Leads by stage: ${data.map((d) => `${d.label} ${d.n}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%" minHeight={232}>
          <BarChart data={data} margin={{ top: 20, right: 0, bottom: 0, left: 0 }} barCategoryGap="16%">
            <defs><pattern id={id} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="var(--fms-highlight)" /><rect width="2.5" height="9" fill="var(--fms-bg-surface)" /></pattern></defs>
            <CartesianGrid vertical={false} stroke="var(--fms-chart-grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} height={phone ? 64 : 36} interval={0} angle={phone ? -40 : 0} textAnchor={phone ? 'end' : 'middle'} tick={{ ...tick, fontSize: 11, width: phone ? 90 : 62 } as object} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} width={38} allowDecimals={false} tick={tick} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
            <Tooltip cursor={{ fill: 'var(--fms-bg-hover)' }} content={(p) => { const d = p.payload?.[0]?.payload as (typeof data)[number] | undefined; return p.active && d ? <TipBox>{d.label}: {formatCount(d.n)} leads</TipBox> : null; }} />
            <Bar dataKey="n" radius={14} minPointSize={(v) => (v ? 8 : 0)} maxBarSize={56} isAnimationActive={!still}>
              {data.map((d) => <Cell key={d.label} fill={`url(#${id})`} />)}
              <LabelList dataKey="n" position="top" formatter={(v) => formatCount(Number(v))} fill="var(--fms-text)" fontSize={12} fontWeight={600} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

/** Half-circle gauge: the share of all units already sold. */
export function SoldGauge({ total, available }: { total: number; available: number }) {
  const pct = total ? Math.round(((total - available) / total) * 100) : 0;
  const arc = 'M14 100A86 86 0 0 1 186 100';
  return (
    <section aria-label="Units sold" className="fms-highlight-card relative flex min-w-0 flex-col items-center overflow-hidden rounded-xl px-4 pb-3 pt-3.5 text-center shadow-md">
      <h2 className="text-md font-semibold tracking-tight">Units sold</h2>
      <div className="relative w-full max-w-[210px]">
        <svg viewBox="0 0 200 108" className="block w-full" fill="none" strokeWidth={11} strokeLinecap="round" aria-hidden>
          <path d={arc} stroke="#fff" opacity={0.35} /><path d={arc} stroke="#fff" pathLength={100} strokeDasharray={`${pct} 200`} />
        </svg>
        <p className="absolute inset-x-0 bottom-0 text-2xl font-bold tabular">{total ? `${pct}%` : '—'}</p>
      </div>
      <p className="mt-1 text-xs">{total ? `${formatCount(total - available)} of ${formatCount(total)} units` : 'No units added yet'}</p>
    </section>
  );
}

/** Dark card that leads to the task list further down the page. */
export function NeedsYou({ open }: { open: number }) {
  return (
    <section aria-label="Your tasks" className="fms-ink-card relative isolate flex min-w-0 flex-1 flex-col items-start justify-center overflow-hidden rounded-xl p-4 text-white shadow-md">
      <h2 className="text-lg font-semibold leading-tight">{open ? `${open} ${open === 1 ? 'item needs' : 'items need'} you today` : 'You’re all caught up'}</h2>
      <p className="mt-1 text-xs text-white/75">Overdue follow-ups, today’s tasks and leads without an owner.</p>
      <a href="#needs-you" className="fms-highlight-card mt-3 inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold focus-visible:outline-white">See the list</a>
    </section>
  );
}

const RING = ['var(--fms-ring-1)', 'var(--fms-ring-2)', 'var(--fms-ring-3)', 'var(--fms-ring-4)', 'var(--fms-ring-5)'];
/** Where the last 12 months' leads came from: the four largest sources and the rest together. */
export function SourceRing() {
  const q = useReport('12m');
  const still = useReducedMotion();
  const sorted = [...(q.data?.sources ?? [])].sort((a, b) => b.leads - a.leads);
  const rest = sorted.slice(4).reduce((a, s) => a + s.leads, 0);
  const rows = [...sorted.slice(0, 4).map((s) => ({ name: String(s.name), leads: s.leads })), ...(rest ? [{ name: 'Other', leads: rest }] : [])];
  const total = rows.reduce((a, r) => a + r.leads, 0);
  return (
    <Card className="flex min-w-0 flex-col items-center p-5 max-sm:p-4">
      <Title>Leads by source</Title>
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="mt-3 h-56 w-full" /> : !total ? <EmptyState title="No leads yet" className="py-6" /> : <>
        <div className="relative mt-2 size-[136px]" aria-hidden>
          <ResponsiveContainer width="100%" height="100%"><PieChart accessibilityLayer={false}><Pie rootTabIndex={-1} data={rows} dataKey="leads" nameKey="name" innerRadius="56%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="var(--fms-bg-surface)" strokeWidth={2} isAnimationActive={!still}>
            {rows.map((r, i) => <Cell key={r.name} fill={RING[i]} />)}</Pie></PieChart></ResponsiveContainer>
          <span className="pointer-events-none absolute inset-0 grid place-items-center text-center text-[11px] font-semibold leading-tight text-fg">12<br />months</span>
        </div>
        <ul className="mt-2 w-full divide-y divide-default text-sm">
          {rows.map((r, i) => <li key={r.name} className="flex items-center gap-2 py-1.5"><span className="size-2.5 shrink-0 rounded-full" style={{ background: RING[i] }} aria-hidden /><span className="min-w-0 flex-1 truncate text-fg-secondary">{r.name}</span><span className="tabular font-semibold text-fg">{Math.round((r.leads / total) * 100)}%</span></li>)}
        </ul>
      </>}
    </Card>
  );
}
