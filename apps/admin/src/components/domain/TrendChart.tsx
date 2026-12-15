/**
 * Two-series line chart (dataviz method): validated categorical tokens --fms-chart-1/2,
 * 2 px lines, recessive grid, crosshair tooltip, legend + direct end labels, and a table view.
 */
import { useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatCount } from '@/lib/format';
import { Segmented } from '@/components/ui/controls';

interface Series { key: string; label: string; color: string }

type TipEntry = { dataKey?: unknown; value?: unknown };
function ChartTooltip({ active, payload, label, series }: { active?: boolean; payload?: readonly TipEntry[]; label?: unknown; series: Series[] }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-default bg-raised px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-semibold text-fg">{String(label)}</p>
      {series.map((s) => {
        const v = payload.find((p) => p.dataKey === s.key)?.value;
        return <p key={s.key} className="flex items-center gap-2 text-fg-secondary"><span className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />{s.label}<span className="ml-auto pl-3 font-semibold tabular text-fg">{formatCount(Number(v))}</span></p>;
      })}
    </div>
  );
}

type Datum = Record<string, string | number>;
export function TrendChart({ data, xKey, series, label }: { data: Datum[]; xKey: string; series: Series[]; label: string }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const still = useReducedMotion();
  const last = data[data.length - 1];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap gap-4 text-xs text-fg-secondary" aria-label="Legend">
          {series.map((s) => <li key={s.key} className="flex items-center gap-2"><span className="h-0.5 w-4 rounded-full" style={{ background: s.color }} aria-hidden />{s.label}</li>)}
        </ul>
        <Segmented label="Display as" value={view} onChange={setView} options={[{ value: 'chart', label: 'Chart' }, { value: 'table', label: 'Table' }]} />
      </div>
      {view === 'chart' ? (
        <div className="h-64 w-full" role="img" aria-label={`${label}. ${series.map((s) => `${s.label} latest ${formatCount(Number(last[s.key]))}`).join(', ')}. Switch to table for all values.`}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 64, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--fms-chart-grid)" />
              <XAxis dataKey={xKey} tickLine={false} axisLine={false} tick={{ fill: 'var(--fms-text-muted)', fontSize: 12 }} dy={6} />
              <YAxis tickLine={false} axisLine={false} width={44} tick={{ fill: 'var(--fms-text-muted)', fontSize: 12 }} tickFormatter={(v: number) => (v >= 1000 ? `${v / 1000}k` : String(v))} />
              <Tooltip cursor={{ stroke: 'var(--fms-border-strong)', strokeWidth: 1 }} content={(p) => <ChartTooltip active={p.active} payload={p.payload as readonly TipEntry[] | undefined} label={p.label} series={series} />} />
              {series.map((s) => (
                <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} dot={false}
                  activeDot={{ r: 4.5, stroke: 'var(--fms-bg-surface)', strokeWidth: 2 }} isAnimationActive={!still} animationDuration={900} animationEasing="ease-out"
                  label={(props: { index?: number; x?: number | string; y?: number | string }) => props.index === data.length - 1
                    ? <text key={s.key} x={Number(props.x) + 8} y={Number(props.y) + 4} fontSize={12} fill="var(--fms-text-secondary)">{s.label}</text> : <g key={`${s.key}-${props.index}`} />} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${label} — table`}>
          <table className="w-full text-sm">
            <caption className="sr-only">{label}</caption>
            <thead><tr className="border-b border-default text-left text-xs text-fg-muted"><th scope="col" className="py-2 pr-4 font-semibold">Month</th>{series.map((s) => <th key={s.key} scope="col" className="py-2 pr-4 text-right font-semibold">{s.label}</th>)}</tr></thead>
            <tbody>{data.map((d) => <tr key={String(d[xKey])} className="border-b border-subtle last:border-0"><th scope="row" className="py-2 pr-4 text-left font-medium text-fg">{String(d[xKey])}</th>{series.map((s) => <td key={s.key} className="tabular py-2 pr-4 text-right text-fg-secondary">{formatCount(Number(d[s.key]))}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
