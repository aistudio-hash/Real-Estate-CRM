/**
 * Follow-up cycle — the stage-by-stage message plan (adapted from the Sales Admin cycle).
 * Each cycle stage sends Day 1/3/7/15/21; the funnel stage moves leads on; silence after Day 21 closes them.
 * Demo: simulated. Real data: the database moves, closes and sends every minute (flow_tick); demo speed makes a day a minute.
 */
import { useState } from 'react';
import { Link, useNavigate } from '@/lib/router';
import type { ColumnDef } from '@tanstack/react-table';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { useFlowSpeed, useLeads, useProjects, useReopenFlow, useRunFlow, useSetFlowSpeed } from '@/data/queries';
import { FLOW_DAYS, FLOW_STAGES, CLOSE_AFTER_DAYS, flowLabel, flowStep, type FlowStep } from '@/data/flow';
import { STAGES } from '@/data/stages';
import type { FlowRunResult, Lead, LeadFlow } from '@/data/types';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { ToggleRow } from '@/components/ui/form';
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
  const isAdmin = useSession((st) => real && actsAsBusinessAdmin(st));
  const speedQ = useFlowSpeed(real && canRun);
  const setSpeed = useSetFlowSpeed();
  const demoSpeed = !!speedQ.data?.demoSpeed;
  const [now, setNow] = useState(() => new Date());
  const [step, setStep] = useState<FlowStep | 'all'>('all');
  const [phase, setPhase] = useState(0);
  const plan = FLOW_STAGES[phase];
  const [last, setLast] = useState<FlowRunResult | null>(null);

  const rows = (leadsQ.data ?? []).filter((l): l is Row => !!l.flow);
  const count = (v: FlowStep | 'all') => (v === 'all' ? rows.length : rows.filter((r) => flowStep(r.flow, now) === v).length);
  const shown = step === 'all' ? rows : rows.filter((r) => flowStep(r.flow, now) === step);
  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? '';
  const stageLabel = (l: Lead) => STAGES.find((s) => s.id === l.stage)!.label;

  const check = () => run.mutate(undefined, {
    onSuccess: (r) => {
      setLast(r); setNow(new Date());
      toast({ tone: 'success', title: r.moved.length + r.closed.length ? `${r.moved.length} moved · ${r.closed.length} closed` : 'Nothing to change', body: real ? 'Each day’s message goes out by itself, through the sending mode' : 'Simulated · no messages sent' });
    },
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t run the check', body: e.message }),
  });
  const doReopen = (l: Lead) => reopen.mutate(l.id, {
    onSuccess: (x) => { setNow(new Date()); toast({ tone: 'success', title: 'Follow-ups reopened', body: `${x.customerName} · ${flowLabel(x.flow!.stage)} Day 1 next` }); },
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
    <div className="fms-page">
      <PageHeader title="Follow-up cycle"
        description={real ? 'Live · each day’s message goes out on WhatsApp and e-mail through the sending mode. Checked every minute.' : <SimulatedBadge label="Simulated · nothing is sent" />}
        actions={canRun && <Button onClick={check} disabled={run.isPending}><RefreshCw />{run.isPending ? 'Checking…' : real ? 'Check bookings and stages now' : 'Check replies and bookings now'}</Button>} />

      <section aria-labelledby="cycle-plan" className="flex flex-col gap-3">
        <h2 id="cycle-plan" className="text-md font-semibold">Follow-up schedule</h2>
        <div className="grid grid-cols-3 divide-x divide-default border-y border-default">
          {FLOW_STAGES.map((s, i) => (
            <button key={s.id} type="button" aria-pressed={phase === i} onClick={() => setPhase(i)}
              className="min-w-0 border-b-2 border-transparent p-4 text-left hover:bg-hover aria-pressed:border-accent aria-pressed:bg-selected max-sm:px-1">
              <span className="ledger block text-xs text-fg-secondary">0{i + 1}</span>
              <span className="block font-semibold max-sm:text-xs">{s.label}</span>
              <span className="mt-1 block text-sm text-fg-secondary max-md:hidden">{s.who}</span>
            </button>
          ))}
        </div>
        <div aria-live="polite">
          <p className="mb-3 text-sm text-fg-secondary md:hidden">{plan.who}</p>
          <ol className="grid gap-2 sm:grid-cols-5">
            {FLOW_DAYS.map(d => <li key={d} className="flex gap-2 bg-page p-3 text-sm sm:flex-col">
              <span className="w-14 shrink-0 font-semibold text-accent-subtle-fg">Day {d}</span>
              <span>{plan.days[d]}</span>
            </li>)}
          </ol>
          <p className="mt-3 text-sm text-fg-secondary">
            {plan.id === 'conversion' ? 'After Day 21 a person takes over. The lead stays open.'
              : `A stage change cancels remaining steps. A silent lead closes ${CLOSE_AFTER_DAYS} days after Day 21 and can be reopened.`}
          </p>
          <p className="mt-1 text-xs text-fg-muted">{demoSpeed
            ? 'Demo speed is on: one day is one minute, and Day 1 starts a minute after a lead is added. The dates below still count real days.'
            : 'Day 1 starts at 09:00 India time.'} Changing this preview does not move leads.</p>
        </div>
      </section>

      {isAdmin && speedQ.data && (
        <Card>
          <CardBody>
            <ToggleRow id="flow-demo-speed" label="Demo speed" checked={demoSpeed}
              hint="For pitches: one cycle day becomes one minute, so the whole cycle plays out in about 20 minutes. Applies to leads added or moved after you switch it. Turn it off after the demo."
              onChange={(on) => setSpeed.mutate(on, {
                onSuccess: () => toast({ tone: 'success', title: on ? 'Demo speed on' : 'Demo speed off', body: on ? 'One day is now one minute for new leads' : 'Back to one message a day at 09:00' }),
                onError: (e) => toast({ tone: 'error', title: 'Couldn’t change the speed', body: e.message }),
              })} />
          </CardBody>
        </Card>
      )}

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
                  <span className="min-w-0 font-semibold text-fg [overflow-wrap:anywhere]">{l.customerName}</span>
                  <span className="shrink-0"><FlowBadge flow={l.flow} now={now} /></span>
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
