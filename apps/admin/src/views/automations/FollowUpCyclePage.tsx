/**
 * Follow-up cycle — the stage-by-stage message plan (adapted from the Sales Admin cycle).
 * Each cycle stage sends Day 1/3/7/15/21; the funnel stage moves leads on; silence after Day 21 closes them.
 * Demo: simulated. Real data: moving, closing and reopening are real (run in the database); no message is sent until phase 3.
 */
import { useState } from 'react';
import { Link, useNavigate } from '@/lib/router';
import type { ColumnDef } from '@tanstack/react-table';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { useLeads, useProjects, useReopenFlow, useRunFlow } from '@/data/queries';
import { FLOW_DAYS, FLOW_STAGES, CLOSE_AFTER_DAYS, flowLabel, flowStep, type FlowStep } from '@/data/flow';
import { STAGES } from '@/data/stages';
import type { FlowRunResult, Lead, LeadFlow } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState, ErrorState, toast } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { FlowBadge, flowNext } from '@/components/domain/FlowBadge';
import { env } from '@/lib/env';
import { actsAsBusinessAdmin, useSession } from '@/store/session';

type Row = Lead & { flow: LeadFlow };
const STEPS: { value: FlowStep | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  ...FLOW_STAGES.flatMap((s) => [
    { value: s.id, label: s.label },
    { value: `${s.id}_fu` as const, label: `${s.label} follow-up` },
  ]),
  { value: 'closed', label: 'Closed' },
];

export function FollowUpCyclePage() {
  const leadsQ = useLeads();
  const projects = useProjects().data ?? [];
  const run = useRunFlow();
  const reopen = useReopenFlow();
  const navigate = useNavigate();
  const real = env.data === 'api';
  // Real data: the check is for admins and managers (the server refuses others too).
  const canRun = useSession((st) => !real || actsAsBusinessAdmin(st) || st.session?.role === 'sales_manager');
  const [now, setNow] = useState(() => new Date());
  const [step, setStep] = useState<FlowStep | 'all'>('all');
  const [last, setLast] = useState<FlowRunResult | null>(null);

  const rows = (leadsQ.data ?? []).filter((l): l is Row => !!l.flow);
  const count = (v: FlowStep | 'all') => (v === 'all' ? rows.length : rows.filter((r) => flowStep(r.flow, now) === v).length);
  const shown = step === 'all' ? rows : rows.filter((r) => flowStep(r.flow, now) === step);
  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? '';
  const stageLabel = (l: Lead) => STAGES.find((s) => s.id === l.stage)!.label;

  const check = () => run.mutate(undefined, {
    onSuccess: (r) => {
      setLast(r); setNow(new Date());
      toast({ tone: 'success', title: r.moved.length + r.closed.length ? `${r.moved.length} moved · ${r.closed.length} closed` : 'Nothing to change', body: real ? 'Nothing is sent yet: messages start with WhatsApp (phase 3)' : 'Simulated · no messages sent' });
    },
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t run the check', body: e.message }),
  });
  const doReopen = (l: Lead) => reopen.mutate(l.id, {
    onSuccess: (x) => { setNow(new Date()); toast({ tone: 'success', title: 'Follow-ups reopened', body: `${x.customerName} · ${flowLabel(x.flow!.stage)} Day 1 next${real ? ' · not sent yet' : ''}` }); },
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t reopen', body: e.message }),
  });

  const columns: ColumnDef<Row, unknown>[] = [
    { id: 'lead', header: 'Lead', accessorKey: 'customerName', cell: ({ row: { original: l } }) => (
      <span><span className="block font-semibold text-fg">{l.customerName}</span><span className="block text-xs text-fg-muted">{projectName(l.projectId)} · {stageLabel(l)}</span></span>) },
    { id: 'cycle', header: 'Cycle', accessorFn: (l) => flowStep(l.flow, now), cell: ({ row: { original: l } }) => <FlowBadge flow={l.flow} now={now} /> },
    { id: 'next', header: 'Next', enableSorting: false, cell: ({ row: { original: l } }) => <span className="text-fg-secondary">{flowNext(l.flow, now)}</span> },
    { id: 'act', header: () => <span className="sr-only">Actions</span>, enableSorting: false, cell: ({ row: { original: l } }) => l.flow.closedAt
      ? <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); doReopen(l); }} disabled={reopen.isPending} aria-label={`Reopen follow-ups for ${l.customerName}`}><RotateCcw />Reopen</Button> : null },
  ];

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Follow-up cycle"
        description={<>Five messages per stage — Day 1, 3, 7, 15 and 21. A reply or a booking moves a lead on; silence after Day 21 closes it. <SimulatedBadge label="Simulated · nothing is sent" />
          {real && <span className="mt-1 block text-fg-muted">This tracks where each lead is. Messages are not sent yet: they start once WhatsApp is connected.</span>}</>}
        actions={canRun && <Button onClick={check} disabled={run.isPending}><RefreshCw />{run.isPending ? 'Checking…' : real ? 'Check bookings and stages now' : 'Check replies and bookings now'}</Button>} />

      <section aria-labelledby="cycle-plan" className="flex flex-col gap-3">
        <h2 id="cycle-plan" className="text-base font-semibold text-fg">The plan</h2>
        <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-1">
          {FLOW_STAGES.map((s, i) => (
            <Card key={s.id}>
              <CardHeader as="h3" title={`${i + 1}. ${s.label}`} description={s.who} />
              <CardBody>
                <ol className="flex flex-col gap-2 text-sm">
                  {FLOW_DAYS.map((d) => (
                    <li key={d} className="flex gap-3"><span className="tabular w-12 shrink-0 font-semibold text-fg">Day {d}</span><span className="text-fg-secondary">{s.days[d]}</span></li>
                  ))}
                </ol>
                <p className="mt-3 border-t border-subtle pt-3 text-xs text-fg-muted">
                  {s.id === 'conversion' ? 'Never closed: after Day 21 the lead is handed over to a person.'
                    : `After Day 21 with no reply, the lead closes ${CLOSE_AFTER_DAYS} days later (it can be reopened).`}
                </p>
              </CardBody>
            </Card>
          ))}
        </div>
        <p className="text-xs text-fg-muted">Day 1 of a new stage {real ? 'is due' : 'goes out'} at 09:00 India time; the old stage’s remaining messages are dropped.</p>
      </section>

      {last && (last.moved.length + last.closed.length > 0) && (
        <Card>
          <CardHeader title="Last check" description="What the check just changed" />
          <CardBody>
            <ul className="flex flex-col gap-1.5 text-sm">
              {last.moved.map((m) => <li key={m.id}><Link to={`/leads/${m.id}`} className="font-semibold text-fg hover:underline">{m.name}</Link> <span className="text-fg-secondary">moved to {flowLabel(m.to)} · {m.reason}</span></li>)}
              {last.closed.map((c) => <li key={c.id}><Link to={`/leads/${c.id}`} className="font-semibold text-fg hover:underline">{c.name}</Link> <span className="text-fg-secondary">closed · {c.reason}</span></li>)}
            </ul>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Leads in the cycle" description={`A stage’s follow-up step holds leads whose Day 1 is already ${real ? "due" : "out"}.`} />
        <div className="px-4 pb-3">
          <Segmented label="Cycle step" value={step} onChange={setStep}
            options={STEPS.map((s) => ({ value: s.value, label: <>{s.label} <span className="tabular text-fg-muted">{count(s.value)}</span></> }))} />
        </div>
        {leadsQ.isError ? <div className="p-4"><ErrorState body={leadsQ.error.message} onRetry={() => leadsQ.refetch()} /></div> : (
          <DataTable data={shown} loading={leadsQ.isPending} columns={columns} caption="Leads in the follow-up cycle" getRowId={(l) => l.id} pageSize={10} onRowClick={(l) => navigate(`/leads/${l.id}`)}
            empty={<EmptyState title="No leads at this step" body="Pick another step above." />}
            renderCard={(l) => (
              <span className="block">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-fg">{l.customerName}</span>
                  <FlowBadge flow={l.flow} now={now} />
                </span>
                <span className="mt-1 block text-xs text-fg-muted">{projectName(l.projectId)} · {stageLabel(l)}</span>
                <span className="mt-1 block text-sm text-fg-secondary">{flowNext(l.flow, now)}</span>
                {l.flow.closedAt && <span className="mt-1 block text-xs text-fg-muted">Open the lead to reopen its follow-ups.</span>}
              </span>
            )} />
        )}
      </Card>
    </div>
  );
}
