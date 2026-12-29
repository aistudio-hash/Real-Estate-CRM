/**
 * Reports: funnel conversion step by step, leads and bookings over time, source quality and cost, and the team.
 * Demo: made-up data. Real data: counted by the server (an executive sees their own leads); booking value, ad spend and
 * first-reply time show as unknown until they exist. The CSV export is built in the browser; nothing leaves it.
 */
import { useState } from 'react';
import { Link } from '@/lib/router';
import { Download } from 'lucide-react';
import { IndianRupee, KeyRound, Megaphone, UsersRound } from '@/components/ui/icons';
import { useCallReport, useReport } from '@/data/queries';
import { stepConversion, toCSV } from '@/data/reports';
import type { ReportData, ReportRange } from '@/data/types';
import { formatCount, formatINR } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { TrendChart } from '@/components/domain/TrendChart';
import { CompareBars, Donut } from '@/components/ui/viz';
import { env } from '@/lib/env';
import { useSession } from '@/store/session';

const real = env.data === 'api';

const RANGES: { value: ReportRange; label: string }[] = [{ value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }, { value: '12m', label: 'Last 12 months' }];

function download(name: string, csv: string) {
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })); // BOM so Excel reads ₹ correctly
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  a.click(); URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const [range, setRange] = useState<ReportRange>('30d');
  const q = useReport(range);
  const own = useSession((st) => real && st.session?.role === 'sales_executive');
  return (
    <div className="fms-page">
      <PageHeader title="Reports" description={`Where leads come from, where they drop off, and who turns them into bookings.${!real ? ' Demo data.' : own ? ' Your own leads.' : ''}`}
        actions={<Segmented label="Period" value={range} onChange={setRange} options={RANGES} />} />
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !q.data ? <Skeleton className="h-96" /> : <Report r={q.data} />}
      {real && <StaffCalls />}
    </div>
  );
}

function Report({ r }: { r: ReportData }) {
  const steps = stepConversion(r.funnel);
  const spend = r.sources.reduce((a, s) => a + (s.spend ?? 0), 0);
  const paidBookings = r.sources.filter((s) => s.spend).reduce((a, s) => a + s.bookings, 0);
  const label = RANGES.find((x) => x.value === r.range)!.label.toLowerCase();
  const share = (n: number, of: number) => (of ? n / of : 0);
  const exportSources = () => download(`sources-${r.range}.csv`, toCSV(r.sources.map((s) => ({ Source: s.name, Leads: s.leads, 'Qualified %': s.qualifiedPct, Bookings: s.bookings, 'Spend (INR)': s.spend ?? '' }))));
  return (
    <>
      <section className="metric-strip" aria-label="Headline numbers">
        <MetricCard icon={<UsersRound />} tone="info" spark={{ data: r.trend.map((t) => t.leads), label: `Leads per period, ${label}` }} label="Leads" value={formatCount(r.funnel.acquisition)} hint={label} />
        <MetricCard icon={<KeyRound />} tone="warning" spark={{ data: r.trend.map((t) => t.bookings), label: `Bookings per period, ${label}` }} label="Bookings" value={formatCount(r.funnel.booking)} hint={`${(share(r.funnel.booking, r.funnel.acquisition) * 100).toFixed(2)}% of ${real ? 'leads added in this period' : 'leads'}`} />
        <MetricCard icon={<IndianRupee />} tone="success" label="Booking value" value={r.bookingValue === null ? '—' : formatINR(r.bookingValue)} hint={r.bookingValue === null ? 'Book flats on a project’s page' : undefined} />
        <MetricCard icon={<Megaphone />} label="Ad spend per booking" value={paidBookings ? formatINR(Math.round(spend / paidBookings)) : '—'} hint={real && !spend ? 'Needs ad spend from the ad accounts' : 'paid sources only'} />
      </section>

      <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,4fr)] gap-5 max-lg:grid-cols-1">
        <Card>
          <CardHeader title="Where leads drop off" description="Each step as a share of the step before it" />
          <CardBody>
            {/* Each lead counted once, at the last step it reached, so the slices add up to all leads. */}
            <Donut pie label="Where leads stopped" size={170} data={steps.map((s, i) => ({ label: i === steps.length - 1 ? s.label : `Stopped at ${s.label.toLowerCase()}`, value: Math.max(0, s.count - (steps[i + 1]?.count ?? 0)) }))} />
            <ol className="mt-5 flex flex-col gap-3 border-t border-subtle pt-4">
              {steps.map((s) => (
                <li key={s.stage} className="grid grid-cols-[110px_minmax(0,1fr)_64px] items-center gap-3 text-sm max-sm:grid-cols-[90px_minmax(0,1fr)_56px]">
                  <span className="font-medium text-fg">{s.label}</span>
                  <span className="flex items-center gap-2">
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-sunken" aria-hidden><span className="block h-full origin-left rounded-full bg-[var(--fms-chart-1)] motion-safe:animate-[fms-bar_800ms_var(--fms-ease-out)_150ms_backwards]" style={{ width: `${share(s.count, r.funnel.acquisition) * 100}%`, minWidth: 4 }} /></span>
                    <span className="tabular w-14 text-right text-fg-secondary">{formatCount(s.count)}</span>
                  </span>
                  <span className="tabular text-right font-semibold text-fg">{s.pct}%</span>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Leads over time" description={label} />
          <CardBody><TrendChart label={`Leads per period, ${label}`} data={r.trend} xKey="label" series={[{ key: 'leads', label: 'Leads', color: 'var(--fms-chart-1)' }]} /></CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Lead sources" description="Select a source to see its leads across all dates." action={<Button size="sm" variant="secondary" onClick={exportSources}><Download />Export CSV</Button>} />
        {r.sources.length > 0 && <CardBody className="pb-0 pt-4"><Donut label={`Leads by source, ${label}`} size={150} data={(() => {
          // Six largest sources by name; the rest are summed as "Other" so the ring stays readable.
          const sorted = [...r.sources].sort((a, b) => b.leads - a.leads);
          const top = sorted.slice(0, 6).map((x) => ({ label: x.name as string, value: x.leads }));
          const rest = sorted.slice(6).reduce((a, x) => a + x.leads, 0);
          return rest ? [...top, { label: 'Other', value: rest }] : top;
        })()} /></CardBody>}
        <CardBody className="overflow-x-auto pt-3" tabIndex={0} role="region" aria-label="Lead sources table, scrolls horizontally">
          <Table sourceLinks caption="Lead sources" head={['Source', 'Leads', 'Qualified', 'Bookings', 'Spend', 'Per booking']}
            rows={r.sources.map((s) => [s.name, formatCount(s.leads), `${s.qualifiedPct}%`, formatCount(s.bookings), s.spend ? formatINR(s.spend) : real ? '—' : 'Free', s.spend && s.bookings ? formatINR(Math.round(s.spend / s.bookings)) : '—'])} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Team" description={real ? 'Leads added in this period, their visits and bookings · first reply appears once messages are recorded' : 'First reply = median minutes from a new lead to its first human reply'} />
        {r.team.length > 0 && <CardBody className="pb-0 pt-4"><CompareBars label={`Team comparison, ${label}`} series={['Leads', 'Site visits', 'Bookings']} rows={r.team.map((t) => ({ label: t.name, values: [t.leads, t.visits, t.bookings] }))} /></CardBody>}
        <CardBody className="overflow-x-auto pt-3" tabIndex={0} role="region" aria-label="Team table, scrolls horizontally">
          <Table caption="Team performance" head={['Person', 'Leads', 'Site visits', 'Bookings', 'Visit → booking', 'First reply']}
            rows={r.team.map((t) => [t.name, formatCount(t.leads), formatCount(t.visits), formatCount(t.bookings), t.visits ? `${Math.round(share(t.bookings, t.visits) * 100)}%` : '—', t.firstReplyMins === null ? '—' : `${t.firstReplyMins} min`])} />
        </CardBody>
      </Card>
    </>
  );
}

const CALL_DAYS: { value: '1' | '7' | '30'; label: string }[] = [{ value: '1', label: 'Today' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }];
const talk = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)} min`);

/** Real data: staff calls from Crocodial. Hidden until Crocodial is connected and has staff. */
function StaffCalls() {
  const [days, setDays] = useState<'1' | '7' | '30'>('1');
  const q = useCallReport(Number(days) as 1 | 7 | 30);
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  if (!q.data?.length) return null;
  return (
    <Card>
      <CardHeader title="Staff calls" description="From Crocodial. Not called yet = their open leads with no Crocodial call so far."
        action={<Segmented label="Calls period" value={days} onChange={setDays} options={CALL_DAYS} />} />
      <CardBody className="overflow-x-auto pt-3" tabIndex={0} role="region" aria-label="Staff calls table, scrolls horizontally">
        <Table caption="Staff calls" head={['Person', 'Calls', 'Connected', 'Talk time', 'Leads called', 'Not called yet']}
          rows={q.data.map((s) => [s.matched ? s.name : `${s.name} (not matched)`, formatCount(s.calls), formatCount(s.connected), talk(s.talkSeconds),
            formatCount(s.leadsCalled), s.notCalled === null ? '—' : formatCount(s.notCalled)])} />
      </CardBody>
    </Card>
  );
}

function Table({ caption, head, rows, sourceLinks }: { sourceLinks?: boolean; caption: string; head: string[]; rows: string[][] }) {
  return (
    <table className="w-full min-w-[560px] text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead><tr className="border-b border-default text-left text-xs text-fg-muted">{head.map((h, i) => <th key={h} scope="col" className={i ? 'py-2 pr-4 text-right font-semibold' : 'py-2 pr-4 font-semibold'}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((row) => (
        <tr key={row[0]} className="border-b border-subtle last:border-0">
          {row.map((c, i) => i === 0 ? <th key={i} scope="row" className="py-3 pr-4 text-left font-semibold text-fg">{sourceLinks ? <Link className="text-accent-subtle-fg underline underline-offset-4" to={`/leads?source=${encodeURIComponent(c)}`}>{c}</Link> : c}</th> : <td key={i} className="tabular py-3 pr-4 text-right text-fg-secondary">{c}</td>)}
        </tr>
      ))}</tbody>
    </table>
  );
}
