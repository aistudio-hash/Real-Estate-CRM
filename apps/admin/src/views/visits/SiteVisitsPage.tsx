/**
 * Site visits & conversion: today / upcoming / past visits, confirm, no-show, cancel, record the outcome,
 * schedule a new visit, and the visit → booking numbers. The demo sends no reminders.
 */
import { useEffect, useState } from 'react';
import { Link } from '@/lib/router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, CircleCheck, CircleX, Flame, Snowflake, ThermometerSun, TriangleAlert, UserX } from 'lucide-react';
import { CalendarCheck, CalendarDays, CalendarPlus, Clock, KeyRound, UserCheck } from '@/components/ui/icons';
import { ProjectOptions } from '@/components/domain/ProjectOptions';
import { useLeads, useProjects, useScheduleVisit, useSiteVisits, useTeam, useVisitOutcome, useVisitStatus } from '@/data/queries';
import { visitOutcomeSchema, visitSchema, type VisitInput, type VisitOutcomeInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import { visitConversion, visitDay, visitsFor, type VisitView } from '@/data/visits';
import type { Lead, SiteVisit, VisitInterest, VisitStatus } from '@/data/types';
import { formatDue, todayIST } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { MetricCard } from '@/components/ui/metric-card';
import { Dialog, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { DistributionBar } from '@/components/ui/viz';
import { cn } from '@/lib/cn';
import { env } from '@/lib/env';
import { useSession } from '@/store/session';

const real = env.data === 'api';

const STATUS: Record<VisitStatus, { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' | 'error'; Icon: typeof Clock }> = {
  scheduled: { label: 'Not confirmed', tone: 'warning', Icon: Clock },
  confirmed: { label: 'Confirmed', tone: 'accent', Icon: Check },
  completed: { label: 'Visited', tone: 'success', Icon: CircleCheck },
  no_show: { label: 'No-show', tone: 'error', Icon: UserX },
  cancelled: { label: 'Cancelled', tone: 'neutral', Icon: CircleX },
};
const INTEREST: Record<VisitInterest, { label: string; Icon: typeof Flame }> = {
  hot: { label: 'Hot', Icon: Flame }, warm: { label: 'Warm', Icon: ThermometerSun }, cold: { label: 'Cold', Icon: Snowflake },
};
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });

export function SiteVisitsPage() {
  const visitsQ = useSiteVisits();
  const leadsQ = useLeads();
  const [view, setView] = useState<VisitView>('today');
  const [scheduling, setScheduling] = useState(false);
  const [outcomeFor, setOutcomeFor] = useState<SiteVisit | null>(null);
  const visits = visitsQ.data ?? [];
  const leads = leadsQ.data ?? [];
  const conv = visitConversion(visits, leads);
  const shown = visitsFor(view, visits);
  const count = (v: VisitView) => visitsFor(v, visits).filter((x) => x.status !== 'cancelled').length;
  const week = visits.filter((v) => v.status !== 'cancelled' && visitDay(v) >= todayIST() && visitDay(v) <= todayIST(new Date(Date.now() + 6 * 864e5)));

  return (
    <div className="fms-page">
      <PageHeader title="Site visits" description={<>Who is coming, what happened, and how visits turn into bookings. {real ? 'Customers are reminded the day before and 2 hours before.' : <SimulatedBadge label="Reminders not sent" />}</>}
        actions={<Button onClick={() => setScheduling(true)}><CalendarPlus />Schedule visit</Button>} />
      <section className="metric-strip" aria-label="Visit numbers">
        <MetricCard icon={<CalendarDays />} label="Next 7 days" value={week.length} hint={`${week.filter((v) => v.status === 'scheduled').length} not confirmed`} />
        <MetricCard icon={<CircleCheck />} tone="success" label="Visited" value={conv.completed} hint={real ? "all time" : "in this sample"} />
        <MetricCard icon={<UserCheck />} tone="info" ring={{ value: conv.showRatePct, label: 'Showed up' }} label="Showed up" value={`${conv.showRatePct}%`} hint="of visits that were due" />
        <MetricCard icon={<KeyRound />} tone="warning" ring={{ value: conv.pct, label: 'Visit to booking' }} label="Visit → booking" value={`${conv.pct}%`} hint={`${conv.booked} of ${conv.completed} visited`} />
      </section>
      {visits.length > 0 && <WeekGlance visits={visits} />}
      <Segmented label="Which visits" value={view} onChange={setView} options={[
        { value: 'today', label: `Today · ${count('today')}` }, { value: 'upcoming', label: `Upcoming · ${count('upcoming')}` }, { value: 'past', label: `Past · ${count('past')}` },
      ]} />
      {visitsQ.isError ? <ErrorState body={visitsQ.error.message} onRetry={() => visitsQ.refetch()} />
        : visitsQ.isPending || leadsQ.isPending ? <div className="flex flex-col gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        : shown.length === 0 ? <Card><EmptyState icon={<CalendarCheck />} title={view === 'today' ? 'No visits today' : view === 'upcoming' ? 'Nothing booked yet' : 'No past visits'} action={<Button variant="secondary" onClick={() => setScheduling(true)}>Schedule visit</Button>} /></Card>
        : <ul className="flex flex-col gap-3" data-testid="visit-list">{shown.map((v) => <VisitRow key={v.id} v={v} lead={leads.find((l) => l.id === v.leadId)} onOutcome={() => setOutcomeFor(v)} />)}</ul>}

      <Dialog open={scheduling} onOpenChange={setScheduling}>{scheduling && <ScheduleDialog leads={leads} onDone={() => setScheduling(false)} />}</Dialog>
      <Dialog open={!!outcomeFor} onOpenChange={(o) => !o && setOutcomeFor(null)}>{outcomeFor && <OutcomeDialog v={outcomeFor} name={leads.find((l) => l.id === outcomeFor.leadId)?.customerName ?? outcomeFor.customerName ?? ''} onDone={() => setOutcomeFor(null)} />}</Dialog>
    </div>
  );
}

/** The next seven days as a calendar strip (confirmed vs not), plus every visit by status. */
function WeekGlance({ visits }: { visits: SiteVisit[] }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() + i * 864e5);
    const key = todayIST(d);
    const list = visits.filter((v) => v.status !== 'cancelled' && visitDay(v) === key);
    return { key, d, total: list.length, confirmed: list.filter((v) => v.status === 'confirmed' || v.status === 'completed').length };
  });
  const max = Math.max(1, ...days.map((d) => d.total));
  const byStatus = (Object.keys(STATUS) as VisitStatus[]).map((k) => ({ label: STATUS[k].label, value: visits.filter((v) => v.status === k).length,
    color: { scheduled: 'var(--fms-warning)', confirmed: 'var(--fms-info)', completed: 'var(--fms-success)', no_show: 'var(--fms-error)', cancelled: 'var(--fms-text-muted)' }[k] }));
  return (
    <Card className="fms-enter grid gap-6 p-5 max-sm:p-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div>
        <h2 className="text-md font-semibold">The week ahead</h2>
        <p className="text-sm text-fg-muted">Visits per day · darker part is confirmed</p>
        <ol className="mt-4 grid grid-cols-7 gap-2" aria-label="Visits in the next seven days">
          {days.map((d, i) => (
            <li key={d.key} className={cn('flex flex-col items-center gap-1.5 rounded-lg border p-2 text-center transition-colors transition-fms', i === 0 ? 'border-accent bg-accent-subtle' : 'border-subtle hover:border-default')}
              aria-label={`${d.d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'short' })}: ${d.total} visits, ${d.confirmed} confirmed`}>
              <span className="text-[11px] font-medium uppercase text-fg-muted">{d.d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' })}</span>
              <span className="text-sm font-semibold tabular text-fg">{d.d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric' })}</span>
              <span className="relative flex h-14 w-3 items-end overflow-hidden rounded-full bg-sunken" aria-hidden>
                <span className="absolute inset-x-0 bottom-0 origin-bottom rounded-full bg-[color-mix(in_srgb,var(--fms-accent)_35%,transparent)] motion-safe:animate-[fms-grow_700ms_var(--fms-ease-out)_backwards]" style={{ height: `${(d.total / max) * 100}%`, animationDelay: `${i * 50}ms` }} />
                <span className="absolute inset-x-0 bottom-0 origin-bottom rounded-full bg-accent motion-safe:animate-[fms-grow_700ms_var(--fms-ease-out)_backwards]" style={{ height: `${(d.confirmed / max) * 100}%`, animationDelay: `${i * 50}ms` }} />
              </span>
              <span className="text-xs font-semibold tabular text-fg-secondary">{d.total}</span>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <h2 className="text-md font-semibold">All visits by status</h2>
        <p className="text-sm text-fg-muted">{real ? 'All time' : 'In this sample'}</p>
        <DistributionBar className="mt-4" label="Visits by status" data={byStatus} />
      </div>
    </Card>
  );
}

function VisitRow({ v, lead, onOutcome }: { v: SiteVisit; lead?: Lead; onOutcome: () => void }) {
  const name = lead?.customerName ?? v.customerName; // the list of leads holds the newest ones only
  const projects = useProjects().data ?? [];
  const team = useTeam().data ?? [];
  const status = useVisitStatus();
  const S = STATUS[v.status];
  const open = v.status === 'scheduled' || v.status === 'confirmed';
  const due = new Date(v.at) <= new Date();
  const set = (s: 'confirmed' | 'no_show' | 'cancelled') => status.mutate({ id: v.id, status: s }, {
    onSuccess: () => toast({ tone: 'success', title: STATUS[s].label, body: name }),
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t update the visit', body: e.message }),
  });
  return (
    <li>
      <Card className="flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
        <div className="w-20 shrink-0">
          <p className="tabular text-lg font-bold text-fg">{time(v.at)}</p>
          <p className="text-xs text-fg-muted">{formatDue(visitDay(v))}</p>
        </div>
        <div className="min-w-0 flex-1 basis-60">
          <p className="font-semibold text-fg">{name ? <Link to={`/leads/${v.leadId}`} className="hover:underline">{name}</Link> : 'A colleague’s customer'}</p>
          <p className="text-sm text-fg-secondary">{projects.find((p) => p.id === v.projectId)?.name} · {lead?.requirements.propertyType ?? 'Home type not known'} · with {team.find((t) => t.id === v.ownerId)?.name ?? 'no one yet'}</p>
          {v.outcome && <p className="mt-1 text-sm text-fg-secondary"><Badge tone="outline" className="mr-1.5">{(() => { const I = INTEREST[v.outcome.interest]; return <><I.Icon aria-hidden />{I.label}</>; })()}</Badge>{v.outcome.note} <span className="text-fg-muted">Next: {v.outcome.nextStep}</span></p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={S.tone}><S.Icon aria-hidden />{S.label}</Badge>
          <Badge tone="outline">via {v.bookedVia}</Badge>
        </div>
        {open && (
          <div className="flex flex-wrap gap-2 max-sm:w-full">
            {v.status === 'scheduled' && !due && <Button size="sm" variant="secondary" loading={status.isPending} onClick={() => set('confirmed')}>Confirm</Button>}
            <Button size="sm" onClick={onOutcome}>Record visit</Button>
            {due ? <Button size="sm" variant="ghost" onClick={() => set('no_show')}>No-show</Button> : <Button size="sm" variant="ghost" onClick={() => set('cancelled')}>Cancel</Button>}
          </div>
        )}
      </Card>
    </li>
  );
}

function ScheduleDialog({ leads, onDone }: { leads: Lead[]; onDone: () => void }) {
  const projects = useProjects().data ?? [];
  const team = useTeam().data ?? [];
  const schedule = useScheduleVisit();
  const [formError, setFormError] = useState<string | null>(null);
  const [clash, setClash] = useState<string | null>(null);
  // Real data: an executive books only their own leads (the server refuses others).
  const me = useSession((st) => (real && st.session?.role === 'sales_executive' ? st.session.userId : null));
  const eligible = leads.filter((l) => l.qualification !== 'not_qualified' && l.stage !== 'booking' && (!me || l.ownerId === me));
  const { register, handleSubmit, setError, setValue, watch, formState: { errors } } = useForm<VisitInput>({
    resolver: zodResolver(visitSchema),
    defaultValues: { leadId: '', projectId: '', date: todayIST(new Date(Date.now() + 864e5)), time: '11:00', ownerId: '' },
  });
  // Another time or person needs a new check: the warning was about the old one.
  const [d, t, o, pr, l] = watch(['date', 'time', 'ownerId', 'projectId', 'leadId']);
  useEffect(() => setClash(null), [d, t, o, pr, l]);
  const book = (anyway: boolean) => handleSubmit(async (values) => {
    const input = { ...values, anyway };
    setFormError(null);
    try {
      await schedule.mutateAsync(input);
      toast({ tone: 'success', title: 'Visit booked', body: `${leads.find((l) => l.id === input.leadId)?.customerName} · ${formatDue(input.date)}, ${input.time}` });
      onDone();
    } catch (e) {
      if (e instanceof RepositoryError && e.code === 'HOST_BUSY') setClash(e.message);
      else if (e instanceof RepositoryError && e.field) setError(e.field as keyof VisitInput, { message: e.message }); else setFormError((e as Error).message);
    }
  });
  return (
    <DialogContent title="Schedule a site visit" description={`The lead moves to Site visit. ${real ? "The customer gets a confirmation and reminders, and the host a calendar invite by e-mail." : "A reminder would go the day before (simulated)."}`}
      footer={<><Button variant="secondary" onClick={onDone}>Cancel</Button>{clash ? <Button loading={schedule.isPending} onClick={() => book(true)()}>Book anyway</Button>
        : <Button type="submit" form="visit-form" loading={schedule.isPending}>Book visit</Button>}</>}>
      <form id="visit-form" onSubmit={book(false)} noValidate className="flex flex-col gap-4">
        <FormError message={formError} />
        {clash && <div role="alert" className="flex items-start gap-2 rounded-md border border-warning-border bg-warning-subtle p-3 text-sm text-fg"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <span>{clash}. Pick another time or person, or book anyway if a colleague will help.</span></div>}
        <FormField label="Lead" error={errors.leadId?.message}>{(a) => (
          <Select {...a} {...register('leadId', { onChange: (e) => { const l = leads.find((x) => x.id === e.target.value); if (l) { setValue('projectId', l.projectId); setValue('ownerId', l.ownerId ?? ''); } } })}>
            <option value="">Pick a lead</option>
            {eligible.map((l) => <option key={l.id} value={l.id}>{l.customerName} · {l.requirements.propertyType ?? '—'}</option>)}
          </Select>
        )}</FormField>
        <FormField label="Project" error={errors.projectId?.message}>{(a) => <Select {...a} {...register('projectId')}><option value="">Pick a project</option><ProjectOptions projects={projects} forNew /></Select>}</FormField>
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <FormField label="Date" error={errors.date?.message}>{(a) => <Input {...a} type="date" min={todayIST()} {...register('date')} />}</FormField>
          <FormField label="Time" hint="09:00 to 18:30" error={errors.time?.message}>{(a) => <Input {...a} type="time" step={1800} {...register('time')} />}</FormField>
        </div>
        <FormField label="Who shows them around" optional>{(a) => <Select {...a} {...register('ownerId')}><option value="">The lead’s owner</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>}</FormField>
      </form>
    </DialogContent>
  );
}

function OutcomeDialog({ v, name, onDone }: { v: SiteVisit; name: string; onDone: () => void }) {
  const outcome = useVisitOutcome();
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<VisitOutcomeInput>({
    resolver: zodResolver(visitOutcomeSchema), defaultValues: { interest: 'warm', note: '', nextStep: '' },
  });
  const interest = watch('interest');
  const onSubmit = handleSubmit((input) => outcome.mutateAsync({ id: v.id, input })
    .then(() => { toast({ tone: 'success', title: 'Visit recorded', body: `${name} · next: ${input.nextStep}` }); onDone(); })
    .catch((e: Error) => toast({ tone: 'error', title: 'Couldn’t save', body: e.message })));
  return (
    <DialogContent title={`How did ${name}’s visit go?`} footer={<><Button variant="secondary" onClick={onDone}>Cancel</Button><Button type="submit" form="outcome-form" loading={outcome.isPending}>Save</Button></>}>
      <form id="outcome-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold text-fg">Interest</span>
          <Segmented label="Interest after the visit" value={interest} onChange={(x) => setValue('interest', x)} options={(Object.keys(INTEREST) as VisitInterest[]).map((k) => { const I = INTEREST[k]; return { value: k, label: <><I.Icon className="size-4" aria-hidden />{I.label}</> }; })} />
        </div>
        <FormField label="What happened" error={errors.note?.message}>{(a) => <Textarea {...a} placeholder="Liked the 12th floor; wants to bring parents" {...register('note')} />}</FormField>
        <FormField label="Next step" error={errors.nextStep?.message}>{(a) => <Input {...a} placeholder="Send cost sheet" {...register('nextStep')} />}</FormField>
      </form>
    </DialogContent>
  );
}
