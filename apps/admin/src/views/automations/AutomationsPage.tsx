/** Automations list: each workflow's trigger, steps, on/off and how many leads it's handling. Simulated — nothing is sent. */
import { Link, useNavigate } from '@/lib/router';
import { Plus } from 'lucide-react';
import { Workflow } from '@/components/ui/icons';
import { useAutomations, useCreateAutomation, useToggleAutomation } from '@/data/queries';
import type { Automation } from '@/data/types';
import { formatCount } from '@/lib/format';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { STEP_META, TRIGGER_LABEL } from './steps';

export function AutomationsPage() {
  const q = useAutomations();
  const create = useCreateAutomation();
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Automations" description={<>Follow-ups that run by themselves: messages, AI calls, assignment. <SimulatedBadge label="Nothing is sent" /></>}
        actions={<Button loading={create.isPending} onClick={() => create.mutate(undefined, { onSuccess: (a) => navigate(`/automations/${a.id}`) })}><Plus />New automation</Button>} />
      {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} />
        : q.isPending ? <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-48" />)}</div>
        : q.data.length === 0 ? <EmptyState icon={<Workflow />} title="No automations yet" />
        : <ul className="grid gap-4 md:grid-cols-2" data-testid="automation-list">{q.data.map((a) => <AutomationCard key={a.id} a={a} />)}</ul>}
    </div>
  );
}

function AutomationCard({ a }: { a: Automation }) {
  const toggle = useToggleAutomation();
  return (
    <li>
      <Card className="flex h-full flex-col gap-4 p-5 max-sm:p-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-fg"><Link to={`/automations/${a.id}`} className="hover:underline">{a.name}</Link></h3>
            <p className="mt-0.5 text-sm text-fg-secondary">{a.description}</p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm text-fg-secondary">
            <span>{a.enabled ? 'On' : 'Off'}</span>
            <Switch checked={a.enabled} aria-label={`${a.name}: ${a.enabled ? 'on' : 'off'}`}
              onCheckedChange={(v) => toggle.mutate({ id: a.id, enabled: v }, {
                onSuccess: () => toast({ tone: 'success', title: v ? 'Automation on' : 'Automation paused', body: a.name }),
                onError: (e) => toast({ tone: 'error', title: 'Couldn’t turn it on', body: e.message }),
              })} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Steps">
          <span className="rounded-full border border-default px-2 py-0.5 font-medium text-fg-secondary">When: {TRIGGER_LABEL[a.trigger].toLowerCase()}</span>
          {a.steps.map((s) => { const M = STEP_META[s.kind]; return <span key={s.id} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium ${M.tone}`}><M.icon className="size-3" aria-hidden />{M.label}</span>; })}
        </div>
        <dl className="mt-auto grid grid-cols-3 gap-2 border-t border-subtle pt-3 text-sm">
          <div><dt className="text-xs text-fg-muted">In progress</dt><dd className="tabular font-semibold text-fg">{formatCount(a.stats.active)}</dd></div>
          <div><dt className="text-xs text-fg-muted">Completed</dt><dd className="tabular font-semibold text-fg">{formatCount(a.stats.completed)}</dd></div>
          <div><dt className="text-xs text-fg-muted">Exited early</dt><dd className="tabular font-semibold text-fg">{a.stats.exitedPct}%</dd></div>
        </dl>
        <Link to={`/automations/${a.id}`} className={buttonVariants({ variant: 'secondary', size: 'sm', className: 'self-start' })}>Edit steps</Link>
      </Card>
    </li>
  );
}
