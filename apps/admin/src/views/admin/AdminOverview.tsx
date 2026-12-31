import { Link } from '@/lib/router';
import { ArrowUpRight } from 'lucide-react';
import { Activity, Bot, Building2, Plug, PlugZap, UserPlus, Users } from '@/components/ui/icons';
import { env } from '@/lib/env';
import { amuwaAccess, useSession } from '@/store/session';
import { useAccounts, useAudit, useBusinesses, useIntegrations, usePlatformStats } from '@/data/queries';
import { formatCount } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { MetricCard } from '@/components/ui/metric-card';
import { buttonVariants } from '@/components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { HealthPill, SeverityPill } from '@/components/domain/PlatformPills';
import { TrendChart } from '@/components/domain/TrendChart';
import { isConnected } from '@/data/connected';
import { BalancePill, rupees } from './ClientBilling';


export function AdminOverview() {
  const stats = usePlatformStats();
  const businesses = useBusinesses();
  const full = useSession(amuwaAccess) === 'full'; // the log and the integrations are not for the other levels
  const audit = useAudit(full);
  const accounts = useAccounts();
  const integrations = useIntegrations();

  if (stats.isError) return <ErrorState body={stats.error.message} onRetry={() => stats.refetch()} />;
  const s = stats.data;
  // Real-data mode: AI minutes, the monthly trend and system status have no backend yet, so they say so instead of showing numbers.
  const real = env.data === 'api';
  const later = (what: string) => <EmptyState icon={<PlugZap />} title={`${what}: not connected yet`} className="py-8" />;
  const attention = (businesses.data ?? []).filter((b) => b.health !== 'healthy');
  const late = (accounts.data ?? []).filter((a) => a.balance.overdue).sort((a, b) => b.balance.daysLate - a.balance.daysLate);
  const quotaPct = s ? Math.round((s.aiMinutes / s.aiMinutesQuota) * 100) : 0;

  return (
    <div className="fms-page">
      <PageHeader title="Amuwa overview" description="All clients at a glance" actions={<SimulatedBadge label="Demo data" />} />

      <section aria-label="Platform numbers" className="metric-strip">
        {!s ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[118px] rounded-lg" />) : <>
          <MetricCard icon={<Building2 />} label="Active businesses" value={s.activeBusinesses} hint={`${s.suspendedBusinesses} with access stopped`} />
          <MetricCard icon={<Users />} tone="info" label="Users" value={formatCount(s.users)} hint="across all businesses" />
          <MetricCard icon={<UserPlus />} tone="success" spark={s.leadsTrend.length > 1 ? { data: s.leadsTrend.map((t) => t.leads), label: "Leads per month" } : undefined} label="Leads this month" value={formatCount(s.leadsThisMonth)} delta={real ? undefined : { text: `${s.leadsDeltaPct}%` }} hint={real ? 'all businesses' : 'vs November'} />
          {real ? <MetricCard icon={<Bot />} tone="ai" label="AI call minutes" value="—" hint="Not connected yet" /> : <MetricCard icon={<Bot />} tone="ai" label="AI call minutes" value={formatCount(s.aiMinutes)} hint={
            <span className="flex w-full items-center gap-2">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunken" role="meter" aria-valuenow={quotaPct} aria-valuemin={0} aria-valuemax={100} aria-label="AI minutes quota used">
                <span className="block h-full rounded-full bg-ai" style={{ width: `${quotaPct}%` }} />
              </span>{quotaPct}% of {formatCount(s.aiMinutesQuota)}
            </span>} />}
        </>}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(300px,380px)] items-start gap-6 max-lg:grid-cols-1 max-sm:gap-4">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Business performance" description="Monthly leads by business" />
            <CardBody>
              {businesses.isError ? <ErrorState body={businesses.error.message} onRetry={() => businesses.refetch()} /> : !businesses.data ? <Skeleton className="h-40" /> : !businesses.data.length ? <EmptyState title="No businesses yet" /> : (
                <ul className="divide-y divide-default">
                  {[...businesses.data].sort((a, b) => b.leadsThisMonth - a.leadsThisMonth).map(b => (
                    <li key={b.id}>
                      <Link to={`/admin/businesses/${b.id}`} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-3 hover:bg-hover">
                        <span><span className="block text-sm font-semibold">{b.name}</span><span className="text-xs text-fg-muted">{b.city} · {b.users} users</span></span>
                        <span className="tabular font-semibold">{formatCount(b.leadsThisMonth)} <span className="text-xs font-normal text-fg-muted">leads</span></span>
                        <ArrowUpRight aria-hidden className="size-4 text-accent"/>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          {!real && <Card>
          <CardHeader title="Leads across all businesses" description="Last 6 months · qualified = passed AI or human qualification" />
          <CardBody>{s ? <TrendChart label="Leads per month across all businesses" data={s.leadsTrend} xKey="month" series={[{ key: 'leads', label: 'Leads', color: 'var(--fms-chart-1)' }, { key: 'qualified', label: 'Qualified', color: 'var(--fms-chart-2)' }]} /> : <Skeleton className="h-72" />}</CardBody>
          </Card>}
        </div>
        <div className="min-w-0 space-y-5 max-lg:order-first">
        {isConnected('billing') && <Card>
          <CardHeader title="Late payments" description={accounts.data ? `${rupees(late.reduce((n, a) => n + a.balance.overdue, 0))} from ${late.length} client${late.length === 1 ? '' : 's'}` : 'Loading…'}
            action={<Link to="/admin/billing" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>All<ArrowUpRight /></Link>} />
          <CardBody className="pt-3">
            {accounts.isError ? <ErrorState body={accounts.error.message} onRetry={() => accounts.refetch()} /> : !accounts.data ? <Skeleton className="h-28" /> : !late.length ? <EmptyState title="Nobody is late" className="py-6" /> : (
              <ul className="flex flex-col gap-2">
                {late.slice(0, 5).map((a) => (
                  <li key={a.businessId}>
                    <Link to={`/admin/businesses/${a.businessId}?tab=billing`} className="flex items-start gap-3 rounded-md border border-subtle p-3 hover:bg-hover">
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-fg">{businesses.data?.find((b) => b.id === a.businessId)?.name ?? '…'}</span><span className="tabular block text-xs text-fg-muted">{rupees(a.balance.overdue)}</span></span>
                      <BalancePill balance={a.balance} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>}
        <Card>
          <CardHeader title="Businesses needing attention" description={businesses.data ? `${attention.length} of ${businesses.data.length}` : 'Loading…'}
            action={<Link to="/admin/businesses" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>All<ArrowUpRight /></Link>} />
          <CardBody className="pt-3">
            {businesses.isError ? <ErrorState body={businesses.error.message} onRetry={() => businesses.refetch()} /> : !businesses.data ? <Skeleton className="h-48" /> : !attention.length ? <EmptyState title="No issues reported" /> : (
              <ul className="flex flex-col gap-2">
                {attention.map((b) => (
                  <li key={b.id}>
                    <Link to={`/admin/businesses/${b.id}`} className="flex items-start gap-3 rounded-md border border-subtle p-3 hover:bg-hover">
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-fg">{b.name}</span><span className="block text-xs text-fg-muted">{b.healthNote}</span></span>
                      <HealthPill health={b.health} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        </div>
      </div>

      {full && <div className="grid grid-cols-2 items-start gap-6 max-lg:grid-cols-1 max-sm:gap-4">
        <Card>
          <CardHeader title="Recent activity" action={<Link to="/admin/audit" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Audit log<ArrowUpRight /></Link>} />
          <CardBody className="pt-3">
            {!audit.data ? <Skeleton className="h-48" /> : (
              <ul className="divide-y divide-subtle">
                {audit.data.slice(0, 5).map((e) => (
                  <li key={e.id} className="flex items-start gap-3 py-2.5">
                    <Activity className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
                    <span className="min-w-0 flex-1 text-sm"><span className="font-semibold text-fg">{e.actor}</span> <span className="text-fg-secondary">— {e.action}</span><span className="block truncate text-fg-secondary">{e.target}</span><span className="block text-xs text-fg-muted">{e.at}</span></span>
                    {e.severity !== 'info' && <SeverityPill severity={e.severity} />}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="System status" description={s && !real ? `${s.uptimePct}% uptime this month` : undefined} action={<Link to="/admin/integrations" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>Integrations<ArrowUpRight /></Link>} />
          <CardBody className="pt-3">
            {real ? later('Integrations') : !integrations.data ? <Skeleton className="h-48" /> : (
              <ul className="divide-y divide-subtle">
                {integrations.data.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <Plug className="size-4 shrink-0 text-fg-muted" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-medium text-fg">{i.name}</span>
                    <span className="text-xs text-fg-muted max-sm:hidden">{i.lastSync ?? '—'}</span>
                    {i.status === 'simulated' ? <SimulatedBadge /> : <span className="text-xs font-semibold text-fg-secondary">Not configured</span>}
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>}
    </div>
  );
}
