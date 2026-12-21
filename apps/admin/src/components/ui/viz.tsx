/**
 * Small data graphics shared across screens: a progress ring, a sparkline, a donut with legend and a
 * stacked distribution bar. They only draw numbers the screen already has; colours come from tokens,
 * so both themes work, and the draw-in animations stop under reduced motion.
 */
import { useId, type ReactNode } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { useReducedMotion } from 'motion/react';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/cn';

const clamp = (n: number) => Math.min(100, Math.max(0, Number.isFinite(n) ? n : 0));

/** Circular progress for a share (0–100). The label is for screen readers; the centre shows the value. */
export function ProgressRing({ value, size = 48, stroke = 5, label, children, className }: {
  value: number; size?: number; stroke?: number; label: string; children?: ReactNode; className?: string;
}) {
  const id = useId();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = clamp(value);
  return (
    <span role="img" aria-label={`${label}: ${Math.round(v)}%`} className={cn('relative inline-grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--fms-accent)" />
            <stop offset="100%" stopColor="var(--fms-highlight)" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fms-bg-sunken)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${id})`} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)}
          style={{ ['--fms-ring-c' as string]: c }} className="motion-safe:animate-[fms-ring-draw_900ms_var(--fms-ease-out)_200ms_backwards] transition-[stroke-dashoffset] duration-500" />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[11px] font-semibold tabular text-fg" aria-hidden>{children ?? `${Math.round(v)}%`}</span>
    </span>
  );
}

/** Trend line without axes, for a card corner. Needs two or more points. */
export function Sparkline({ data, label, className, width = 96, height = 32 }: { data: number[]; label: string; className?: string; width?: number; height?: number }) {
  const id = useId();
  if (data.length < 2) return null;
  const max = Math.max(...data), min = Math.min(...data), span = max - min || 1;
  const pts = data.map((d, i) => [(i / (data.length - 1)) * width, height - 3 - ((d - min) / span) * (height - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg role="img" aria-label={`${label}: from ${formatCount(data[0])} to ${formatCount(data[data.length - 1])}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn('shrink-0 overflow-visible', className)}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--fms-accent)" stopOpacity={0.28} />
          <stop offset="100%" stopColor="var(--fms-accent)" stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={`${line} L${width} ${height} L0 ${height} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke="var(--fms-accent)" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" pathLength={1}
        className="motion-safe:animate-[fms-draw_900ms_var(--fms-ease-out)_200ms_backwards]" style={{ strokeDasharray: 1, strokeDashoffset: 0 }} />
      <circle cx={lx} cy={ly} r={2.75} fill="var(--fms-accent)" stroke="var(--fms-bg-surface)" strokeWidth={1.5} />
    </svg>
  );
}

/** Categorical colours that work on both themes: accent, highlight, then the status hues. */
export const SERIES = ['var(--fms-chart-1)', 'var(--fms-chart-2)', 'var(--fms-chart-3)', 'var(--fms-ai)', 'var(--fms-info)', 'var(--fms-warning)', 'var(--fms-success)', 'var(--fms-text-muted)'];

export interface Slice { label: string; value: number; color?: string }

/** Donut with a centre total and a legend that lists every value, so the chart is never the only way to read it. */
export function Donut({ data, label, centre, size = 160, onSelect, active }: { data: Slice[]; label: string; centre?: ReactNode; size?: number; onSelect?: (i: number) => void; active?: number }) {
  const still = useReducedMotion();
  const total = data.reduce((a, d) => a + d.value, 0);
  const slices = data.map((d, i) => ({ ...d, color: d.color ?? SERIES[i % SERIES.length] }));
  return (
    <div className="flex flex-wrap items-center gap-5">
      <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label}. ${slices.map((s) => `${s.label} ${formatCount(s.value)}`).join(', ')}`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={total ? slices : [{ label: 'None', value: 1, color: 'var(--fms-bg-sunken)' }]} dataKey="value" nameKey="label" innerRadius="68%" outerRadius="100%"
              paddingAngle={total && slices.filter((s) => s.value).length > 1 ? 2 : 0} stroke="none" cornerRadius={4}
              isAnimationActive={!still} animationDuration={800} animationEasing="ease-out">
              {(total ? slices : [{ color: 'var(--fms-bg-sunken)' }]).map((s, i) => (
                <Cell key={i} fill={s.color} opacity={active === undefined || active === i ? 1 : 0.35}
                  className={onSelect && total ? 'cursor-pointer outline-none' : undefined} onClick={onSelect && total ? () => onSelect(i) : undefined} />
              ))}
            </Pie>
            {total > 0 && <Tooltip content={(p) => {
              const d = p.payload?.[0];
              return p.active && d ? <div className="rounded-md border border-default bg-raised px-3 py-2 text-xs shadow-md"><span className="font-semibold text-fg">{String(d.name)}</span> <span className="tabular text-fg-secondary">{formatCount(Number(d.value))} · {Math.round((Number(d.value) / total) * 100)}%</span></div> : null;
            }} />}
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center" aria-hidden>{centre ?? <span><span className="block text-lg font-semibold tabular text-fg">{formatCount(total)}</span><span className="text-[11px] text-fg-muted">total</span></span>}</div>
      </div>
      <ul className="min-w-[180px] flex-1 space-y-1.5 text-sm" aria-hidden={!onSelect}>
        {slices.map((s, i) => {
          const row = <>
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate text-left text-fg-secondary">{s.label}</span>
            <span className="tabular font-semibold text-fg">{formatCount(s.value)}</span>
            <span className="w-10 text-right tabular text-xs text-fg-muted">{total ? Math.round((s.value / total) * 100) : 0}%</span>
          </>;
          return (
            <li key={s.label}>
              {onSelect
                ? <button type="button" aria-pressed={active === i} onClick={() => onSelect(i)}
                    className={cn('flex w-full items-center gap-2 rounded-md px-1.5 py-0.5 transition-colors transition-fms hover:bg-sunken', active === i && 'bg-sunken', active !== undefined && active !== i && 'opacity-60')}>{row}</button>
                : <span className="flex items-center gap-2">{row}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One horizontal bar split by category, with a legend underneath. */
export function DistributionBar({ data, label, className }: { data: Slice[]; label: string; className?: string }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const slices = data.map((d, i) => ({ ...d, color: d.color ?? SERIES[i % SERIES.length] }));
  return (
    <div className={className}>
      <div role="img" aria-label={`${label}. ${slices.map((s) => `${s.label} ${formatCount(s.value)}`).join(', ')}`} className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-sunken">
        {total > 0 && slices.filter((s) => s.value > 0).map((s) => (
          <span key={s.label} title={`${s.label}: ${formatCount(s.value)}`} className="h-full origin-left first:rounded-l-full last:rounded-r-full motion-safe:animate-[fms-bar_800ms_var(--fms-ease-out)_150ms_backwards]"
            style={{ width: `${(s.value / total) * 100}%`, background: s.color }} />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-secondary" aria-hidden>
        {slices.map((s) => <li key={s.label} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: s.color }} />{s.label}<span className="tabular font-semibold text-fg">{formatCount(s.value)}</span></li>)}
      </ul>
    </div>
  );
}

/**
 * Horizontal bars, one per category, each as long as its count against the largest; count and share are printed.
 * With onSelect every row is a button (pressing the active one again clears it).
 */
export function HBars({ data, label, onSelect, active }: { data: Slice[]; label: string; onSelect?: (i: number) => void; active?: number }) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul aria-label={label} className="flex flex-col gap-1">
      {data.map((d, i) => {
        const pct = total ? Math.round((d.value / total) * 100) : 0;
        const row = <>
          <span className="truncate text-left text-fg-secondary">{d.label}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
            <span className="block h-full origin-left rounded-full motion-safe:animate-[fms-bar_800ms_var(--fms-ease-out)_150ms_backwards]"
              style={{ width: `${(d.value / max) * 100}%`, background: d.color ?? SERIES[i % SERIES.length] }} />
          </span>
          <span className="text-right tabular font-semibold text-fg">{formatCount(d.value)}</span>
          <span className="text-right tabular text-xs text-fg-muted">{pct}%</span>
        </>;
        const grid = 'grid w-full grid-cols-[minmax(76px,104px)_minmax(0,1fr)_40px_36px] items-center gap-2 rounded-md px-1.5 py-1 text-sm';
        const tip = `${d.label}: ${formatCount(d.value)} lead${d.value === 1 ? '' : 's'} · ${pct}%`;
        return (
          <li key={d.label}>
            {onSelect
              ? <button type="button" title={tip} aria-pressed={active === i} onClick={() => onSelect(i)}
                  className={cn(grid, 'transition-colors transition-fms hover:bg-sunken', active === i && 'bg-sunken', active !== undefined && active !== i && 'opacity-60')}>{row}</button>
              : <span title={tip} className={grid}>{row}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Side-by-side comparison of people (or projects) on a few measures. Each measure is scaled to its own
 * highest value, so a small measure (bookings) stays readable next to a large one (leads); numbers are printed.
 */
export function CompareBars({ rows, series, label }: { rows: { label: string; values: number[] }[]; series: string[]; label: string }) {
  const max = series.map((_, i) => Math.max(1, ...rows.map((r) => r.values[i])));
  return (
    <div role="group" aria-label={label}>
      <ul className="mb-3 flex flex-wrap gap-4 text-xs text-fg-secondary" aria-hidden>
        {series.map((s, i) => <li key={s} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: SERIES[i] }} />{s}</li>)}
      </ul>
      <ul className="fms-stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => (
          <li key={r.label} className="rounded-lg border border-subtle bg-page/60 p-3 transition-colors transition-fms hover:border-default">
            <p className="mb-2 truncate text-sm font-semibold text-fg">{r.label}</p>
            <dl className="flex flex-col gap-1.5">
              {series.map((s, i) => (
                <div key={s} className="grid grid-cols-[96px_minmax(0,1fr)_44px] items-center gap-2 text-xs">
                  <dt className="text-fg-muted">{s}</dt>
                  <span className="h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
                    <span className="block h-full origin-left rounded-full motion-safe:animate-[fms-bar_800ms_var(--fms-ease-out)_200ms_backwards]" style={{ width: `${(r.values[i] / max[i]) * 100}%`, background: SERIES[i] }} />
                  </span>
                  <dd className="text-right font-semibold tabular text-fg">{formatCount(r.values[i])}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Tapered conversion funnel: one band per step, each as wide as its count against the first step (with a floor so
 * small steps stay visible). Counts and step-to-step shares are printed beside it; bands grow in from the centre.
 */
export function Funnel({ steps, label }: { steps: { label: string; count: number; pct?: number }[]; label: string }) {
  const first = steps[0]?.count || 1;
  const w = (n: number) => 18 + 82 * Math.min(1, n / first); // % of the track
  return (
    <ol role="img" aria-label={`${label}. ${steps.map((s) => `${s.label} ${formatCount(s.count)}`).join(', ')}`} className="flex flex-col gap-1">
      {steps.map((s, i) => {
        const top = w(s.count), bottom = w(steps[i + 1]?.count ?? s.count);
        return (
          <li key={s.label} aria-hidden className="grid grid-cols-[minmax(72px,104px)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
            <span className="truncate font-medium text-fg">{s.label}</span>
            <span className="relative h-8">
              <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="absolute inset-0 size-full origin-center motion-safe:animate-[fms-bar_700ms_var(--fms-ease-out)_backwards]" style={{ animationDelay: `${i * 80}ms` }}>
                <polygon points={`${50 - top / 2},0 ${50 + top / 2},0 ${50 + bottom / 2},10 ${50 - bottom / 2},10`} fill={SERIES[i % 3]} opacity={1 - i * 0.08} />
              </svg>
            </span>
            <span className="w-20 text-right tabular"><span className="font-semibold text-fg">{formatCount(s.count)}</span>{i > 0 && s.pct !== undefined && <span className="ml-1.5 text-xs text-fg-muted">{s.pct}%</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}
