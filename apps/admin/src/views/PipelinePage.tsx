/**
 * Live funnel workspace.
 *   tablet / desktop — a horizontally scrolling board, one column per stage; drag a card to move it.
 *   phone — pick a stage, see that stage's leads as a list.
 * Every card also has a "Move to…" menu, so moving never depends on dragging (WCAG 2.5.7).
 */
import { useMemo, useState } from 'react';
import { Link } from '@/lib/router';
import {
  DndContext, DragOverlay, KeyboardSensor, pointerWithin, rectIntersection, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus } from 'lucide-react';
import { SquareKanban } from '@/components/ui/icons';
import type { ReactNode, SyntheticEvent } from 'react';
import { stageVar } from '@fms/design-tokens';
import { ProjectOptions } from '@/components/domain/ProjectOptions';
import { useLeads, useProjects, useTeam } from '@/data/queries';
import { STAGES } from '@/data/stages';
import type { FunnelStage, Lead } from '@/data/types';
import { formatCount, formatINR, formatINRRange } from '@/lib/format';
import { LEAD_LIST_LIMIT, leadsLeftOut } from '@fms/shared/leads';
import { cn } from '@/lib/cn';
import { useViewport } from '@/lib/useMediaQuery';
import { useLeadForm } from '@/store/leadForm';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SearchField, Select } from '@/components/ui/input';
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';
import { MoveStageMenu, useMoveWithFeedback } from '@/components/domain/MoveStageMenu';

const label = (id: FunnelStage) => STAGES.find((s) => s.id === id)!.label;
/** Drop where the pointer is; keyboard drags have no pointer, so fall back to overlap. */
const collision: CollisionDetection = (args) => (args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args));

export function PipelinePage() {
  const viewport = useViewport();
  const [search, setSearch] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const q = useLeads({ search: search || undefined, ownerId: ownerId || undefined, projectId: projectId || undefined });
  const { data: team = [] } = useTeam();
  const { data: projects = [] } = useProjects();
  const openCreate = useLeadForm((s) => s.openCreate);
  const byStage = useMemo(() => {
    const m = Object.fromEntries(STAGES.map((s) => [s.id, [] as Lead[]])) as Record<FunnelStage, Lead[]>;
    for (const l of q.data ?? []) m[l.stage].push(l);
    return m;
  }, [q.data]);
  const filtered = !!(search || ownerId || projectId);

  return (
    <div className="fms-page">
      <PageHeader title="Pipeline" description={<>Drag a card to change its stage, or use its menu. {leadsLeftOut(q.data?.length ?? 0) && `Shows the newest ${formatCount(LEAD_LIST_LIMIT)} leads; search finds older ones. `}<SimulatedBadge label="Demo data" /></>}
        actions={<Button onClick={openCreate}><Plus />Add lead</Button>} />
      <div className="flex flex-wrap items-center gap-3">
        <SearchField aria-label="Search pipeline" placeholder="Search by name or phone" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
        <Select aria-label="Filter by owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className="w-44 max-sm:flex-1">
          <option value="">All owners</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}<option value="unassigned">Unassigned</option>
        </Select>
        <Select aria-label="Filter by project" value={projectId} onChange={(e) => setProjectId(e.target.value)} className="w-52 max-sm:flex-1">
          <option value="">All projects</option><ProjectOptions projects={projects} />
        </Select>
        {filtered && <Button variant="ghost" onClick={() => { setSearch(''); setOwnerId(''); setProjectId(''); }}>Clear</Button>}
      </div>
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} />
        : q.isPending ? <div className="flex gap-3 overflow-hidden">{STAGES.slice(0, 4).map((s) => <Skeleton key={s.id} className="h-80 w-[272px] shrink-0" />)}</div>
        : viewport === 'mobile' ? <StageList byStage={byStage} />
        : <><StageFunnel byStage={byStage} /><Board byStage={byStage} /></>}
    </div>
  );
}

/** Funnel silhouette of the board: one bar per stage, its width the stage's share of the busiest stage. */
function StageFunnel({ byStage }: { byStage: Record<FunnelStage, Lead[]> }) {
  const max = Math.max(1, ...STAGES.map((s) => byStage[s.id].length));
  return (
    <Card className="fms-enter overflow-x-auto p-4">
      <ol aria-label="Leads per stage" className="grid min-w-[640px] gap-2" style={{ gridTemplateColumns: `repeat(${STAGES.length}, minmax(0, 1fr))` }}>
        {STAGES.map((s, i) => {
          const n = byStage[s.id].length;
          return (
            <li key={s.id} className="flex flex-col items-center gap-1.5 text-center">
              <span className="tabular text-lg font-semibold text-fg">{n}</span>
              <span className="flex h-3 w-full items-center justify-center" aria-hidden>
                <span className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(n ? 8 : 4, (n / max) * 100)}%`, background: stageVar(i), opacity: n ? 1 : 0.3 }} />
              </span>
              <span className="truncate text-xs text-fg-muted" title={s.label}>{s.label}</span>
              <span className="sr-only">{n} leads</span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/* ---------------- Board (tablet + desktop) ---------------- */
function Board({ byStage }: { byStage: Record<FunnelStage, Lead[]> }) {
  const move = useMoveWithFeedback();
  const [active, setActive] = useState<Lead | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), // a click on the name still opens the lead
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }), // press-and-hold, so swiping still scrolls
    useSensor(KeyboardSensor), // Space on the grip handle
  );
  const all = Object.values(byStage).flat();
  const nameOf = (id: string | number) => all.find((l) => l.id === id)?.customerName ?? 'Lead';
  const announcements: Announcements = {
    onDragStart: ({ active: a }) => `Picked up ${nameOf(a.id)}.`,
    onDragOver: ({ active: a, over }) => (over ? `${nameOf(a.id)} is over ${label(over.id as FunnelStage)}.` : `${nameOf(a.id)} is not over a stage.`),
    onDragEnd: ({ active: a, over }) => (over ? `${nameOf(a.id)} moved to ${label(over.id as FunnelStage)}.` : `${nameOf(a.id)} was dropped back in place.`),
    onDragCancel: ({ active: a }) => `Moving ${nameOf(a.id)} was cancelled.`,
  };
  const onStart = (e: DragStartEvent) => setActive(all.find((l) => l.id === e.active.id) ?? null);
  const onEnd = (e: DragEndEvent) => {
    setActive(null);
    const lead = all.find((l) => l.id === e.active.id);
    const to = e.over?.id as FunnelStage | undefined;
    if (!lead || !to || to === lead.stage) return;
    move.mutate({ id: lead.id, to });
  };

  return (
    <DndContext sensors={sensors} collisionDetection={collision} autoScroll={{ threshold: { x: 0.08, y: 0.1 }, acceleration: 6 }} onDragStart={onStart} onDragEnd={onEnd} onDragCancel={() => setActive(null)}
      accessibility={{ announcements, screenReaderInstructions: { draggable: 'To move a lead, press Space on its grip to pick it up, use the arrow keys to move between stages, Space again to drop, or Escape to cancel. Each card also has a Move menu.' } }}>
      <div role="region" aria-label="Pipeline board" tabIndex={0} data-testid="board"
        className="relative -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-3 outline-offset-2">
        {STAGES.map((s, i) => <Column key={s.id} stage={s.id} index={i} leads={byStage[s.id]} />)}
      </div>
      <DragOverlay dropAnimation={null}>{active ? <LeadCard lead={active} overlay /> : null}</DragOverlay>
    </DndContext>
  );
}

function Column({ stage, index, leads }: { stage: FunnelStage; index: number; leads: Lead[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const value = leads.reduce((sum, l) => sum + (l.requirements.budgetMax ?? 0), 0);
  return (
    <section ref={setNodeRef} aria-labelledby={`col-${stage}`} data-testid={`column-${stage}`}
      className={cn('flex w-[272px] shrink-0 snap-start flex-col rounded-lg border bg-sunken/60 transition-colors transition-fms', isOver ? 'border-accent bg-accent-subtle/60' : 'border-transparent')}>
      <header className="flex items-center gap-2 px-3 pb-2 pt-3">
        <span className="size-2.5 rounded-full" style={{ background: stageVar(index) }} aria-hidden />
        <h3 id={`col-${stage}`} className="text-sm font-semibold text-fg">{label(stage)}</h3>
        <span className="tabular text-sm text-fg-muted" aria-label={`${leads.length} leads`}>{leads.length}</span>
        {value > 0 && <span className="tabular ml-auto text-xs text-fg-secondary" title="Sum of maximum budgets">{formatINR(value)}</span>}
      </header>
      <ul className="flex min-h-28 flex-1 flex-col gap-2 px-2 pb-2">
        {leads.length === 0
          ? <li className="grid flex-1 place-items-center rounded-md border border-dashed border-default p-4 text-center text-xs text-fg-muted">No leads here</li>
          : <Cards leads={leads} card={(l) => <DraggableCard lead={l} />} />}
      </ul>
    </section>
  );
}

function DraggableCard({ lead }: { lead: Lead }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useDraggable({ id: lead.id });
  // Mouse and touch drags start anywhere on the card; the keyboard drag starts from the grip button
  // (the activator), so the card itself never becomes a button wrapping other controls.
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform) }} {...listeners}
      className={cn('rounded-md', isDragging && 'opacity-40')} data-testid={`card-${lead.id}`}>
      <LeadCard lead={lead} draggable handle={
        <button ref={setActivatorNodeRef} {...attributes} aria-label={`Drag ${lead.customerName} to another stage`}
          className="-ml-1 grid h-8 w-6 shrink-0 cursor-grab place-items-center rounded-sm text-fg-muted hover:bg-hover hover:text-fg active:cursor-grabbing">
          <GripVertical className="size-4" aria-hidden />
        </button>
      } />
    </div>
  );
}

const CARDS = 50;
/** The first cards of a stage, and 50 more on request: a few thousand cards at once freeze the page for seconds. */
function Cards({ leads, card }: { leads: Lead[]; card: (l: Lead) => ReactNode }) {
  const [shown, setShown] = useState(CARDS);
  return (
    <>
      {leads.slice(0, shown).map((l) => <li key={l.id}>{card(l)}</li>)}
      {leads.length > shown && <li><Button size="sm" variant="ghost" className="w-full" onClick={() => setShown(shown + CARDS)}>Show more ({leads.length - shown})</Button></li>}
    </>
  );
}

/** Stops a press on the name or the menu from starting a drag. */
const noDrag = { onMouseDown: (e: SyntheticEvent) => e.stopPropagation(), onTouchStart: (e: SyntheticEvent) => e.stopPropagation() };

function LeadCard({ lead, overlay, draggable, handle }: { lead: Lead; overlay?: boolean; draggable?: boolean; handle?: ReactNode }) {
  const { data: team = [] } = useTeam();
  const owner = team.find((t) => t.id === lead.ownerId);
  return (
    <Card className={cn('p-3', (draggable || overlay) && 'cursor-grab active:cursor-grabbing', overlay && 'rotate-1 shadow-lg')}>
      <div className="flex items-start gap-1.5">
        {handle ?? (overlay && <span className="-ml-1 grid h-8 w-6 place-items-center text-fg-muted" aria-hidden><GripVertical className="size-4" /></span>)}
        <div className="min-w-0 flex-1">
          <Link to={`/leads/${lead.id}`} {...noDrag} className="block truncate py-0.5 text-sm font-semibold text-fg hover:underline">{lead.customerName}</Link>
          <p className="truncate text-xs text-fg-muted">{lead.requirements.propertyType ?? '—'} · {formatINRRange(lead.requirements.budgetMin, lead.requirements.budgetMax)}</p>
        </div>
        {!overlay && <span {...noDrag}><MoveStageMenu lead={lead} variant="icon" /></span>}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <QualificationPill status={lead.qualification} />
        <span className="flex-1" />
        {owner ? <span title={owner.name}><Avatar name={owner.name} size="sm" /><span className="sr-only">Owner {owner.name}</span></span> : <span className="text-xs text-fg-muted">Unassigned</span>}
      </div>
      <p className={cn('mt-2 truncate text-xs', lead.nextStepOverdue ? 'font-semibold text-error' : 'text-fg-secondary')}>{lead.nextStep}</p>
    </Card>
  );
}

/* ---------------- Stage list (phone) ---------------- */
function StageList({ byStage }: { byStage: Record<FunnelStage, Lead[]> }) {
  const [stage, setStage] = useState<FunnelStage>(() => STAGES.find((s) => byStage[s.id].length)?.id ?? 'acquisition');
  const leads = byStage[stage];
  return (
    <div className="flex flex-col gap-3">
      <div className="-mx-3 overflow-x-auto px-3" data-testid="stage-chips">
        <div role="radiogroup" aria-label="Stage" className="flex w-max gap-2">
          {STAGES.map((s, i) => (
            <button key={s.id} role="radio" aria-checked={stage === s.id} onClick={() => setStage(s.id)}
              className={cn('inline-flex h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium', stage === s.id ? 'border-accent bg-accent-subtle text-accent-subtle-fg' : 'border-default bg-surface text-fg-secondary')}>
              <span className="size-2 rounded-full" style={{ background: stageVar(i) }} aria-hidden />{s.label}<span className="tabular text-xs">{byStage[s.id].length}</span>
            </button>
          ))}
        </div>
      </div>
      {leads.length === 0 ? <EmptyState icon={<SquareKanban />} title={`No leads in ${label(stage)}`} body="Pick another stage, or clear the filters." />
        : <ul className="flex flex-col gap-2" aria-label={`${label(stage)} leads`}><Cards key={stage} leads={leads} card={(l) => <LeadCard lead={l} />} /></ul>}
    </div>
  );
}
