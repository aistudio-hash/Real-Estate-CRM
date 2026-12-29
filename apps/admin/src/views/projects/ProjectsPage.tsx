import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from '@/lib/router';
import type { ColumnDef } from '@tanstack/react-table';
import { LayoutGrid, List, Plus } from 'lucide-react';
import { Building2 } from '@/components/ui/icons';
import { useProjects } from '@/data/queries';
import type { ProjectDetail, ProjectStatus } from '@/data/types';
import { formatCount, formatINR } from '@/lib/format';
import { Card } from '@/components/ui/card';
import { buttonVariants } from '@/components/ui/button';
import { SearchField } from '@/components/ui/input';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { ProjectStatusPill } from '@/components/domain/PlatformPills';
import { useWorkspace } from '@/components/shell/useWorkspace';
import { ProjectCover } from './ProjectCover';
import { ResaleLine } from './ResaleLine';
import { AreaMap, placeKey } from './AreaMap';
import { env } from '@/lib/env';
import { actsAsBusinessAdmin, useSession } from '@/store/session';

// A project saved without unit types (older records) has no price yet: a dash, not ₹0.
const from = (n: number) => (n ? formatINR(n) : '—');
const units = (p: ProjectDetail) => p.unitTypes.reduce((a, u) => ({ total: a.total + u.total, available: a.available + u.available }), { total: 0, available: 0 });

function Availability({ p }: { p: ProjectDetail }) {
  const u = units(p);
  const soldPct = u.total ? Math.round(((u.total - u.available) / u.total) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-xs text-fg-muted"><span>{formatCount(u.available)} of {formatCount(u.total)} available</span><span>{soldPct}% sold</span></div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-sunken"><div className="h-full origin-left rounded-full bg-accent motion-safe:animate-[fms-bar_800ms_var(--fms-ease-out)_200ms_backwards]" style={{ width: `${soldPct}%` }} /></div>
    </div>
  );
}

const columns: ColumnDef<ProjectDetail, unknown>[] = [
  { id: 'name', header: 'Project', accessorKey: 'name', cell: ({ row: { original: p } }) => <span><span className="block font-semibold text-fg">{p.name}</span><span className="block text-xs text-fg-muted">{p.locality}, {p.city}</span></span> },
  { id: 'config', header: 'Homes', accessorFn: (p) => p.configurations.join(', '), cell: ({ getValue }) => <span className="text-fg-secondary">{getValue() as string}</span> },
  { id: 'price', header: 'Price from', accessorKey: 'startingPrice', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{from(getValue() as number)}</span> },
  { id: 'avail', header: 'Availability', accessorFn: (p) => units(p).available, cell: ({ row: { original: p } }) => <div className="w-44">{p.kind === 'resale' ? <ResaleLine p={p} /> : <Availability p={p} />}</div> },
  { id: 'leads', header: 'Leads', accessorKey: 'leads', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{formatCount(getValue() as number)}</span> },
  { id: 'bookings', header: 'Bookings', accessorKey: 'bookings', cell: ({ row: { original: p } }) => <span className="tabular">{formatCount(p.bookings)}<span className="block text-xs text-fg-muted">{p.leads ? (100 * p.bookings / p.leads).toFixed(1) + '% of leads' : '—'}</span></span> },
  { id: 'status', header: 'Status', accessorKey: 'status', cell: ({ row: { original: p } }) => <ProjectStatusPill status={p.status} resale={p.kind === 'resale'} /> },
];

export function ProjectsPage() {
  const { business } = useWorkspace();
  const q = useProjects(business?.id);
  const navigate = useNavigate();
  // Real data: only the business admin (or a Super Admin acting for them) adds projects (the server refuses everyone else too).
  const canAdd = useSession((st) => env.data !== 'api' || actsAsBusinessAdmin(st));
  const [view, setView] = useState<'grid' | 'table'>('grid');
  const [status, setStatus] = useState<ProjectStatus | 'all'>('all');
  const [kind, setKind] = useState<'all' | 'builder' | 'resale'>('all');
  const [search, setSearch] = useState('');
  const filters = useRef<HTMLDivElement>(null);
  const pickArea = (area: string) => {
    setSearch(area);
    setStatus('all'); setKind('all'); // the pin counts every project, so none may stay hidden by a filter
    // The list sits above the map: bring it into view, or on a phone the result is off screen.
    if (area) filters.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const rows = useMemo(() => (q.data ?? []).filter((p) => (kind === 'all' || (p.kind ?? 'builder') === kind) && (status === 'all' || p.status === status) && placeKey(`${p.name} ${p.locality}`).includes(placeKey(search))), [q.data, kind, status, search]);
  const empty = <EmptyState icon={<Building2 />} title={q.data?.length ? 'No projects match' : 'No projects yet'} body={q.data?.length ? 'Clear the search or the filters.' : 'Add your first project or resale property to start capturing leads for it.'}
    action={!q.data?.length && canAdd && <Link to="/projects/new" className={buttonVariants()}><Plus />New project</Link>} />;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Projects" description={`${business?.name ?? ''} · ${q.data?.length ?? 0} projects`} actions={canAdd && <Link to="/projects/new" className={buttonVariants()}><Plus />New project</Link>} />
      <div ref={filters} className="flex scroll-mt-20 flex-wrap items-center gap-3">
        <SearchField aria-label="Search projects" placeholder="Search name or locality" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
        <div className="min-w-0 max-w-full"><Segmented label="Filter by type" value={kind} onChange={setKind} options={[{ value: 'all', label: 'All types' }, { value: 'builder', label: 'Builder projects' }, { value: 'resale', label: 'Resale' }]} /></div>
        <div className="min-w-0 max-w-full"><Segmented label="Filter by status" value={status} onChange={setStatus} options={[{ value: 'all', label: 'Any status' }, { value: 'selling', label: 'Selling' }, { value: 'pre_launch', label: 'Pre-launch' }, { value: 'paused', label: 'Paused' }, { value: 'sold_out', label: 'Sold' }]} /></div>
        <Segmented className="ml-auto" label="View" value={view} onChange={setView} options={[{ value: 'grid', label: <><LayoutGrid className="size-4" aria-hidden />Gallery</> }, { value: 'table', label: <><List className="size-4" aria-hidden />Table</> }]} />
      </div>
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : q.isPending ? (
        <div className="grid grid-cols-3 gap-4 max-xl:grid-cols-2 max-sm:grid-cols-1">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-72 rounded-lg" />)}</div>
      ) : view === 'table' ? (
        <Card><DataTable data={rows} columns={columns} caption="Projects" getRowId={(p) => p.id} onRowClick={(p) => navigate(`/projects/${p.id}`)} empty={empty}
          renderCard={(p) => <span className="block"><span className="flex justify-between gap-2"><span className="font-semibold text-fg">{p.name}</span><ProjectStatusPill status={p.status} resale={p.kind === 'resale'} /></span><span className="block text-xs text-fg-muted">{p.locality} · {p.kind === 'resale' ? 'resale, asking' : 'from'} {from(p.startingPrice)}</span><span className="mt-2 block text-sm">{formatCount(p.leads)} leads · {formatCount(p.bookings)} bookings</span></span>} /></Card>
      ) : rows.length === 0 ? <Card>{empty}</Card> : (
        <ul className="fms-stagger grid grid-cols-3 gap-4 max-xl:grid-cols-2 max-sm:grid-cols-1" aria-label="Projects">
          {rows.map((p) => (
            <li key={p.id}>
              <Link to={`/projects/${p.id}`} className="fms-lift group block overflow-hidden rounded-lg border border-default bg-surface shadow-xs">
                <div className="overflow-hidden"><ProjectCover projectId={p.kind === 'resale' ? undefined : p.id} hue={p.hue} name={p.configurations.join(' · ')} className="fms-zoom h-32" /></div>
                <div className="flex flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><h3 className="truncate text-md font-semibold text-fg group-hover:underline">{p.name}</h3><p className="truncate text-xs text-fg-muted">{p.locality}, {p.city}</p></div>
                    <ProjectStatusPill status={p.status} resale={p.kind === 'resale'} />
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-xs">
                    <div><dt className="text-fg-muted">{p.kind === 'resale' ? 'Asking' : 'From'}</dt><dd className="font-semibold text-fg tabular">{from(p.startingPrice)}</dd></div>
                    <div><dt className="text-fg-muted">Leads</dt><dd className="font-semibold text-fg tabular">{formatCount(p.leads)}</dd></div>
                    {p.kind === 'resale' ? <div><dt className="text-fg-muted">Bookings</dt><dd className="font-semibold text-fg tabular">{formatCount(p.bookings)}</dd></div>
                      : <div><dt className="text-fg-muted">Possession</dt><dd className="font-semibold text-fg">{p.possession}</dd></div>}
                  </dl>
                  {p.kind === 'resale' ? <ResaleLine p={p} /> : <Availability p={p} />}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {q.data && q.data.length > 0 && <AreaMap projects={q.data} active={search} onPick={pickArea} />}
    </div>
  );
}
