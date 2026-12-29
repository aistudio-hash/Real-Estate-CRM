/**
 * The funnel as a line chart (straight segments, L-shaped axis) with one point per stage, over a row of stage buttons that double as its axis and
 * print every count. Buttons do the choosing (keyboard and screen reader); a click on the chart picks the nearest stage.
 */
import { useReducedMotion } from 'motion/react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STAGES } from '@/data/stages';
import type { FunnelStage } from '@/data/types';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/cn';

type Point = { x: number; id: FunnelStage; label: string; n: number; ratio: number | null };

export function Pipeline({ counts, selected, onSelect }: { counts: Record<FunnelStage, number>; selected?: FunnelStage; onSelect?: (s: FunnelStage) => void }) {
  const still = useReducedMotion();
  const data: Point[] = STAGES.map((s, i) => {
    const prev = i > 0 ? counts[STAGES[i - 1].id] : null;
    return { x: i, id: s.id, label: s.label, n: counts[s.id], ratio: prev ? Math.round((counts[s.id] / prev) * 100) : null };
  });
  return (
    <div>
      {/* The chart repeats the numbers on the buttons below, so assistive tech goes straight to those. */}
      <div className="h-52 w-full max-sm:h-40" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 12, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false} className="[&_*]:cursor-pointer"
            onClick={(at) => { const d = at.activeTooltipIndex == null ? undefined : data[Number(at.activeTooltipIndex)]; if (d) onSelect?.(d.id); }}>
            <CartesianGrid vertical={false} stroke="var(--fms-chart-grid)" />
            {/* Half a step of room each side centres every point over its button in the seven equal columns below. */}
            <XAxis dataKey="x" type="number" domain={[-0.5, STAGES.length - 0.5]} height={2} tick={false} tickLine={false} axisLine={{ stroke: 'var(--fms-text-muted)' }} />
            {/* 40 px wide: the rows below are indented by the same amount (pl-10). */}
            <YAxis width={40} domain={[0, 'auto']} allowDecimals={false} tickCount={6} tickLine={false} axisLine={{ stroke: 'var(--fms-text-muted)' }} tick={{ fill: 'var(--fms-text-muted)', fontSize: 11 }} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
            <Tooltip cursor={{ stroke: 'var(--fms-highlight)', strokeDasharray: '4 4' }} isAnimationActive={!still} animationDuration={220} content={(p) => {
              const d = p.payload?.[0]?.payload as Point | undefined;
              return p.active && d ? (
                <div className="rounded-md bg-[var(--fms-navy)] px-3 py-1.5 text-xs text-white shadow-md">
                  <span className="font-semibold">{d.label}</span> · <span className="tabular">{formatCount(d.n)} leads</span>{d.ratio !== null && <span className="text-white/80"> · {d.ratio}%</span>}
                </div>
              ) : null;
            }} />
            <Line type="linear" dataKey="n" stroke="var(--fms-chart-1)" strokeWidth={2.5} strokeLinejoin="miter"
              isAnimationActive={!still} animationDuration={1000} animationEasing="ease-out"
              activeDot={{ r: 6, fill: 'var(--fms-highlight)', stroke: 'var(--fms-bg-surface)', strokeWidth: 2 }}
              dot={({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) => {
                const on = data[index ?? 0].id === selected;
                return (
                  <g key={index}>
                    {on && <circle cx={cx} cy={cy} r={11} fill="var(--fms-highlight)" opacity={0.28} />}
                    <circle cx={cx} cy={cy} r={on ? 6 : 4.5} fill={on ? 'var(--fms-highlight)' : 'var(--fms-chart-1)'} stroke="var(--fms-bg-surface)" strokeWidth={2} />
                  </g>
                );
              }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {/* On a phone the names do not fit under the points, so numbers link the two. */}
      <div className="grid grid-cols-7 pb-2 pl-10 pt-1 text-center text-[11px] font-semibold text-fg-muted sm:hidden" aria-hidden>{data.map((d, i) => <span key={d.id}>{i + 1}</span>)}</div>
      <ul className="grid grid-cols-7 pt-1 sm:pl-10 max-sm:grid-cols-2 max-sm:gap-1.5" aria-label="Pipeline by stage">
        {data.map((d, i) => {
          const active = selected === d.id;
          return (
            <li key={d.id} className="min-w-0 max-sm:last:col-span-2">
              <button onClick={() => onSelect?.(d.id)} aria-pressed={active}
                className={cn('flex h-full min-h-11 w-full flex-col items-center rounded-md border border-transparent px-1 py-2 text-center transition-[background-color,border-color] transition-fms hover:bg-hover max-sm:flex-row max-sm:flex-wrap max-sm:gap-x-1.5 max-sm:border-default max-sm:px-2.5',
                  active && '!border-accent/40 bg-selected')}>
                <span className={cn('text-xs leading-tight max-sm:min-w-0 max-sm:truncate', active ? 'font-semibold text-accent-subtle-fg' : 'font-medium text-fg-secondary')} title={STAGES[i].formal}><span className="text-fg-muted sm:hidden" aria-hidden>{i + 1}. </span>{d.label}</span>{' '}
                <span className="tabular mt-auto pt-1 text-sm font-bold text-fg max-sm:ml-auto max-sm:mt-0 max-sm:pt-0">{formatCount(d.n)}</span>{' '}
                <span className="h-4 text-[11px] text-fg-muted max-sm:sr-only">{d.ratio !== null && <>{d.ratio}%{' '}<span className="sr-only">of the previous stage count</span></>}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
