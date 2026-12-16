/**
 * System health for one business: each service, the numbers that show it working, and recent incidents. Simulated in the demo;
 * in real data the checks are the ones the FMS can make today (lead sources, Crocodial, invites, AI calling setup).
 */
import { CircleAlert, CircleCheck, CircleDashed, CircleX, MessageSquareX, Repeat, ShieldX } from 'lucide-react';
import { Bot, Send, UserPlus } from '@/components/ui/icons';
import { useSystemHealth } from '@/data/queries';
import type { ServiceHealth } from '@/data/types';
import { formatCount } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { SeverityPill } from '@/components/domain/PlatformPills';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { env } from '@/lib/env';

const STATUS: Record<ServiceHealth['status'], { label: string; tone: 'success' | 'warning' | 'error' | 'neutral'; Icon: typeof CircleCheck }> = {
  operational: { label: 'Working', tone: 'success', Icon: CircleCheck },
  degraded: { label: 'Needs a look', tone: 'warning', Icon: CircleAlert },
  down: { label: 'Not working', tone: 'error', Icon: CircleX },
  off: { label: 'Not set up', tone: 'neutral', Icon: CircleDashed },
};

export function SystemHealthPage() {
  const q = useSystemHealth();
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  const h = q.data;
  const problems = h?.services.filter((s) => s.status === 'degraded' || s.status === 'down') ?? [];
  const checked = h?.services.filter((s) => s.status !== 'off') ?? [];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="System health" description={<>Is everything that brings in and follows up leads working?{env.data !== 'api' && <> <SimulatedBadge label="Simulated checks" /></>}</>} />
      {!h ? <Skeleton className="h-96" /> : <>
        <p role="status" className={problems.length ? 'rounded-md border border-warning-border bg-warning-subtle px-4 py-3 text-sm font-medium text-warning' : 'rounded-md bg-success-subtle px-4 py-3 text-sm font-medium text-success'}>
          {problems.length ? `${problems.length} of ${checked.length} services need attention: ${problems.map((p) => p.name).join(', ')}.` : 'Everything that is set up is working.'}
        </p>
        {h.captures && (
          <section className="grid grid-cols-3 gap-4 max-lg:grid-cols-1 max-sm:gap-3" aria-label="Lead capture numbers">
            <MetricCard icon={<UserPlus />} tone="success" label="New leads captured, 24 h" value={formatCount(h.captures.created24h)} hint="through your capture addresses" />
            <MetricCard icon={<Repeat />} tone="info" label="Repeat enquiries, 24 h" value={formatCount(h.captures.duplicates24h)} hint="added to the existing lead" />
            <MetricCard icon={<ShieldX />} tone="error" label="Enquiries refused, 24 h" value={formatCount(h.captures.problems24h)} hint="wrong key or unreadable details" />
          </section>
        )}
        {h.messages && h.aiMinutes && <section className="grid grid-cols-3 gap-4 max-lg:grid-cols-1 max-sm:gap-3" aria-label="Delivery numbers">
          <MetricCard icon={<Send />} tone="success" label="Messages delivered, 24 h" value={formatCount(h.messages.delivered24h)} hint={`${h.messages.pending} waiting to send`} />
          <MetricCard icon={<MessageSquareX />} tone="error" label="Messages failed, 24 h" value={formatCount(h.messages.failed24h)} hint={`${((h.messages.failed24h / (h.messages.delivered24h + h.messages.failed24h)) * 100).toFixed(1)}% of attempts`} />
          <MetricCard icon={<Bot />} tone="ai" ring={{ value: (h.aiMinutes.used / h.aiMinutes.limit) * 100, label: "AI minutes used" }} label="AI calling minutes this month" value={`${formatCount(h.aiMinutes.used)} / ${formatCount(h.aiMinutes.limit)}`}
            hint={<span className="flex w-full items-center gap-2"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden><span className="block h-full rounded-full bg-accent" style={{ width: `${(h.aiMinutes.used / h.aiMinutes.limit) * 100}%` }} /></span>{Math.round((h.aiMinutes.used / h.aiMinutes.limit) * 100)}%</span>} />
        </section>}
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start gap-5 max-lg:grid-cols-1">
          <Card>
            <CardHeader title="Services" />
            <ul className="flex flex-col divide-y divide-subtle px-5 pb-2 max-sm:px-4">
              {h.services.map((s) => { const S = STATUS[s.status]; return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold text-fg">{s.name} <span className="font-normal text-fg-muted">· {s.kind}</span></p>
                    <p className="text-sm text-fg-secondary">{s.detail}</p>
                  </div>
                  <span className="text-xs text-fg-muted">checked {s.lastCheck}</span>
                  <Badge tone={S.tone}><S.Icon aria-hidden />{S.label}</Badge>
                </li>
              ); })}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Recent incidents" />
            <CardBody className="pt-3">
              {h.incidents.length === 0 ? <EmptyState icon={<CircleCheck />} title="No incidents" body="Nothing went wrong in the last 7 days." /> : <ol className="flex flex-col gap-3">
                {h.incidents.map((i) => (
                  <li key={i.id} className="flex flex-col gap-1 rounded-md border border-subtle p-3">
                    <div className="flex flex-wrap items-center gap-2"><SeverityPill severity={i.severity} /><Badge tone={i.resolved ? 'neutral' : 'outline'}>{i.resolved ? 'Resolved' : 'Open'}</Badge></div>
                    <p className="text-sm font-medium text-fg">{i.title}</p>
                    <p className="text-xs text-fg-muted">{i.at}</p>
                  </li>
                ))}
              </ol>}
            </CardBody>
          </Card>
        </div>
      </>}
    </div>
  );
}
