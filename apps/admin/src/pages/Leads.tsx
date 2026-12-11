import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { ColumnDef } from '@tanstack/react-table';
import * as D from '@radix-ui/react-dialog';
import { Phone, MessageCircle, Plus, Users } from 'lucide-react';
import { repositories } from '@/data/repositories';
import { executives, projects } from '@/data/mock/dataset';
import { STAGES } from '@/data/stages';
import type { Lead, QualificationStatus } from '@/data/types';
import { useAsync } from '@/lib/useAsync';
import { formatINRRange } from '@/lib/format';
import { cn } from '@/lib/cn';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SearchField } from '@/components/ui/input';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { SheetContent } from '@/components/ui/overlay';
import { Avatar, EmptyState, ErrorState, toast } from '@/components/ui/feedback';
import { AutomationPill, QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';

const stageLabel = (id: Lead['stage']) => STAGES.find((s) => s.id === id)!.label;
const owner = (id: string | null) => executives.find((e) => e.id === id)?.name ?? 'Unassigned';

const columns: ColumnDef<Lead, unknown>[] = [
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
  const { state, reload } = useAsync(() => repositories.leads.list({ search, qualification: filter }), [search, filter]);
  const { state: allState } = useAsync(() => repositories.leads.list(), []);
  const counts = useMemo(() => {
    const all = allState.status === 'ready' ? allState.data : [];
    const c = (q: QualificationStatus) => all.filter((l) => l.qualification === q).length;
    return { all: all.length, new: c('new'), in_progress: c('in_progress'), qualified: c('qualified'), not_qualified: c('not_qualified') };
  }, [allState]);
  const selected = allState.status === 'ready' ? allState.data.find((l) => l.id === selectedId) : undefined;
  const select = (id?: string) => setParams(id ? { lead: id } : {}, { replace: true });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold text-fg">Leads</h2><p className="text-sm text-fg-muted">2,480 in total · showing a sample of {counts.all} <SimulatedBadge label="Demo data" /></p></div>
        <Button onClick={() => toast({ tone: 'info', title: 'Add lead', body: 'The add-lead form arrives with the funnel workspace (Sprint 4).' })}><Plus />Add lead</Button>
      </div>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle p-4">
          <SearchField aria-label="Search leads" placeholder="Search by name or phone" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
          <div className="min-w-0 max-w-full">
            <Segmented label="Filter by status" value={filter} onChange={setFilter}
              options={(['all', 'new', 'in_progress', 'qualified', 'not_qualified'] as const).map((k) => ({ value: k, label: <>{{ all: 'All', new: 'New', in_progress: 'In progress', qualified: 'Qualified', not_qualified: 'Not a fit' }[k]}<span className="tabular text-xs text-fg-secondary">{counts[k]}</span></> }))} />
          </div>
        </div>
        {state.status === 'error' ? <div className="p-4"><ErrorState body={state.error.message} onRetry={reload} /></div> : (
          <DataTable data={state.status === 'ready' ? state.data : []} loading={state.status === 'loading' && allState.status !== 'ready'} columns={columns} caption="Leads" selectable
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
              <div className="flex flex-wrap gap-2"><QualificationPill status={selected.qualification} /><AutomationPill status={selected.automation} /></div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                {([
                  ['Phone', selected.phoneMasked], ['Language', selected.language ?? 'Not detected'],
                  ['Project', projects.find((p) => p.id === selected.projectId)?.name], ['Stage', stageLabel(selected.stage)],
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
