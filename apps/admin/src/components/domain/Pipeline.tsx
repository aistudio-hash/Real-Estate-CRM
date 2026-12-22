/**
 * The funnel as an area chart with one point per stage, over a row of stage buttons that double as its axis and
 * print every count. Buttons do the choosing (keyboard and screen reader); a click on the chart picks the nearest stage.
 */
import { useId } from 'react';
import { useReducedMotion } from 'motion/react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { STAGES } from '@/data/stages';
import type { FunnelStage } from '@/data/types';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/cn';
import { stageVar } from '@fms/design-tokens';

type Point = { x: number; id: FunnelStage; label: string; n: number; ratio: number | null };

export function Pipeline({ counts, selected, onSelect }: { counts: Record<FunnelStage, number>; selected?: FunnelStage; onSelect?: (s: FunnelStage) => void }) {
  const id = useId().replace(/:/g, '');
  const still = useReducedMotion();
  const max = Math.max(...Object.values(counts));
  const data: Point[] = STAGES.map((s, i) => {
    const prev = i > 0 ? counts[STAGES[i - 1].id] : null;
    return { x: i, id: s.id, label: s.label, n: counts[s.id], ratio: prev ? Math.round((counts[s.id] / prev) * 100) : null };
  });
  return (
    <div>
      {/* The chart repeats the numbers on the buttons below, so assistive tech goes straight to those. */}
      <div className="h-48 w-full max-sm:h-36" aria-hidden>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 14, right: 0, bottom: 2, left: 0 }} accessibilityLayer={false} className="[&_*]:cursor-pointer"
            onClick={(at) => { const d = at.activeTooltipIndex == null ? undefined : data[Number(at.activeTooltipIndex)]; if (d) onSelect?.(d.id); }}>
            <defs>
              <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--fms-highlight)" stopOpacity={0.5} />
                <stop offset="100%" stopColor="var(--fms-highlight)" stopOpacity={0.04} />
              </linearGradient>
              <linearGradient id={`${id}l`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="var(--fms-highlight)" />
                <stop offset="100%" stopColor="var(--fms-chart-1)" />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--fms-chart-grid)" />
            {/* Half a step of room each side centres every point over its button in the seven equal columns below. */}
            <XAxis dataKey="x" type="number" domain={[-0.5, STAGES.length - 0.5]} hide />
            <YAxis hide domain={[0, max || 1]} />
            <Tooltip cursor={{ stroke: 'var(--fms-highlight)', strokeDasharray: '4 4' }} isAnimationActive={!still} animationDuration={220} content={(p) => {
              const d = p.payload?.[0]?.payload as Point | undefined;
              return p.active && d ? (
                <div className="rounded-md bg-[var(--fms-navy)] px-3 py-1.5 text-xs text-white shadow-md">
                  <span className="font-semibold">{d.label}</span> · <span className="tabular">{formatCount(d.n)} leads</span>{d.ratio !== null && <span className="text-white/80"> · {d.ratio}%</span>}
                </div>
              ) : null;
            }} />
            <Area type="monotone" dataKey="n" stroke={`url(#${id}l)`} strokeWidth={2.5} fill={`url(#${id}f)`}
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
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {/* On a phone the names do not fit under the points, so numbers link the two. */}
      <div className="grid grid-cols-7 pb-2 text-center text-[11px] font-semibold text-fg-muted sm:hidden" aria-hidden>{data.map((d, i) => <span key={d.id}>{i + 1}</span>)}</div>
      <ul className="grid grid-cols-7 max-sm:grid-cols-2 max-sm:gap-1.5" aria-label="Pipeline by stage">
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
                <span className="mt-1 h-1 w-full max-w-14 overflow-hidden rounded-full bg-sunken max-sm:max-w-none" aria-hidden>
                  <span className="block h-full origin-left rounded-full transition-[width] duration-500 motion-safe:animate-[fms-bar_700ms_var(--fms-ease-out)_backwards]" style={{ width: `${max ? (d.n / max) * 100 : 0}%`, background: stageVar(i), animationDelay: `${120 + i * 60}ms` }} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
