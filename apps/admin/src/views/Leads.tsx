import { useMemo, useState } from 'react';
import { Link, useSearchParams } from '@/lib/router';
import type { ColumnDef } from '@tanstack/react-table';
import * as D from '@radix-ui/react-dialog';
import { ArrowUpRight, ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Phone, MessageCircle, UserPlus, Users } from '@/components/ui/icons';
import { STAGES } from '@/data/stages';
import type { Lead, QualificationStatus } from '@/data/types';
import { ProjectOptions } from '@/components/domain/ProjectOptions';
import { useAssignLeads, useLeads, useProjects, useRemoveLeads, useTeam } from '@/data/queries';
import { env } from '@/lib/env';
import { useSession } from '@/store/session';
import { useLeadForm } from '@/store/leadForm';
import { formatCount, formatDue, formatINRRange, todayIST } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useViewport } from '@/lib/useMediaQuery';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input, SearchField, Select } from '@/components/ui/input';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { SheetContent } from '@/components/ui/overlay';
import { Avatar, EmptyState, ErrorState, confirmAction, toast } from '@/components/ui/feedback';
import { AutomationPill, QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';
import { Donut, HBars } from '@/components/ui/viz';
import { stageVar } from '@fms/design-tokens';
import { LEAD_LIST_LIMIT, leadsLeftOut } from '@fms/shared/leads';

const STATUS_KEYS: QualificationStatus[] = ['new', 'in_progress', 'qualified', 'not_qualified'];
const stageLabel = (id: Lead['stage']) => STAGES.find((s) => s.id === id)!.label;
type Named = { id: string; name: string };
const nameOf = (list: Named[], id: string | null) => list.find((e) => e.id === id)?.name;

const makeColumns = (owner: (id: string | null) => string, projects: Named[], tablet: boolean): ColumnDef<Lead, unknown>[] => [
  { id: 'name', header: 'Lead', accessorFn: (l) => l.customerName, cell: ({ row: { original: l } }) => (
    <span className="flex items-center gap-3"><Avatar name={l.customerName} size="sm" />
      <span><span className="block font-semibold text-fg">{l.customerName}</span><span className="block text-xs text-fg-muted">{nameOf(projects, l.projectId) ?? l.requirements.propertyType} · {l.source}</span></span></span>
  ) },
  { id: 'budget', header: 'Budget', accessorFn: (l) => l.requirements.budgetMax ?? 0, cell: ({ row: { original: l } }) => <span className="tabular text-fg-secondary">{formatINRRange(l.requirements.budgetMin, l.requirements.budgetMax)}</span> },
  { id: 'stage', header: 'Stage', accessorFn: (l) => STAGES.findIndex((s) => s.id === l.stage), cell: ({ row: { original: l } }) => <span className="text-fg-secondary">{stageLabel(l.stage)}</span> },
  { id: 'status', header: 'Status', accessorKey: 'qualification', cell: ({ row: { original: l } }) => <QualificationPill status={l.qualification} /> },
  { id: 'next', header: 'Next step', accessorKey: 'nextStep', enableSorting: false, cell: ({ row: { original: l } }) => <span className={cn('text-sm', l.nextStepOverdue ? 'font-semibold text-error' : 'text-fg-secondary')}>{l.nextStep}<span className="block text-xs font-normal text-fg-muted">{l.lastActivity}</span></span> },
  // A tablet has no room for one more column, so the date sits under the owner there.
  ...(tablet ? [] : [{ id: 'added', header: 'Added', accessorKey: 'createdAt', cell: ({ row: { original: l } }) => <span className="tabular whitespace-nowrap text-fg-secondary">{formatDue(l.createdAt)}</span> } satisfies ColumnDef<Lead, unknown>]),
  { id: 'owner', header: 'Owner', accessorFn: (l) => owner(l.ownerId), cell: ({ getValue, row: { original: l } }) => <span className="whitespace-nowrap text-fg-secondary">{getValue() as string}{tablet && <span className="block text-xs text-fg-muted">Added {formatDue(l.createdAt)}</span>}</span> },
];

/** First and last day (India time) of the date filter; an empty end is open. */
function addedBetween(pick: string, from: string, to: string): [string, string] {
  const day = (ago: number) => todayIST(new Date(Date.now() - ago * 864e5));
  if (pick === 'today') return [day(0), day(0)];
  if (pick === 'yesterday') return [day(1), day(1)];
  if (pick === 'week') return [day(6), day(0)];
  return pick === 'dates' ? [from, to] : ['', ''];
}

export function LeadsPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<QualificationStatus | 'all'>('all');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('lead') ?? undefined;
  const filtered = useLeads(search ? { search } : {}, true);
  const { data: team = [] } = useTeam();
  const businessId = useSession(s => s.activeBusinessId ?? s.session?.businessId);
  const { data: projects = [] } = useProjects(businessId ?? undefined);
  const project = params.get('project') ?? '';
  const source = params.get('source') ?? '';
  const assigned = params.get('owner') ?? '';
  const stage = params.get('stage') ?? '';
  const sort = params.get('sort') ?? '';
  const pickFrom = params.get('from') ?? '';
  const pickTo = params.get('to') ?? '';
  const [from, to] = addedBetween(sort, pickFrom, pickTo);
  const overdue = params.get('due') === 'overdue';
  const owner = (id: string | null) => id ? nameOf(team, id) ?? 'Assigned' : 'Unassigned';
  const tablet = useViewport() === 'tablet';
  const columns = useMemo(() => makeColumns((id) => id ? nameOf(team, id) ?? 'Assigned' : 'Unassigned', projects, tablet), [team, projects, tablet]);
  const allQuery = useLeads({}, true);
  const all = allQuery.data;
  const cut = leadsLeftOut(all?.length ?? 0);
  const selected = [...(filtered.data ?? []), ...(all ?? [])].find((l) => l.id === selectedId); // the search also finds leads older than the list
  const change = (key: string, value?: string, also: Record<string, string> = {}) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ [key]: value, ...also })) if (v) next.set(k, v); else next.delete(k);
    if (key !== 'lead') { next.delete('lead'); setPicked([]); setAssignTo('choose'); }
    setParams(next, { replace: true });
  };
  const select = (id?: string) => change('lead', id);
  const scoped = useMemo(() => (filtered.data ?? []).filter(l =>
    (!project || l.projectId === project) && (!source || l.source === source) &&
    (!stage || l.stage === stage) && (!from || l.createdAt >= from) && (!to || l.createdAt <= to) && (!overdue || l.nextStepOverdue) &&
    (!assigned || (assigned === 'unassigned' ? !l.ownerId : l.ownerId === assigned))
  ), [filtered.data, project, source, stage, from, to, overdue, assigned]);
  const counts = useMemo(() => {
    const list = scoped;
    const c = (q: QualificationStatus) => list.filter((l) => l.qualification === q).length;
    return { all: list.length, new: c('new'), in_progress: c('in_progress'), qualified: c('qualified'), not_qualified: c('not_qualified') };
  }, [scoped]);
  const visible = useMemo(() => {
    const list = filter === 'all' ? scoped : scoped.filter(l => l.qualification === filter);
    if (!sort) return list; // the list arrives with the latest activity first
    const dir = sort === 'oldest' ? 1 : -1;
    return [...list].sort((a, b) => dir * a.createdAt.localeCompare(b.createdAt));
  }, [filter, scoped, sort]);
  // Keep the drawer in the same order as the sorted table, including subsequent pages.
  const [rowOrder, setRowOrder] = useState<string[]>([]);
  const matches = useMemo(() => {
    const ids = new Set(visible.map(l => l.id));
    const ordered = rowOrder.filter(id => ids.delete(id));
    return [...ordered, ...ids];
  }, [visible, rowOrder]);
  const index = selectedId ? matches.indexOf(selectedId) : -1;
  const sources = Array.from(new Set((all ?? []).map(l => l.source))).sort();
  const clear = () => { setPicked([]); setAssignTo('choose'); setSearch(''); setFilter('all'); setParams({}); };
  const { openCreate, openEdit } = useLeadForm();
  const [picked, setPicked] = useState<string[]>([]);
  const [assignTo, setAssignTo] = useState('choose');
  const [tableKey, setTableKey] = useState(0);
  const assign = useAssignLeads();
  const removeLeads = useRemoveLeads();
  const doRemove = async () => {
    const n = picked.length;
    const what = `${n} lead${n === 1 ? '' : 's'}`;
    if (!(await confirmAction({ title: `Remove ${what}?`, body: 'Their history, tasks and messages are removed too. This can’t be undone.', confirmLabel: `Remove ${what}` }))) return;
    removeLeads.mutate(picked, {
      onSuccess: () => { toast({ tone: 'success', title: `${n} lead${n === 1 ? '' : 's'} removed` }); setPicked([]); setTableKey((k) => k + 1); },
      onError: (e) => { toast({ tone: 'error', title: 'Couldn’t remove every lead', body: e.message }); setPicked([]); setTableKey((k) => k + 1); },
    });
  };
  const doAssign = () => assign.mutate({ ids: picked, ownerId: assignTo || null }, {
    onSuccess: (changed) => {
      toast({ tone: 'success', title: `${changed.length} lead${changed.length === 1 ? '' : 's'} assigned`, body: `Now with ${owner(assignTo || null)}.` });
      setPicked([]); setAssignTo('choose'); setTableKey((k) => k + 1); // remount clears the table's internal selection
    },
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t assign', body: e.message }),
  });

  return (
    <div className="fms-page">
      <PageHeader title="Leads" description={env.data === 'api' ? (cut ? `Newest ${formatCount(LEAD_LIST_LIMIT)} leads. Search finds older ones.` : `${all?.length ?? 0} in total`) : <>2,480 in total · showing a sample of {all?.length ?? 0} <SimulatedBadge label="Demo data" /></>}
        actions={<Button onClick={openCreate}><Plus />Add lead</Button>} />
      {/* Lead distribution for the current filters (search and status tab excluded), drawn from the same counts as the tabs.
          Clicking a status sets the status tab; clicking a stage sets the existing Sales stage filter. Pressing the active one again clears it. */}
      {counts.all > 0 && (
        <Card className="fms-enter grid gap-6 p-4 md:grid-cols-2 md:p-5">
          <div className="min-w-0">
            <p className="mb-3 text-xs font-semibold text-fg-secondary">By status</p>
            <Donut label="Leads by status" size={150} active={filter === 'all' ? undefined : STATUS_KEYS.indexOf(filter)}
              onSelect={(i) => { const v = filter === STATUS_KEYS[i] ? 'all' : STATUS_KEYS[i]; setPicked([]); setAssignTo('choose'); setFilter(v); }}
              data={[
                { label: 'New', value: counts.new, color: 'var(--fms-info)' }, { label: 'In progress', value: counts.in_progress, color: 'var(--fms-highlight)' },
                { label: 'Qualified', value: counts.qualified, color: 'var(--fms-success)' }, { label: 'Not a fit', value: counts.not_qualified, color: 'var(--fms-text-muted)' }]} />
          </div>
          <div className="min-w-0">
            <p className="mb-3 text-xs font-semibold text-fg-secondary">By stage</p>
            <HBars label="Leads by stage" active={stage ? STAGES.findIndex((st) => st.id === stage) : undefined}
              onSelect={(i) => change('stage', STAGES[i].id === stage ? undefined : STAGES[i].id)}
              data={STAGES.map((st, i) => ({ label: st.label, value: scoped.filter((l) => l.stage === st.id).length, color: stageVar(i) }))} />
          </div>
        </Card>
      )}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle p-4">
          <SearchField aria-label="Search leads" placeholder="Search by name or phone" value={search} onChange={(e) => { setPicked([]); setAssignTo('choose'); setSearch(e.target.value); }} className="w-full max-w-xs max-md:max-w-none" />
          <div className="min-w-0 max-w-full">
            <Segmented label="Filter by status" value={filter} onChange={(v) => { if (v !== filter) { setPicked([]); setAssignTo('choose'); setFilter(v); } }}
              options={(['all', 'new', 'in_progress', 'qualified', 'not_qualified'] as const).map((k) => ({ value: k, label: <>{{ all: 'All', new: 'New', in_progress: 'In progress', qualified: 'Qualified', not_qualified: 'Not a fit' }[k]}<span className="tabular text-xs text-fg-secondary">{counts[k]}</span></> }))} />
          </div>
        </div>
        <div className="grid grid-cols-2 items-center gap-2 border-b border-default px-4 py-3 lg:grid-cols-5">
          <Select aria-label="Project" value={project} onChange={e => change('project', e.target.value)}>
            <option value="">All projects</option><ProjectOptions projects={projects} />
          </Select>
          <Select aria-label="Source" value={source} onChange={e => change('source', e.target.value)}>
            <option value="">All sources</option>{source && !sources.some(s => s === source) && <option>{source}</option>}{sources.map(s => <option key={s}>{s}</option>)}
          </Select>
          <Select aria-label="Owner" value={assigned} onChange={e => change('owner', e.target.value)}>
            <option value="">All owners</option><option value="unassigned">Unassigned</option>{team.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
          <Select aria-label="Sales stage" value={stage} onChange={e => change('stage', e.target.value)}>
            <option value="">All stages</option>{STAGES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
          <Select aria-label="Sort or search by date" value={sort} onChange={e => change('sort', e.target.value, { from: '', to: '' })} className="max-lg:col-span-2">
            <optgroup label="Sort all leads"><option value="">Sort: latest activity</option><option value="newest">Sort: newest added</option><option value="oldest">Sort: oldest added</option></optgroup>
            <optgroup label="Show only leads added"><option value="today">Added today</option><option value="yesterday">Added yesterday</option><option value="week">Added in last 7 days</option><option value="dates">Choose dates…</option></optgroup>
          </Select>
          <div className="col-span-full flex flex-wrap items-center gap-3">
            {sort === 'dates' && (
              // One pick shows that day; a later "To" widens it. The two never cross.
              <div role="group" aria-label="Date added" className="flex flex-wrap items-center gap-x-3 gap-y-2 max-sm:w-full">
                <label className="flex items-center gap-2 text-sm text-fg-secondary max-sm:w-full"><span className="max-sm:w-20">Added from</span>
                  <Input type="date" max={todayIST()} value={pickFrom} onChange={e => change('from', e.target.value, { to: pickTo < e.target.value ? e.target.value : pickTo })} className="w-40 max-sm:flex-1" /></label>
                <label className="flex items-center gap-2 text-sm text-fg-secondary max-sm:w-full"><span className="max-sm:w-20">to</span>
                  <Input type="date" max={todayIST()} value={pickTo} onChange={e => change('to', e.target.value, { from: e.target.value && pickFrom > e.target.value ? e.target.value : pickFrom })} className="w-40 max-sm:flex-1" /></label>
              </div>
            )}
            <label className="flex min-h-9 items-center gap-2 text-sm"><input className="size-4 accent-accent" type="checkbox" checked={overdue} onChange={() => change('due', overdue ? '' : 'overdue')} />Overdue only</label>
            <span role="status" className="ml-auto text-xs text-fg-muted">{filtered.isPlaceholderData ? 'Updating…' : visible.length + ' matching'}</span>
            <Button size="sm" variant="ghost" onClick={clear}>Reset filters</Button>
          </div>
        </div>
        {picked.length > 0 && (
          <div role="region" aria-label="Bulk actions" data-testid="bulk-bar" className="flex flex-wrap items-center gap-2 border-b border-subtle bg-accent-subtle/60 px-4 py-2.5">
            <span className="text-sm font-semibold text-fg" aria-live="polite">{picked.length} selected</span>
            <span className="flex-1" />
            <label htmlFor="bulk-owner" className="text-sm text-fg-secondary">Assign to</label>
            <Select id="bulk-owner" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className="w-44">
              <option value="choose" disabled>Choose an owner</option>{team.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}<option value="">Unassigned</option>
            </Select>
            <Button size="sm" disabled={assignTo === "choose" || picked.some(id => !visible.some(l => l.id === id))} onClick={doAssign} loading={assign.isPending}><UserPlus />Assign</Button>
            {env.data === 'api' && <Button size="sm" variant="ghost" onClick={doRemove} loading={removeLeads.isPending}><Trash2 />Remove</Button>}
            <Button size="icon-sm" variant="ghost" aria-label="Clear selection" onClick={() => { setPicked([]); setAssignTo('choose'); setTableKey((k) => k + 1); }}><X /></Button>
          </div>
        )}
        {filtered.isError && !filtered.data ? <div className="p-4"><ErrorState body={filtered.error.message} onRetry={() => filtered.refetch()} /></div> : (
          <DataTable key={JSON.stringify([tableKey, project, source, assigned, stage, overdue, sort, from, to, filter, search])} data={visible} loading={filtered.isPending || filtered.isPlaceholderData} columns={columns} caption="Leads" scroll selectable onSelectionChange={setPicked}
            getRowId={(l) => l.id} selectedId={selectedId} onRowClick={(l, ids) => { setRowOrder(ids); select(l.id); }}
            empty={<EmptyState icon={<Users />} title="No leads match" body="Try a different name or reset the filters." action={<Button variant="secondary" onClick={clear}>Clear filters</Button>} />}
            renderCard={(l) => (
              <span className="flex items-start gap-3">
                <Avatar name={l.customerName} size="sm" className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-fg">{l.customerName}</span><QualificationPill status={l.qualification} /></span>
                  <span className="mt-0.5 block text-xs text-fg-muted">{l.requirements.propertyType ?? '—'} · {formatINRRange(l.requirements.budgetMin, l.requirements.budgetMax)} · {stageLabel(l.stage)}</span>
                  <span className="mt-1 block text-xs text-fg-muted">{owner(l.ownerId)} · {l.source} · Added {formatDue(l.createdAt)}</span>
                  <span className={cn('mt-1 block text-xs', l.nextStepOverdue ? 'font-semibold text-error' : 'text-fg-secondary')}>{l.nextStep}</span>
                </span>
              </span>
            )} />
        )}
      </Card>

      <D.Root open={!!selected} onOpenChange={(o) => !o && select()}>
        {selected && (
          <SheetContent title={selected.customerName}>
            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div className="flex flex-wrap items-center gap-2"><QualificationPill status={selected.qualification} /><AutomationPill status={selected.automation} />
                <span className="flex-1" />
                <Button size="sm" variant="ghost" onClick={() => openEdit(selected)}><Pencil />Edit</Button>
                <Link to={`/leads/${selected.id}`} className={buttonVariants({ size: 'sm', variant: 'secondary' })}>Open full profile<ArrowUpRight /></Link>
              </div>
              {index >= 0 && <div className="flex items-center justify-between gap-2 border-y border-default py-2">
                <Button variant="ghost" size="icon" aria-label="Previous lead" disabled={!index} onClick={() => select(matches[index - 1])}><ChevronLeft /></Button>
                <span aria-live="polite" className="tabular text-sm">{index + 1} of {visible.length} matches</span>
                <Button variant="ghost" size="icon" aria-label="Next lead" disabled={index === visible.length - 1} onClick={() => select(matches[index + 1])}><ChevronRight /></Button>
              </div>}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                {([
                  ['Phone', selected.phoneMasked], ['Language', selected.language ?? 'Not detected'],
                  ['Project', nameOf(projects, selected.projectId)], ['Stage', stageLabel(selected.stage)],
                  ['Looking for', selected.requirements.propertyType], ['Budget', formatINRRange(selected.requirements.budgetMin, selected.requirements.budgetMax)],
                  ['Purpose', selected.requirements.purpose], ['Timeline', selected.requirements.timeline],
                  ['Financing', selected.requirements.financing], ['Owner', owner(selected.ownerId)],
                ] as const).map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="font-medium text-fg">{v ?? '—'}</dd></div>
                ))}
              </dl>
              <div className="rounded-md bg-page p-3 text-sm"><p className="text-xs text-fg-muted">Next step</p><p className={cn('font-semibold', selected.nextStepOverdue ? 'text-error' : 'text-fg')}>{selected.nextStep}</p><p className="mt-1 text-xs text-fg-muted">Last: {selected.lastActivity}</p></div>
            </div>
            {env.data !== 'api' && <div className="flex gap-2 border-t border-subtle p-4">
              <Button className="flex-1" onClick={() => toast({ tone: 'info', title: 'Simulated call', body: 'No real call was placed.' })}><Phone />Call</Button>
              <Button variant="secondary" className="flex-1" onClick={() => toast({ tone: 'info', title: 'Simulated message', body: 'No WhatsApp message was sent.' })}><MessageCircle />WhatsApp</Button>
            </div>}
          </SheetContent>
        )}
      </D.Root>
    </div>
  );
}
