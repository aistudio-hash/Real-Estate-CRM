import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { useLeads, useTeam } from '@/data/queries';
import { Link } from '@/lib/router';
import { env } from '@/lib/env';
import { useSession } from '@/store/session';
import { Segmented } from '../ui/controls';
import { ErrorState, Skeleton } from '../ui/feedback';

export function SalesQueue({ personal }: { personal: boolean }) {
  const session = useSession(s => s.session);
  const team = useTeam();
  const query = useLeads();
  const [lane, setLane] = useState('overdue');
  if (query.isError) return <ErrorState body={query.error.message} onRetry={() => query.refetch()} />;
  const needsRoster = personal && env.data !== 'api';
  if (needsRoster && team.isError) return <ErrorState body={team.error.message} onRetry={() => team.refetch()} />;
  if (!query.data || (needsRoster && !team.data)) return <Skeleton className="h-28" />;

  // Demo staff and authentication use different IDs. Real assignments always use the user ID.
  const owner = env.data === 'api' ? session?.userId : team.data?.find(t => t.name === session?.name)?.id;
  if (personal && !owner) return <p role="status">Your assignment list is unavailable.</p>;
  const rows = query.data.filter(l => !personal || l.ownerId === owner);
  const queues = [
    { value: 'overdue', label: 'Overdue', items: rows.filter(l => l.nextStepOverdue) },
    { value: 'visits', label: 'Site visits', items: rows.filter(l => l.stage === 'site_visit') },
    ...(personal ? [{ value: 'all', label: 'Assigned to me', items: rows }] :
      [{ value: 'unassigned', label: 'Unassigned', items: rows.filter(l => !l.ownerId) }]),
  ];
  const current = queues.find(q => q.value === lane) ?? queues[0];
  const params = new URLSearchParams();
  if (personal && owner) params.set('owner', owner);
  if (lane === 'unassigned') params.set('owner', 'unassigned');
  if (lane === 'overdue') params.set('due', 'overdue');
  if (lane === 'visits') params.set('stage', 'site_visit');
  return (
    <section aria-label="Priority queue" className="sales-queue min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-md font-semibold">{personal ? 'My queue' : 'Team queue'}</h2>
        <Segmented label="Queue" value={current.value} onChange={setLane} className="min-w-0 max-w-full"
          options={queues.map(q => ({ value: q.value, label: q.label + ' ' + q.items.length }))} />
      </div>
      {current.items.length === 0 ? <p role="status" className="py-3 text-sm text-fg-muted">No matching leads in this queue.</p> :
        <ul className="divide-y divide-subtle">
          {current.items.slice(0, 3).map(l => (
            <li key={l.id}>
              <Link to={`/leads/${l.id}`} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,1fr)_auto] items-center gap-3 py-2.5 [overflow-wrap:anywhere] text-sm hover:bg-hover max-sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
                <span className="font-semibold">{l.customerName}</span>
                <span className={l.nextStepOverdue ? 'text-error' : 'text-fg-secondary'}>{l.nextStep}</span>
                <span className="text-xs text-fg-muted max-sm:hidden">{l.source}</span>
                <ArrowUpRight className="size-4 text-accent" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>}
      {!!current.items.length && <Link to={'/leads?' + params} className="inline-flex py-2 text-sm font-semibold text-accent-subtle-fg hover:underline">View queue in Leads →</Link>}
    </section>
  );
}
