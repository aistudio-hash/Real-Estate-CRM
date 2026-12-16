/**
 * Two dashboard rows above the existing Home content:
 *   Platform  — every module of this workspace as a large illustrated tile, scrolled sideways.
 *   Hot leads — open leads with the highest lead score (the score the CRM already keeps), as picture cards.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { Link, useLocation } from '@/lib/router';
import { useLeads, useProjects, useTeam } from '@/data/queries';
import { STAGES } from '@/data/stages';
import type { Lead } from '@/data/types';
import { formatINRRange } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Phone } from '@/components/ui/icons';
import { Avatar, Skeleton } from '@/components/ui/feedback';
import { useWorkspace } from '@/components/shell/useWorkspace';
import { ProjectCover } from '../projects/ProjectCover';

/** A lead counts as hot from this score up, while it is still open and not ruled out. */
export const HOT_SCORE = 75;
export const isHot = (l: Lead) => l.score >= HOT_SCORE && l.stage !== 'booking' && l.qualification !== 'not_qualified';

/** A sideways-scrolling row with arrow buttons; arrows grey out at either end. */
function Scroller({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const update = () => { const el = ref.current; if (el) setEdge({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 }); };
  // Re-check when the row or its contents change size (cards load, window resizes).
  useEffect(() => {
    const el = ref.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update); ro.observe(el); Array.from(el.children).forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, [children]);
  const go = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  const arrow = 'grid size-9 shrink-0 place-items-center rounded-full border border-default bg-surface text-fg-secondary shadow-xs transition-[opacity,background-color] transition-fms hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-30 max-sm:hidden';
  return (
    <div className="flex items-center gap-2">
      <button type="button" className={arrow} aria-label={`Scroll ${label} left`} disabled={edge.start} onClick={() => go(-1)}><ChevronLeft className="size-4" aria-hidden /></button>
      <ul ref={ref} onScroll={update} aria-label={label}
        className={cn('flex min-w-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-2 [scrollbar-width:thin] motion-reduce:scroll-auto', className)}>
        {children}
      </ul>
      <button type="button" className={arrow} aria-label={`Scroll ${label} right`} disabled={edge.end} onClick={() => go(1)}><ChevronRight className="size-4" aria-hidden /></button>
    </div>
  );
}

const Heading = ({ id, title, sub, action }: { id: string; title: string; sub?: string; action?: ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
    <div>
      <h2 id={id} className="text-xs font-semibold uppercase tracking-[0.12em] text-fg-muted">{title}</h2>
      {sub && <p className="mt-0.5 text-sm text-fg-secondary">{sub}</p>}
    </div>
    {action}
  </div>
);

export function PlatformRow() {
  const { nav, secondary } = useWorkspace();
  const { pathname } = useLocation();
  const items = [...nav, ...secondary];
  return (
    <section aria-labelledby="platform" className="fms-enter">
      <Heading id="platform" title="Platform" />
      <Scroller label="Platform modules">
        {items.map((n) => {
          const active = n.end ? pathname === n.to : pathname === n.to || pathname.startsWith(n.to + '/');
          return (
            <li key={n.to} className="snap-start">
              <Link to={n.to} aria-current={active ? 'page' : undefined}
                className={cn('group flex w-[104px] flex-col items-center gap-2 rounded-xl border px-2 pb-3 pt-4 text-center transition-[transform,box-shadow,border-color,background-color] transition-fms hover:-translate-y-0.5 hover:shadow-md motion-reduce:hover:translate-y-0',
                  active ? 'border-accent bg-accent-subtle shadow-sm' : 'border-default bg-surface shadow-xs hover:border-strong')}>
                <n.icon className="size-11 transition-transform transition-fms group-hover:scale-110 motion-reduce:group-hover:scale-100" aria-hidden />
                <span className={cn('text-xs font-medium leading-tight', active ? 'text-accent-subtle-fg' : 'text-fg')}>{n.label}</span>
              </Link>
            </li>
          );
        })}
      </Scroller>
    </section>
  );
}

const stageLabel = (id: Lead['stage']) => STAGES.find((s) => s.id === id)?.label ?? id;

export function HotLeads() {
  const q = useLeads();
  const { data: team = [] } = useTeam();
  const { data: projects = [] } = useProjects();
  const hot = (q.data ?? []).filter(isHot).sort((a, b) => b.score - a.score);
  if (q.isSuccess && hot.length === 0) return null;
  return (
    <section aria-labelledby="hot-leads" className="fms-enter">
      <Heading id="hot-leads" title="Hot leads" sub={`High-priority enquiries that need your attention · lead score ${HOT_SCORE} or more`}
        action={<Link to="/leads" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">View all leads<ArrowUpRight className="size-4" aria-hidden /></Link>} />
      {q.isPending ? <div className="flex gap-3 overflow-hidden">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 w-[280px] shrink-0 rounded-xl" />)}</div> : (
        <Scroller label="Hot leads">
          {hot.map((l) => {
            const p = projects.find((x) => x.id === l.projectId);
            const owner = team.find((t) => t.id === l.ownerId);
            return (
              <li key={l.id} className="snap-start">
                <article className="group relative flex w-[280px] flex-col overflow-hidden rounded-xl border border-default bg-surface shadow-xs transition-[transform,box-shadow] transition-fms hover:-translate-y-1 hover:shadow-lg motion-reduce:hover:translate-y-0">
                  <div className="relative overflow-hidden">
                    <ProjectCover projectId={l.projectId} hue={p?.hue ?? 30} name={l.requirements.propertyType ?? 'Home'} className="fms-zoom h-28" />
                    <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#b8321c] px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">
                      <Flame className="size-3" aria-hidden />Hot · {l.score}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={l.customerName} tone="accent" size="lg" className="-mt-10 ring-4 ring-[var(--fms-surface)]" />
                      <div className="min-w-0">
                        {/* The name link covers the whole card, so the card opens the lead. */}
                        <Link to={`/leads/${l.id}`} className="block truncate font-semibold text-fg after:absolute after:inset-0 after:content-['']">{l.customerName}</Link>
                        <p className="truncate text-xs text-fg-muted">via {l.source}</p>
                      </div>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                      <div className="col-span-2"><dt className="text-fg-muted">Interested in</dt><dd className="truncate font-medium text-fg">{p?.name ?? '—'}{l.requirements.propertyType ? ` · ${l.requirements.propertyType}` : ''}</dd></div>
                      <div><dt className="text-fg-muted">Budget</dt><dd className="tabular font-medium text-fg">{formatINRRange(l.requirements.budgetMin, l.requirements.budgetMax)}</dd></div>
                      <div><dt className="text-fg-muted">Location</dt><dd className="truncate font-medium text-fg">{l.requirements.location ?? p?.locality ?? '—'}</dd></div>
                    </dl>
                    <div className="mt-auto flex items-center gap-2 border-t border-subtle pt-3">
                      <span className="rounded-full bg-accent-subtle px-2 py-0.5 text-[11px] font-medium text-accent-subtle-fg">{stageLabel(l.stage)}</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-fg-muted" title={owner?.name}>{owner ? owner.name : 'Unassigned'}</span>
                      {/* Same rule as the lead page: the number is only there for the lead's own owner. */}
                      {l.phone && <a href={`tel:${l.phone}`} className="relative z-10 grid size-8 place-items-center rounded-full border border-default hover:bg-hover" aria-label={`Call ${l.customerName}`}><Phone className="size-5" /></a>}
                      <span className="relative grid size-8 place-items-center rounded-full bg-accent text-white" aria-hidden><ArrowUpRight className="size-4" /></span>
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </Scroller>
      )}
    </section>
  );
}
