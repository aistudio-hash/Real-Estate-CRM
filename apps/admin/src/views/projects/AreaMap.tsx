/**
 * Projects by area: one marker per locality and a table of what each area brings in (projects, leads, bookings,
 * homes left), all from the project records. Projects carry no map coordinates, so the map is a schematic: markers
 * are spread evenly, not placed geographically, and the card says so.
 */
import type { ProjectDetail } from '@/data/types';
import { formatCount } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Card, CardBody, CardHeader } from '@/components/ui/card';

export interface Area { key: string; locality: string; city: string; projects: number; leads: number; bookings: number; available: number }

/** Localities are typed by hand: "Sector 35, Kharghar", "Sector 35, kharghar" and "Sector - 35, Kharghar" are one place. */
export const placeKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

export function areasOf(projects: ProjectDetail[]): Area[] {
  const map = new Map<string, Area>();
  // Busiest project first, so an area is shown under that project's spelling.
  for (const p of [...projects].sort((a, b) => b.leads - a.leads)) {
    const key = `${placeKey(p.locality)}|${placeKey(p.city)}`;
    const a = map.get(key) ?? { key, locality: p.locality, city: p.city, projects: 0, leads: 0, bookings: 0, available: 0 };
    a.projects += 1; a.leads += p.leads; a.bookings += p.bookings;
    a.available += p.unitTypes.reduce((n, u) => n + u.available, 0);
    map.set(key, a);
  }
  return [...map.values()].sort((a, b) => b.leads - a.leads);
}

const W = 560, H = 260;
// Golden-angle spiral from the centre: even spacing for any number of areas, busiest area in the middle.
const spot = (i: number, n: number) => {
  const r = n === 1 ? 0 : Math.sqrt((i + 0.5) / n), t = i * 2.39996;
  return [W / 2 + Math.cos(t) * r * (W / 2 - 60), H / 2 + Math.sin(t) * r * (H / 2 - 30)] as const;
};

export function AreaMap({ projects, active, onPick }: { projects: ProjectDetail[]; active?: string; onPick: (locality: string) => void }) {
  const areas = areasOf(projects);
  if (!areas.length) return null;
  const picked = placeKey(active ?? '');
  const max = Math.max(1, ...areas.map((a) => a.leads));
  return (
    <Card className="fms-enter overflow-hidden">
      <CardHeader title="Projects by area" description="Leads and bookings per locality. Select an area to show only its projects." />
      <CardBody className="grid gap-5 pt-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
        <figure className="fms-blueprint relative overflow-hidden rounded-lg border border-subtle">
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="group" aria-label="Schematic map of project areas">
            {/* Faint roads and a coastline, for a sense of place only. */}
            <g fill="none" stroke="var(--fms-border-strong)" strokeOpacity=".5" strokeLinecap="round" aria-hidden>
              <path d="M-10 190C110 150 210 205 320 165S490 105 570 130" strokeWidth="5" />
              <path d="M170 -10C195 70 155 150 210 270M420 -10C395 80 450 175 405 270" strokeWidth="3" />
              <path d="M-10 45C50 70 40 120 80 140S25 235 0 270" strokeWidth="1.5" strokeDasharray="4 4" />
            </g>
            {areas.map((a, i) => {
              const [x, y] = spot(i, areas.length);
              const r = 7 + 9 * Math.sqrt(a.leads / max);
              const on = picked === placeKey(a.locality);
              return (
                <g key={a.key} role="button" tabIndex={0} aria-pressed={on} aria-label={`${a.locality}, ${a.city}: ${formatCount(a.projects)} projects, ${formatCount(a.leads)} leads`}
                  onClick={() => onPick(on ? '' : a.locality)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(on ? '' : a.locality); } }}
                  className="cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-[var(--fms-focus)]">
                  <circle cx={x} cy={y} r={r + 6} fill="var(--fms-highlight)" fillOpacity={on ? 0.35 : 0.16} stroke="transparent" strokeWidth="2" />
                  <circle cx={x} cy={y} r={r} fill="var(--fms-highlight)" stroke="var(--fms-navy)" strokeWidth="1.5"
                    className="origin-center motion-safe:animate-[fms-pop_500ms_var(--fms-ease-spring)_backwards]" style={{ animationDelay: `${150 + i * 90}ms`, transformBox: 'fill-box' }} />
                  <text x={x} y={y + 3.5} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--fms-navy)">{a.projects}</text>
                  <text x={x} y={y + r + 13} textAnchor="middle" fontSize="10" fontWeight={on ? 700 : 500} fill="var(--fms-text)">{a.locality}</text>
                </g>
              );
            })}
          </svg>
          <figcaption className="absolute bottom-1.5 right-2 rounded bg-surface/85 px-1.5 py-0.5 text-[10px] text-fg-muted">Schematic, not to scale · number = projects</figcaption>
        </figure>
        <ul className="fms-stagger flex flex-col gap-1.5" aria-label="Area insights">
          {areas.map((a) => {
            const on = picked === placeKey(a.locality);
            return (
              <li key={a.key}>
                <button type="button" aria-pressed={on} onClick={() => onPick(on ? '' : a.locality)}
                  className={cn('grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md border border-transparent px-2.5 py-2 text-left text-sm transition-colors transition-fms hover:bg-sunken', on && 'border-default bg-sunken')}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-fg">{a.locality}</span>
                    <span className="block truncate text-xs text-fg-muted">{a.city} · {formatCount(a.projects)} project{a.projects === 1 ? '' : 's'} · {formatCount(a.available)} home{a.available === 1 ? '' : 's'} left</span>
                  </span>
                  <span className="text-right text-xs text-fg-muted tabular">
                    <span className="block text-sm font-semibold text-fg">{formatCount(a.leads)} leads</span>
                    {formatCount(a.bookings)} booked{a.leads ? ` · ${((a.bookings / a.leads) * 100).toFixed(1)}%` : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}
