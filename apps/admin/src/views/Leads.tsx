import { useMemo, useState } from 'react';
import { Link, useSearchParams } from '@/lib/router';
import type { ColumnDef } from '@tanstack/react-table';
import * as D from '@radix-ui/react-dialog';
import { ArrowUpRight, Pencil, Phone, MessageCircle, Plus, UserPlus, Users, X } from 'lucide-react';
import { STAGES } from '@/data/stages';
import type { Lead, QualificationStatus } from '@/data/types';
import { useAssignLeads, useLeads, useProjects, useTeam } from '@/data/queries';
import { env } from '@/lib/env';
import { useLeadForm } from '@/store/leadForm';
import { formatINRRange } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Card } from '@/components/ui/card';
import { Button, buttonVariants } from '@/components/ui/button';
import { SearchField, Select } from '@/components/ui/input';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { SheetContent } from '@/components/ui/overlay';
import { Avatar, EmptyState, ErrorState, toast } from '@/components/ui/feedback';
import { AutomationPill, QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';

const stageLabel = (id: Lead['stage']) => STAGES.find((s) => s.id === id)!.label;
type Named = { id: string; name: string };
const nameOf = (list: Named[], id: string | null) => list.find((e) => e.id === id)?.name;

const makeColumns = (owner: (id: string | null) => string): ColumnDef<Lead, unknown>[] => [
  { id: 'name', header: 'Lead', accessorFn: (l) => l.customerName, cell: ({ row: { original: l } }) => (
    <span className="flex items-center gap-3"><Avatar name={l.customerName} size="sm" />
      <span><span className="block font-semibold text-fg">{l.customerName}</span><span className="block text-xs text-fg-muted">{l.requirements.propertyType ?? '—'} · {l.source}</span></span></span>
  ) },
  { id: 'budget', header: 'Budget', accessorFn: (l) => l.requirements.budgetMax ?? 0, cell: ({ row: { original: l } }) => <span className="tabular text-fg-secondary">{formatINRRange(l.requirements.budgetMin, l.requirements.budgetMax)}</span> },
  { id: 'stage', header: 'Stage', accessorFn: (l) => STAGES.findIndex((s) => s.id === l.stage), cell: ({ row: { original: l } }) => <span className="text-fg-secondary">{stageLabel(l.stage)}</span> },
  { id: 'status', header: 'Status', accessorKey: 'qualification', cell: ({ row: { original: l } }) => <QualificationPill status={l.qualification} /> },
  { id: 'next', header: 'Next step', accessorKey: 'nextStep', enableSorting: false, cell: ({ row: { original: l } }) => <span className={cn('text-sm', l.nextStepOverdue ? 'font-semibold text-error' : 'text-fg-secondary')}>{l.nextStep}</span> },
  { id: 'owner', header: 'Owner', accessorFn: (l) => owner(l.ownerId), cell: ({ getValue }) => <span className="whitespace-nowrap text-fg-secondary">{getValue() as string}</span> },
];

export function LeadsPage() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<QualificationStatus | 'all'>('all');
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('lead') ?? undefined;
  const filtered = useLeads({ search, qualification: filter });
  const { data: team = [] } = useTeam();
  const { data: projects = [] } = useProjects();
  const owner = (id: string | null) => nameOf(team, id) ?? 'Unassigned';
  const columns = useMemo(() => makeColumns((id) => nameOf(team, id) ?? 'Unassigned'), [team]);
  const allQuery = useLeads();
  const all = allQuery.data;
  const counts = useMemo(() => {
    const list = all ?? [];
    const c = (q: QualificationStatus) => list.filter((l) => l.qualification === q).length;
    return { all: list.length, new: c('new'), in_progress: c('in_progress'), qualified: c('qualified'), not_qualified: c('not_qualified') };
  }, [all]);
  const selected = all?.find((l) => l.id === selectedId);
  const select = (id?: string) => setParams(id ? { lead: id } : {}, { replace: true });
  const { openCreate, openEdit } = useLeadForm();
  const [picked, setPicked] = useState<string[]>([]);
  const [assignTo, setAssignTo] = useState('e2');
  const [tableKey, setTableKey] = useState(0);
  const assign = useAssignLeads();
  const doAssign = () => assign.mutate({ ids: picked, ownerId: assignTo || null }, {
    onSuccess: (changed) => {
      toast({ tone: 'success', title: `${changed.length} lead${changed.length === 1 ? '' : 's'} assigned`, body: `Now with ${owner(assignTo || null)}.` });
      setPicked([]); setTableKey((k) => k + 1); // remount clears the table's internal selection
    },
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t assign', body: e.message }),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-fg">Leads</h2><p className="text-sm text-fg-muted">{env.data === 'api' ? `${counts.all} in total` : <>2,480 in total · showing a sample of {counts.all} <SimulatedBadge label="Demo data" /></>}</p></div>
        <Button onClick={openCreate}><Plus />Add lead</Button>
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle p-4">
          <SearchField aria-label="Search leads" placeholder="Search by name or phone" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
          <div className="min-w-0 max-w-full">
            <Segmented label="Filter by status" value={filter} onChange={setFilter}
              options={(['all', 'new', 'in_progress', 'qualified', 'not_qualified'] as const).map((k) => ({ value: k, label: <>{{ all: 'All', new: 'New', in_progress: 'In progress', qualified: 'Qualified', not_qualified: 'Not a fit' }[k]}<span className="tabular text-xs text-fg-secondary">{counts[k]}</span></> }))} />
          </div>
        </div>
        {picked.length > 0 && (
          <div role="region" aria-label="Bulk actions" data-testid="bulk-bar" className="flex flex-wrap items-center gap-2 border-b border-subtle bg-accent-subtle/60 px-4 py-2.5">
            <span className="text-sm font-semibold text-fg" aria-live="polite">{picked.length} selected</span>
            <span className="flex-1" />
            <label htmlFor="bulk-owner" className="text-sm text-fg-secondary">Assign to</label>
            <Select id="bulk-owner" value={assignTo} onChange={(e) => setAssignTo(e.target.value)} className="w-44">
              {team.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}<option value="">Unassigned</option>
            </Select>
            <Button size="sm" onClick={doAssign} loading={assign.isPending}><UserPlus />Assign</Button>
            <Button size="icon-sm" variant="ghost" aria-label="Clear selection" onClick={() => { setPicked([]); setTableKey((k) => k + 1); }}><X /></Button>
          </div>
        )}
        {filtered.isError ? <div className="p-4"><ErrorState body={filtered.error.message} onRetry={() => filtered.refetch()} /></div> : (
          <DataTable key={tableKey} data={filtered.data ?? []} loading={filtered.isPending} columns={columns} caption="Leads" selectable onSelectionChange={setPicked}
            getRowId={(l) => l.id} selectedId={selectedId} onRowClick={(l) => select(l.id)}
            empty={<EmptyState icon={<Users />} title="No leads match" body="Try a different name or clear the status filter." action={<Button variant="secondary" onClick={() => { setSearch(''); setFilter('all'); }}>Clear filters</Button>} />}
            renderCard={(l) => (
              <span className="flex items-start gap-3">
                <Avatar name={l.customerName} size="sm" className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-fg">{l.customerName}</span><QualificationPill status={l.qualification} /></span>
                  <span className="mt-0.5 block text-xs text-fg-muted">{l.requirements.propertyType ?? '—'} · {formatINRRange(l.requirements.budgetMin, l.requirements.budgetMax)} · {stageLabel(l.stage)}</span>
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
            <div className="flex gap-2 border-t border-subtle p-4">
              <Button className="flex-1" onClick={() => toast({ tone: 'info', title: 'Simulated call', body: 'No real call was placed.' })}><Phone />Call</Button>
              <Button variant="secondary" className="flex-1" onClick={() => toast({ tone: 'info', title: 'Simulated message', body: 'No WhatsApp message was sent.' })}><MessageCircle />WhatsApp</Button>
            </div>
          </SheetContent>
        )}
      </D.Root>
    </div>
  );
}
