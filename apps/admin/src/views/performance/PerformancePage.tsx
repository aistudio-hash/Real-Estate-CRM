/**
 * Performance: how each person is working their leads (today, 7 or 30 days) and which leads have clearly been neglected.
 * No score, ranking or colours on purpose (docs/designs/sales_performance.md): plain counts against each person's own
 * open leads, and flags on leads rather than people. Counted in the database; an executive sees their own row and leads.
 */
import { useState, type ReactNode } from 'react';
import { Link } from '@/lib/router';
import { usePerformance } from '@/data/queries';
import type { AttentionLead, PerformanceReport } from '@/data/repositories';
import { STAGES } from '@/data/stages';
import { formatCount } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { CompareBars, ProgressRing } from '@/components/ui/viz';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { env } from '@/lib/env';
import { useSession } from '@/store/session';

const real = env.data === 'api';
const DAYS: { value: '1' | '7' | '30'; label: string }[] = [{ value: '1', label: 'Today' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }];
const stageLabel = (id: string) => STAGES.find((s) => s.id === id)?.label ?? id;

export function PerformancePage() {
  const [days, setDays] = useState<'1' | '7' | '30'>('7');
  const q = usePerformance(Number(days) as 1 | 7 | 30);
  const own = useSession((st) => st.session?.role === 'sales_executive');
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Performance"
        description={`How each person is working their leads. Counts calls through Crocodial and notes and messages recorded in the FMS; calls from personal phones aren't seen.${!real ? ' Demo data.' : own ? ' Your own leads.' : ''}`}
        actions={<Segmented label="Period" value={days} onChange={setDays} options={DAYS} />} />
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-96" /> : <Report r={q.data} />}
    </div>
  );
}

function Report({ r }: { r: PerformanceReport }) {
  return (
    <>
      {r.rows.length > 0 && (
        <Card className="fms-enter">
          <CardHeader title="At a glance" description="Ring = share of their open leads followed up. Bars compare people on each measure." />
          <CardBody className="flex flex-col gap-6 pt-4">
            <ul className="fms-stagger flex flex-wrap gap-x-6 gap-y-4" aria-label="Follow-up coverage by person">
              {r.rows.map((p) => (
                <li key={p.profileId} className="flex items-center gap-3">
                  <ProgressRing value={p.openLeads ? (p.followedUp / p.openLeads) * 100 : 0} label={`${p.name}, open leads followed up`} size={52} />
                  <span className="text-sm"><span className="block font-semibold text-fg">{p.name}</span><span className="text-xs text-fg-muted">{formatCount(p.followedUp)} of {formatCount(p.openLeads)} open</span></span>
                </li>
              ))}
            </ul>
            <CompareBars label="People compared" series={['Connected calls', 'Moved forward', 'Site visits', 'Bookings']}
              rows={r.rows.map((p) => ({ label: p.name, values: [p.connected, p.movedForward, p.visits, p.bookings] }))} />
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title="People" description="Followed up = leads with a connected call, note or message by this person. AI calls don't count." />
        <CardBody className="overflow-x-auto pt-3" tabIndex={0} role="region" aria-label="People table, scrolls horizontally">
          {r.rows.length ? (
            <Table caption="How each person worked their leads"
              head={['Person', 'Followed up', 'New leads', 'Connected calls', 'Call attempts', 'Notes', 'Moved forward', 'Site visits', 'Bookings made']}
              rows={r.rows.map((p) => [p.profileId, p.name, `${formatCount(p.followedUp)} of ${formatCount(p.openLeads)} open`, formatCount(p.newLeads),
                formatCount(p.connected), formatCount(p.attempts), formatCount(p.notes), formatCount(p.movedForward),
                p.aiVisits ? <>{formatCount(p.visits)}<span className="block text-xs text-fg-muted">{formatCount(p.aiVisits)} booked by AI</span></> : formatCount(p.visits),
                formatCount(p.bookings)])} />
          ) : <EmptyState title="No one to show yet" body="Sales executives and managers appear here once they are on the team." />}
        </CardBody>
      </Card>
      {r.unmatched.length > 0 && (
        <Card>
          <CardHeader title="Not matched in Crocodial" description="These callers' calls can't be counted for anyone until they are matched to a team member." />
          <CardBody className="pt-3">
            <ul className="flex flex-col gap-2 text-sm">
              {r.unmatched.map((u) => <li key={u.employeeId}><span className="font-semibold text-fg">{u.name}</span> <span className="text-fg-secondary">· {formatCount(u.calls)} calls, {formatCount(u.connected)} connected</span></li>)}
            </ul>
            <Link to="/sources" className="mt-3 inline-block text-sm text-accent-subtle-fg underline underline-offset-4">Match them in Lead sources</Link>
          </CardBody>
        </Card>
      )}
      <Attention leads={r.attention} />
    </>
  );
}

function Attention({ leads }: { leads: AttentionLead[] }) {
  return (
    <Card>
      <CardHeader title="Needs attention" description="New leads not contacted within 24 hours, and open leads untouched for 7 days (3 in negotiation)." />
      <CardBody className="pt-1">
        {leads.length ? (
          <ul className="divide-y divide-subtle">
            {leads.map((l) => (
              <li key={l.leadId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <Link to={`/leads/${l.leadId}`} className="font-semibold text-fg underline-offset-4 hover:underline">{l.customerName}</Link>
                <span className="text-fg-secondary">{l.ownerName} · {stageLabel(l.stage)} · {l.reason === 'new_not_contacted' ? 'not contacted yet' : `untouched ${l.daysUntouched} days`}</span>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="Nothing slipping" body="No lead has gone untouched past the limits." />}
      </CardBody>
    </Card>
  );
}

/** First item of each row is its key, the second its heading cell. */
function Table({ caption, head, rows }: { caption: string; head: string[]; rows: [string, string, ...ReactNode[]][] }) {
  return (
    <table className="w-full min-w-[760px] text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead><tr className="border-b border-default text-left text-xs text-fg-muted">{head.map((h, i) => <th key={h} scope="col" className={i ? 'py-2 pr-4 text-right font-semibold' : 'py-2 pr-4 font-semibold'}>{h}</th>)}</tr></thead>
      <tbody>{rows.map(([key, name, ...cells]) => (
        <tr key={key} className="border-b border-subtle last:border-0">
          <th scope="row" className="py-3 pr-4 text-left font-semibold text-fg">{name}</th>
          {cells.map((c, i) => <td key={i} className="tabular py-3 pr-4 text-right text-fg-secondary">{c}</td>)}
        </tr>
      ))}</tbody>
    </table>
  );
}
