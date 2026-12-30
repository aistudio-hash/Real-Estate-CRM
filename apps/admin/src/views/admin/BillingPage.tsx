/** Money across all clients: who has paid, who is late and whose AI credits are running out. */
import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { TriangleAlert } from 'lucide-react';
import type { ClientAccount } from '@fms/shared/billing';
import { useNavigate } from '@/lib/router';
import { useAccounts, useBusinesses } from '@/data/queries';
import type { BusinessDetail } from '@/data/types';
import { cn } from '@/lib/cn';
import { formatCount } from '@/lib/format';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Bot, Clock, IndianRupee } from '@/components/ui/icons';
import { SearchField } from '@/components/ui/input';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { BusinessStatusPill } from '@/components/domain/PlatformPills';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { BalancePill, rupees } from './ClientBilling';

type Row = ClientAccount & { client: BusinessDetail };
type Filter = 'all' | 'late' | 'due' | 'paid' | 'stopped';
const SHOWS: Record<Filter, (r: Row) => boolean> = {
  all: () => true, late: (r) => r.balance.overdue > 0, due: (r) => r.balance.due > 0 && !r.balance.overdue, paid: (r) => !r.balance.due, stopped: (r) => r.client.status === 'suspended',
};
/** Under a tenth of the monthly credits. */
const low = (r: ClientAccount) => r.creditsLeft < r.monthlyCredits / 10;

const Credits = ({ r }: { r: Row }) => <span className={cn('tabular', low(r) ? 'font-semibold text-error' : 'text-fg-secondary')}>{formatCount(r.creditsLeft)}{low(r) && ' · low'}</span>;
const columns: ColumnDef<Row, unknown>[] = [
  { id: 'name', header: 'Client', accessorFn: (r) => r.client.name, cell: ({ row: { original: r } }) => <span className="flex items-center gap-3"><Avatar name={r.client.name} size="sm" tone="accent" /><span><span className="block font-semibold text-fg">{r.client.name}</span><span className="block text-xs text-fg-muted">{r.client.plan} · {rupees(r.monthlyFee)} a month</span></span></span> },
  { id: 'due', header: 'Total due', accessorFn: (r) => r.balance.due, cell: ({ getValue }) => <span className="tabular font-semibold text-fg">{rupees(getValue() as number)}</span> },
  { id: 'late', header: 'Payment', accessorFn: (r) => r.balance.daysLate, cell: ({ row: { original: r } }) => <BalancePill balance={r.balance} /> },
  { id: 'credits', header: 'AI credits left', accessorKey: 'creditsLeft', cell: ({ row: { original: r } }) => <Credits r={r} /> },
  { id: 'access', header: 'Access', accessorFn: (r) => r.client.status, cell: ({ row: { original: r } }) => <BusinessStatusPill status={r.client.status} /> },
];

export function BillingPage() {
  const accounts = useAccounts();
  const clients = useBusinesses();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const all = useMemo(() => {
    const byId = new Map((clients.data ?? []).map((c) => [c.id, c]));
    return (accounts.data ?? []).flatMap((a): Row[] => { const client = byId.get(a.businessId); return client ? [{ ...a, client }] : []; })
      .sort((a, b) => b.balance.daysLate - a.balance.daysLate || b.balance.due - a.balance.due);
  }, [accounts.data, clients.data]);
  const rows = useMemo(() => all.filter((r) => SHOWS[filter](r) && r.client.name.toLowerCase().includes(search.trim().toLowerCase())), [all, filter, search]);
  const loading = accounts.isPending || clients.isPending, error = accounts.error ?? clients.error;
  const sum = (of: (r: Row) => number) => all.reduce((n, r) => n + of(r), 0);
  const count = (f: Filter) => all.filter(SHOWS[f]).length;
  const people = (n: number) => `${n} client${n === 1 ? '' : 's'}`;

  if (error) return <ErrorState body={error.message} onRetry={() => { void accounts.refetch(); void clients.refetch(); }} />;
  return (
    <div className="fms-page">
      <PageHeader title="Billing & dues" description="What every client owes, and their AI credits. Open a client to record a payment, add a recharge or stop access." actions={<SimulatedBadge label="Demo data" />} />
      <section className="metric-strip" aria-label="Billing numbers">
        {loading ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px] rounded-lg" />) : <>
          <MetricCard icon={<IndianRupee />} tone="success" label="Received this month" value={rupees(sum((r) => r.receivedThisMonth))} hint="TDS not included" />
          <MetricCard icon={<Clock />} tone="info" label="Total due" value={rupees(sum((r) => r.balance.due))} hint={people(all.filter((r) => r.balance.due).length)} />
          <MetricCard icon={<TriangleAlert />} tone="error" label="Late" value={rupees(sum((r) => r.balance.overdue))} hint={people(count('late'))} />
          <MetricCard icon={<Bot />} tone="ai" label="Low on AI credits" value={all.filter(low).length} hint="under a tenth of their plan" />
        </>}
      </section>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle p-4">
          <SearchField aria-label="Search clients" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
          <div className="min-w-0 max-w-full">
            <Segmented label="Filter by payment" value={filter} onChange={setFilter} options={([['all', 'All'], ['late', 'Late'], ['due', 'Due'], ['paid', 'Paid'], ['stopped', 'Access stopped']] as const)
              .map(([value, label]) => ({ value, label: <>{label}<span className="tabular text-xs text-fg-secondary">{count(value)}</span></> }))} />
          </div>
        </div>
        <DataTable key={filter} data={rows} loading={loading} columns={columns} caption="Client balances" getRowId={(r) => r.businessId} pageSize={20} onRowClick={(r) => navigate(`/admin/businesses/${r.businessId}?tab=billing`)}
          empty={<EmptyState icon={<IndianRupee />} title="No clients match" body="Clear the search or filter." />}
          renderCard={(r) => (
            <span className="block">
              <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-fg">{r.client.name}</span><span className="tabular font-semibold text-fg">{rupees(r.balance.due)}</span></span>
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5"><BalancePill balance={r.balance} />{r.client.status === 'suspended' && <BusinessStatusPill status="suspended" />}<span className="text-xs">Credits: <Credits r={r} /></span></span>
            </span>
          )} />
      </Card>
    </div>
  );
}
