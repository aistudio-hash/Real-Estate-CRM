import { useMemo, useState } from 'react';
import { ScrollText } from '@/components/ui/icons';
import { useAudit } from '@/data/queries';
import type { AuditEvent } from '@/data/types';
import { Card } from '@/components/ui/card';
import { SearchField } from '@/components/ui/input';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { SeverityPill } from '@/components/domain/PlatformPills';

export function AuditPage() {
  const q = useAudit();
  const [sev, setSev] = useState<AuditEvent['severity'] | 'all'>('all');
  const [search, setSearch] = useState('');
  const rows = useMemo(() => (q.data ?? []).filter((e) => (sev === 'all' || e.severity === sev) && `${e.actor} ${e.action} ${e.target}`.toLowerCase().includes(search.trim().toLowerCase())), [q.data, sev, search]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Audit log" description="Security-relevant actions across the platform. Entries can’t be edited or deleted." />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle p-4">
          <SearchField aria-label="Search audit log" placeholder="Search actor, action or target" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
          <div className="min-w-0 max-w-full"><Segmented label="Filter by severity" value={sev} onChange={setSev} options={[{ value: 'all', label: 'All' }, { value: 'info', label: 'Info' }, { value: 'warning', label: 'Warning' }, { value: 'critical', label: 'Critical' }]} /></div>
        </div>
        {q.isError ? <div className="p-4"><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></div> : !q.data ? <Skeleton className="m-4 h-60" /> : rows.length === 0 ? <EmptyState icon={<ScrollText />} title="No matching events" /> : (
          <ol className="divide-y divide-subtle" aria-label="Events, newest first">
            {rows.map((e) => (
              <li key={e.id} className="grid grid-cols-[120px_minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 text-sm max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-2 max-sm:px-4">
                <time className="tabular text-xs text-fg-muted max-md:col-span-2">{e.at}</time>
                <p className="min-w-0"><span className="font-semibold text-fg">{e.actor}</span> <span className="text-fg-secondary">— {e.action}</span><span className="block truncate text-xs text-fg-muted">Target: {e.target}</span></p>
                <SeverityPill severity={e.severity} />
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
