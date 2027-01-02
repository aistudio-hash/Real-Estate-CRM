/** Money across all clients: who has paid, who is late, whose package ends and who is running low or asks for more. */
import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { TriangleAlert } from 'lucide-react';
import { leftOf, renewalOf, runningLow, type ClientAccount } from '@fms/shared/billing';
import { useNavigate } from '@/lib/router';
import { useAccounts, useBusinesses, useRechargeRequests } from '@/data/queries';
import type { BusinessDetail } from '@/data/types';
import { cn } from '@/lib/cn';
import { formatDue, todayIST } from '@/lib/format';
import { Card, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Bot, Clock, IndianRupee } from '@/components/ui/icons';
import { SearchField } from '@/components/ui/input';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { BusinessStatusPill } from '@/components/domain/PlatformPills';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { inUnit, RenewalPill } from '@/components/domain/PackageUsage';
import { requestText } from '@/views/workspace/PlanPage';
import { Button } from '@/components/ui/button';
import { BalancePill, rupees } from './ClientBilling';

type Row = ClientAccount & { client: BusinessDetail };
type Filter = 'all' | 'late' | 'due' | 'paid' | 'ending' | 'stopped';
const renewal = (r: ClientAccount) => renewalOf(r.endsOn, todayIST());
const SHOWS: Record<Filter, (r: Row) => boolean> = {
  all: () => true, late: (r) => r.balance.overdue > 0, due: (r) => r.balance.due > 0 && !r.balance.overdue, paid: (r) => !r.balance.due, ending: (r) => renewal(r).state !== 'active', stopped: (r) => r.client.status === 'suspended',
};
const low = (r: ClientAccount) => runningLow(r.usage.messages) || runningLow(r.usage.calls);

const Left = ({ r, pot }: { r: Row; pot: 'messages' | 'calls' }) => r.usage[pot].seconds !== undefined ? <span className="text-fg-secondary">Not counted yet</span> : <span className={cn('tabular', runningLow(r.usage[pot]) ? 'font-semibold text-error' : 'text-fg-secondary')}>{inUnit(pot, leftOf(r.usage[pot]))}{runningLow(r.usage[pot]) && ' · low'}</span>;
const columns: ColumnDef<Row, unknown>[] = [
  { id: 'name', header: 'Client', accessorFn: (r) => r.client.name, cell: ({ row: { original: r } }) => <span className="flex items-center gap-3"><Avatar name={r.client.name} size="sm" tone="accent" /><span><span className="block font-semibold text-fg">{r.client.name}</span><span className="block text-xs text-fg-muted">{rupees(r.monthlyFee)} a month</span></span></span> },
  { id: 'due', header: 'Total due', accessorFn: (r) => r.balance.due, cell: ({ getValue }) => <span className="tabular font-semibold text-fg">{rupees(getValue() as number)}</span> },
  { id: 'late', header: 'Payment', accessorFn: (r) => r.balance.daysLate, cell: ({ row: { original: r } }) => <BalancePill balance={r.balance} /> },
  { id: 'renewal', header: 'Package', accessorFn: (r) => r.endsOn, cell: ({ row: { original: r } }) => <RenewalPill renewal={renewal(r)} /> },
  { id: 'messages', header: 'Messages left', accessorFn: (r) => leftOf(r.usage.messages), cell: ({ row: { original: r } }) => <Left r={r} pot="messages" /> },
  { id: 'calls', header: 'Calling credit left', accessorFn: (r) => leftOf(r.usage.calls), cell: ({ row: { original: r } }) => <Left r={r} pot="calls" /> },
  { id: 'access', header: 'Access', accessorFn: (r) => r.client.status, cell: ({ row: { original: r } }) => <BusinessStatusPill status={r.client.status} /> },
];

export function BillingPage() {
  const accounts = useAccounts();
  const clients = useBusinesses();
  const asked = useRechargeRequests().data?.filter((r) => r.status === 'waiting') ?? [];
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const all = useMemo(() => {
    const byId = new Map((clients.data ?? []).map((c) => [c.id, c]));
    return (accounts.data ?? []).flatMap((a): Row[] => { const client = byId.get(a.businessId); return client ? [{ ...a, client }] : []; })
      .sort((a, b) => b.balance.daysLate - a.balance.daysLate || b.balance.due - a.balance.due);
  }, [accounts.data, clients.data]);
  const rows = useMemo(() => all.filter((r) => SHOWS[filter](r) && r.client.name.toLowerCase().includes(search.trim().toLowerCase())), [all, filter, search]);
  const without = accounts.data ? (clients.data ?? []).filter((c) => !accounts.data.some((a) => a.businessId === c.id)) : [];
  const loading = accounts.isPending || clients.isPending, error = accounts.error ?? clients.error;
  const sum = (of: (r: Row) => number) => all.reduce((n, r) => n + of(r), 0);
  const count = (f: Filter) => all.filter(SHOWS[f]).length;
  const people = (n: number) => `${n} client${n === 1 ? '' : 's'}`;

  if (error) return <ErrorState body={error.message} onRetry={() => { void accounts.refetch(); void clients.refetch(); }} />;
  return (
    <div className="fms-page">
      <PageHeader title="Billing & dues" description="What every client owes, and what is left of their package. Open a client to renew, record a payment or add a recharge." actions={<SimulatedBadge label="Demo data" />} />
      <section className="metric-strip" aria-label="Billing numbers">
        {loading ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px] rounded-lg" />) : <>
          <MetricCard icon={<IndianRupee />} tone="success" label="Received this month" value={rupees(sum((r) => r.receivedThisMonth))} hint="TDS not included" />
          <MetricCard icon={<Clock />} tone="info" label="Total due" value={rupees(sum((r) => r.balance.due))} hint={people(all.filter((r) => r.balance.due).length)} />
          <MetricCard icon={<TriangleAlert />} tone="error" label="Late" value={rupees(sum((r) => r.balance.overdue))} hint={people(count('late'))} />
          <MetricCard icon={<Bot />} tone="ai" label="Running low" value={all.filter(low).length} hint="messages or calling credit" />
        </>}
      </section>
      {asked.length > 0 && <Card>
        <CardHeader title="Recharge requests" description="Agree the payment with the client, then add it on their page." />
        <ul className="mt-3 divide-y divide-subtle border-t border-subtle">
          {asked.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 max-sm:px-4">
              <span className="min-w-0 flex-1 basis-52"><span className="block text-sm font-semibold text-fg">{all.find((c) => c.businessId === r.businessId)?.client.name}</span><span className="block break-words text-xs text-fg-secondary">{[requestText(r), formatDue(r.on), r.note].filter(Boolean).join(' · ')}</span></span>
              <Button size="sm" variant="secondary" onClick={() => navigate(`/admin/businesses/${r.businessId}?tab=billing`)}>Open client</Button>
            </li>
          ))}
        </ul>
      </Card>}
      {without.length > 0 && <Card>
        <CardHeader title="No package yet" description="They work as usual. Nothing is counted and there are no bills." />
        <ul className="mt-3 divide-y divide-subtle border-t border-subtle">
          {without.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3 max-sm:px-4">
              <span className="min-w-0 flex-1 basis-52 text-sm font-semibold text-fg">{c.name}</span>
              <Button size="sm" variant="secondary" aria-label={`Open ${c.name}`} onClick={() => navigate(`/admin/businesses/${c.id}?tab=billing`)}>Open client</Button>
            </li>
          ))}
        </ul>
      </Card>}
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle p-4">
          <SearchField aria-label="Search clients" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
          <div className="min-w-0 max-w-full">
            <Segmented label="Filter by payment" value={filter} onChange={setFilter} className="max-sm:flex-wrap" options={([['all', 'All'], ['late', 'Late'], ['due', 'Due'], ['paid', 'Paid'], ['ending', 'Ending'], ['stopped', 'Stopped']] as const)
              .map(([value, label]) => ({ value, label: <>{label}<span className="tabular text-xs text-fg-secondary">{count(value)}</span></> }))} />
          </div>
        </div>
        <DataTable key={filter} data={rows} loading={loading} columns={columns} caption="Client balances" getRowId={(r) => r.businessId} pageSize={20} onRowClick={(r) => navigate(`/admin/businesses/${r.businessId}?tab=billing`)}
          empty={<EmptyState icon={<IndianRupee />} title="No clients match" body="Clear the search or filter." />}
          renderCard={(r) => (
            <span className="block">
              <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-fg">{r.client.name}</span><span className="tabular font-semibold text-fg">{rupees(r.balance.due)}</span></span>
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5"><BalancePill balance={r.balance} />{r.client.status === 'suspended' && <BusinessStatusPill status="suspended" />}<RenewalPill renewal={renewal(r)} /></span>
              <span className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-fg-secondary"><span>Messages: <Left r={r} pot="messages" /></span><span>Calling credit: <Left r={r} pot="calls" /></span></span>
            </span>
          )} />
      </Card>
    </div>
  );
}
