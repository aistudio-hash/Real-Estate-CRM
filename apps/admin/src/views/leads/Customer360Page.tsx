/**
 * Customer 360° — everything about one lead on one screen.
 * Reading order (and DOM order) is the phone order: next step → tasks → activity → requirements → details.
 * From lg up, activity takes the wide left column and the rest stacks on the right.
 */
import { useState } from 'react';
import { Link, useNavigate, useParams } from '@/lib/router';
import { MessageCircleOff, Pencil, Plus, RotateCcw, Trash2, UserRoundX } from 'lucide-react';
import { MessageCircle, Phone, UserCheck } from '@/components/ui/icons';
import { repositories } from '@/data/repositories';
import { env } from '@/lib/env';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { useAddTask, useAssignLeads, useCallLive, useClaimLead, useLead, useLeadTasks, useProjects, useRemoveLead, useReopenFlow, useTeam, useToggleTask } from '@/data/queries';
import { QUALIFICATION_LABEL } from '@/data/stages';
import type { Lead, Requirements } from '@/data/types';
import { formatDue, formatINRRange, todayIST } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useLeadForm } from '@/store/leadForm';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/controls';
import { Avatar, EmptyState, ErrorState, Skeleton, confirmAction, toast } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { AutomationPill, QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';
import { useWorkspace } from '@/components/shell/useWorkspace';
import { FlowBadge } from '@/components/domain/FlowBadge';
import { ExtractionField, Waveform } from '@/components/domain/LiveCall';
import { StageStepper } from '@/components/domain/StageStepper';
import { LeadTimeline } from '@/components/domain/LeadTimeline';
import { MoveStageMenu } from '@/components/domain/MoveStageMenu';
import { QualificationMenu } from '@/components/domain/QualificationMenu';

export function Customer360Page() {
  const { id = '' } = useParams();
  const live = useCallLive(id);
  // During an AI call the lead is reloaded every 3 s, so the customer's answers appear as Bolify sends them.
  const { data: lead, isPending, error, refetch } = useLead(id, live ? 3000 : false);
  if (isPending) return <div className="space-y-4" aria-busy="true" aria-label="Loading lead"><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  if (error && !lead) return <ErrorState body={error.message} onRetry={() => refetch()} />;
  if (!lead) return <EmptyState icon={<UserRoundX />} title="Lead not found" body="It may have been removed, or the link is wrong." action={<Link to="/leads" className={buttonVariants({ variant: 'secondary' })}>Back to leads</Link>} />;
  return <Profile lead={lead} live={live} />;
}

function Profile({ lead, live }: { lead: Lead; live: boolean }) {
  const reopen = useReopenFlow(), { canOpen } = useWorkspace();
  // Real data: the server lets admins, managers and the lead's owner change it; a Super Admin who is only viewing cannot.
  const canEdit = useSession((st) => env.data !== 'api' || actsAsBusinessAdmin(st) || st.session?.role === 'sales_manager' || (!!st.session && st.session.userId === lead.ownerId));
  const canTake = useSession((st) => env.data === 'api' && st.session?.role === 'sales_executive' && !lead.ownerId);
  const openEdit = useLeadForm((s) => s.openEdit);
  const { data: projects = [] } = useProjects();
  const project = projects.find((p) => p.id === lead.projectId);
  const simulated = (what: string) => toast({ tone: 'info', title: `Simulated ${what}`, body: `Demo only — no ${what} was sent or placed.` });

  return (
    <div className="fms-page">
      <PageHeader crumbs={[{ label: 'Leads', to: '/leads' }]}
        title={<span className="flex flex-wrap items-center gap-3"><Avatar name={lead.customerName} size="lg" /><span className="min-w-0 [overflow-wrap:anywhere]">{lead.customerName}</span></span>}
        description={<span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <QualificationPill status={lead.qualification} />
          {lead.qualification === 'not_qualified' && lead.requirements.closeReason && <span className="min-w-0 break-words">{lead.requirements.closeReason}</span>}
          {lead.communication === 'opted_out' && <Badge tone="warning"><MessageCircleOff aria-hidden />Asked to stop messages</Badge>}
          <AutomationPill status={lead.automation} />
          {lead.flow && (canOpen('/follow-ups') ? <Link to="/follow-ups" className="rounded-full"><span className="sr-only">Follow-up cycle: </span><FlowBadge flow={lead.flow} /></Link> : <FlowBadge flow={lead.flow} />)}
          {lead.flow?.closedAt && canEdit && <Button size="sm" variant="ghost" disabled={reopen.isPending} onClick={() => reopen.mutate(lead.id, { onSuccess: () => toast({ tone: 'success', title: 'Follow-ups reopened', body: env.data === 'api' ? 'Day 1 goes out at 09:00 (in a minute at demo speed)' : 'Simulated · no messages sent' }), onError: (e) => toast({ tone: 'error', title: 'Couldn’t reopen', body: e.message }) })}><RotateCcw />Reopen follow-ups</Button>}
          <span>{project?.name ?? '—'} · {lead.source} · {lead.language ?? 'Language not detected'}</span>
        </span>}
        actions={<>
          {canTake && <TakeLead lead={lead} />}
          {env.data === 'api' ? <ShowNumber lead={lead} /> : <>
            <Button variant="secondary" onClick={() => simulated('call')}><Phone />Call</Button>
            <Button variant="secondary" onClick={() => simulated('WhatsApp message')}><MessageCircle />WhatsApp</Button>
          </>}
          <Button variant="ghost" onClick={() => openEdit(lead)}><Pencil />Edit</Button>
          {canEdit && <QualificationMenu lead={lead} />}
          <MoveStageMenu lead={lead} />
          {env.data === 'api' && canEdit && <RemoveLead lead={lead} />}
        </>} />

      <Card><CardBody><StageStepper stage={lead.stage} /></CardBody></Card>

      <div className="grid grid-flow-row-dense grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)]">
        <NextStep lead={lead} />
        <TasksCard lead={lead} />
        <Card className="lg:col-start-1 lg:row-span-4 lg:row-start-1">
          <CardHeader title="Activity" description="Calls, messages, notes and changes — newest first." />
          <CardBody><LeadTimeline leadId={lead.id} /></CardBody>
        </Card>
        <RequirementsCard lead={lead} live={live} />
        <DetailsCard lead={lead} projectName={project?.name} />
      </div>
    </div>
  );
}

function NextStep({ lead }: { lead: Lead }) {
  const factors = scoreFactors(lead);
  return (
    <Card className="lg:col-start-2">
      <CardBody className="space-y-3">
        <div className="border-l-[3px] border-accent pl-3">
          <p className="text-xs font-semibold text-accent-subtle-fg">{lead.nextStepOverdue ? 'Overdue · Next step' : 'Next step'}</p>
          <p className={cn('text-md font-semibold', lead.nextStepOverdue ? 'text-error' : 'text-fg')}>{lead.nextStep}</p>
          <p className="text-xs text-fg-muted">Last: {lead.lastActivity}</p>
        </div>
        <details className="border-t border-subtle pt-3">
          <summary className="cursor-pointer text-sm font-semibold">Score breakdown</summary>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <p className="text-xs font-semibold text-fg-muted">Lead score <SimulatedBadge label="AI · simulated" /></p>
            <p className="tabular text-2xl font-semibold text-fg">{lead.score}<span className="text-sm font-medium text-fg-muted">/100</span></p>
          </div>
          <ul className="mt-2 space-y-1 text-sm" aria-label="What drives the score">
            {factors.map((f) => (
              <li key={f.label} className="flex justify-between gap-2"><span className="text-fg-secondary">{f.label}</span><span className={cn('tabular font-semibold', f.points > 0 ? 'text-success' : 'text-fg-muted')}>{f.points > 0 ? '+' : ''}{f.points}</span></li>
            ))}
          </ul>
        </details>
      </CardBody>
    </Card>
  );
}

/** A readable explanation of the demo score — not a model, just the signals a manager would look at. */
function scoreFactors(l: Lead) {
  const r = l.requirements;
  return [
    { label: 'Budget fits the project', points: r.budgetMax ? 20 : 0 },
    { label: 'Timeline shared', points: r.timeline ? 12 : 0 },
    { label: 'Financing clear', points: r.financing ? 12 : 0 },
    { label: 'Site visit booked', points: r.siteVisit ? 15 : 0 },
    { label: 'Replies to messages', points: l.communication === 'opted_out' ? -20 : 10 },
  ];
}

const REQ: { key: keyof Requirements; label: string }[] = [
  { key: 'propertyType', label: 'Looking for' }, { key: 'budgetMax', label: 'Budget' }, { key: 'location', label: 'Location' },
  { key: 'purpose', label: 'Purpose' }, { key: 'timeline', label: 'Timeline' }, { key: 'financing', label: 'Financing' }, { key: 'siteVisit', label: 'Site visit' },
];
function RequirementsCard({ lead, live }: { lead: Lead; live: boolean }) {
  const r = lead.requirements; const st = lead.requirementsState ?? {};
  const value = (k: keyof Requirements) => (k === 'budgetMax' ? (r.budgetMin || r.budgetMax ? formatINRRange(r.budgetMin, r.budgetMax) : undefined) : (r[k] as string | undefined));
  const state = (k: keyof Requirements) => (!value(k) ? 'pending' : (k === 'budgetMax' ? st.budgetMax ?? st.budgetMin : st[k]) ?? 'confirmed');
  const heard = REQ.filter((x) => state(x.key) === 'provisional').length;
  const captured = REQ.filter((x) => value(x.key)).length;
  return (
    <Card className={cn('lg:col-start-2', live && 'border-ai-border')}>
      <CardHeader title={live ? 'Live AI call' : 'Requirements'}
        description={live ? `Listening · ${captured} of ${REQ.length} captured` : heard ? `${heard} heard on an AI call — confirm with the customer.` : 'Captured from calls and forms.'}
        action={live && <Waveform bars={12} />} />
      <CardBody className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1" aria-live={live ? 'polite' : undefined}>
        {REQ.map((x) => <ExtractionField key={x.key} label={x.label} value={value(x.key)} state={state(x.key)} emptyText={live ? 'Listening…' : 'Not captured yet'} />)}
      </CardBody>
    </Card>
  );
}

function TasksCard({ lead }: { lead: Lead }) {
  const { data: tasks = [], isPending } = useLeadTasks(lead.id);
  const toggle = useToggleTask();
  const add = useAddTask();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState(todayIST());
  const [error, setError] = useState<string | null>(null);
  const today = todayIST();
  const submit = () => add.mutate({ id: lead.id, title, due }, {
    onSuccess: () => { setTitle(''); setError(null); },
    onError: (e) => setError(e.message),
  });
  return (
    <Card className="lg:col-start-2">
      <CardHeader title="Tasks" description={`${tasks.filter((t) => !t.done).length} open`} />
      <CardBody className="space-y-3">
        {isPending ? <Skeleton className="h-20" /> : tasks.length === 0 ? <p className="text-sm text-fg-muted">No tasks yet.</p> : (
          <ul className="space-y-1" data-testid="tasks">
            {tasks.map((t) => {
              const overdue = !t.done && t.due < today;
              return (
                <li key={t.id} className="flex items-start gap-2.5 rounded-md px-1 py-1.5">
                  <Checkbox id={'task-' + t.id} className="mt-0.5" checked={t.done} onCheckedChange={() => toggle.mutate({ taskId: t.id, leadId: lead.id })} />
                  <label htmlFor={'task-' + t.id} className="min-w-0 flex-1 cursor-pointer text-sm">
                    <span className={cn('block', t.done ? 'text-fg-muted line-through' : 'text-fg')}>{t.title}</span>
                    <span className={cn('text-xs', overdue ? 'font-semibold text-error' : 'text-fg-muted')}>{overdue ? 'Overdue · ' : 'Due '}{formatDue(t.due)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-2 border-t border-subtle pt-3" aria-label="Add a task">
          <label htmlFor="task-title" className="sr-only">Task</label>
          <Input id="task-title" placeholder="Add a task…" value={title} onChange={(e) => setTitle(e.target.value)} aria-invalid={error ? true : undefined} aria-describedby={error ? 'task-err' : undefined} />
          <div className="flex gap-2">
            <label htmlFor="task-due" className="sr-only">Due date</label>
            <Input id="task-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} className="flex-1" />
            <Button type="submit" variant="secondary" loading={add.isPending}><Plus />Add</Button>
          </div>
          {error && <p id="task-err" className="text-xs font-medium text-error">{error}</p>}
        </form>
      </CardBody>
    </Card>
  );
}

function DetailsCard({ lead, projectName }: { lead: Lead; projectName?: string }) {
  const { data: team = [] } = useTeam();
  const assign = useAssignLeads();
  return (
    <Card className="lg:col-start-2">
      <CardHeader title="Details" />
      <CardBody>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm lg:grid-cols-1">
          {([['Phone', lead.phoneMasked], ['Email', lead.email], ['Language', lead.language], ['Project', projectName], ['Source', lead.source], ['Status', QUALIFICATION_LABEL[lead.qualification]], ['Added', formatDue(lead.createdAt)]] as const).map(([k, v]) => (
            <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="break-words font-medium text-fg">{v ?? '—'}</dd></div>
          ))}
        </dl>
        <div className="mt-4 border-t border-subtle pt-4">
          <label htmlFor="lead-owner" className="text-xs font-semibold text-fg-muted">Owner</label>
          <Select id="lead-owner" className="mt-1" value={lead.ownerId ?? ''} disabled={assign.isPending}
            onChange={(e) => assign.mutate({ ids: [lead.id], ownerId: e.target.value || null }, {
              onSuccess: () => toast({ tone: 'success', title: 'Owner changed', body: team.find((t) => t.id === e.target.value)?.name ?? 'Unassigned' }),
              onError: (err) => toast({ tone: 'error', title: 'Couldn’t change owner', body: err.message }),
            })}>
            <option value="">Unassigned</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </div>
      </CardBody>
    </Card>
  );
}

/** A salesperson can change only their own leads: this makes one that nobody has theirs. */
function TakeLead({ lead }: { lead: Lead }) {
  const take = useClaimLead();
  return <Button loading={take.isPending} onClick={() => take.mutate(lead.id, {
    onSuccess: () => toast({ tone: 'success', title: 'This lead is yours now', body: lead.customerName }),
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t take the lead', body: e.message }),
  })}><UserCheck />Take this lead</Button>;
}

/**
 * Real-data mode: the lead's owner already has the full number; a manager or admin asks for it (the server checks
 * and records each look). Anyone else sees only the masked number in the details.
 */
/** Removes a lead (e.g. one added while pitching), after the person confirms; allowed to the same people who may edit it. */
function RemoveLead({ lead }: { lead: Lead }) {
  const remove = useRemoveLead();
  const navigate = useNavigate();
  return <Button variant="ghost" loading={remove.isPending} onClick={async () => {
    if (!(await confirmAction({ title: `Remove ${lead.customerName}?`, body: 'Their history, tasks and messages are removed too. This can’t be undone.', confirmLabel: 'Remove lead' }))) return;
    remove.mutate(lead.id, {
      onSuccess: () => { toast({ tone: 'success', title: 'Lead removed' }); navigate('/leads'); },
      onError: (e) => toast({ tone: 'error', title: 'Couldn’t remove the lead', body: e.message }),
    });
  }}><Trash2 />Remove</Button>;
}

function ShowNumber({ lead }: { lead: Lead }) {
  const canAsk = useSession((s) => s.session?.role === 'business_admin' || s.session?.role === 'sales_manager');
  const [phone, setPhone] = useState(lead.phone);
  const [busy, setBusy] = useState(false);
  if (phone) return <a href={`tel:${phone}`} className={buttonVariants({ variant: 'secondary' })}><Phone />{phone}</a>;
  if (!canAsk) return null;
  return <Button variant="secondary" loading={busy} onClick={async () => {
    setBusy(true);
    try { setPhone(await repositories.leads.revealPhone!(lead.id)); }
    catch (e) { toast({ tone: 'error', title: 'Couldn’t show the number', body: (e as Error).message }); }
    finally { setBusy(false); }
  }}><Phone />Show number</Button>;
}
