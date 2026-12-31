/** Amuwa's own work: a board of tasks and the latest news on every client's project. Clients don't see this. */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import {
  byUrgency, isLate, PROJECT_HEALTH, projectUpdateSchema, TASK_PRIORITY, TASK_STATUS, workTaskSchema,
  type ProjectHealth, type ProjectUpdateInput, type TaskStatus, type WorkTask, type WorkTaskInput,
} from '@fms/shared/work';
import { mayWorkFor } from '@fms/shared/billing';
import { Link, useSearchParams } from '@/lib/router';
import { useWorkPeople, useBusinesses, useProjectUpdates, useWorkChange, useWorkTasks } from '@/data/queries';
import { formatDue, formatWhen, todayIST } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { onField } from './ClientBilling';

const STATUSES = Object.keys(TASK_STATUS) as TaskStatus[];
const HEALTH_TONE: Record<ProjectHealth, 'success' | 'warning' | 'error'> = { on_track: 'success', at_risk: 'warning', blocked: 'error' };
const options = (labels: Record<string, string>) => Object.entries(labels).map(([k, label]) => <option key={k} value={k}>{label}</option>);
/** An empty choice in a select means "nobody" or "no client". */
const orNull = (v: string | null) => v || null;

function useNames() {
  const team = useWorkPeople(), clients = useBusinesses();
  return {
    team: team.data ?? [], clients: clients.data ?? [], error: team.error ?? clients.error, retry: () => { void team.refetch(); void clients.refetch(); },
    person: (id: string | null) => (id ? team.data?.find((m) => m.id === id)?.name ?? '…' : 'Nobody yet'),
    client: (id: string | null) => (id ? clients.data?.find((c) => c.id === id)?.name ?? '…' : 'Amuwa'),
  };
}

export function WorkPage() {
  const [params, setParams] = useSearchParams();
  const names = useNames();
  const tab = params.get('tab') === 'updates' ? 'updates' : 'tasks';
  const [person, setPerson] = useState(''), [client, setClient] = useState('');
  return (
    <div className="fms-page">
      <PageHeader title="Tasks & updates" description={<>Your team’s work for every client. Clients don’t see this. <SimulatedBadge label="Demo data" /></>} />
      <Tabs value={tab} onValueChange={(t) => setParams({ tab: t })}>
        <TabsList aria-label="Team work"><TabsTrigger value="tasks">Tasks</TabsTrigger><TabsTrigger value="updates">Project updates</TabsTrigger></TabsList>
        <TabsContent value="tasks" className="mt-4">
          <div className="mb-4 flex flex-wrap gap-3">
            <div className="w-52 max-sm:w-full"><Select aria-label="Show tasks of" value={person} onChange={(e) => setPerson(e.target.value)}><option value="">Everyone</option><option value="none">Nobody yet</option>{names.team.filter((m) => m.access !== 'billing').map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></div>
            <div className="w-52 max-sm:w-full"><Select aria-label="Show tasks for" value={client} onChange={(e) => setClient(e.target.value)}><option value="">All clients</option><option value="none">Amuwa’s own</option>{names.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></div>
          </div>
          <TaskBoard show={(t) => (!person || (t.assigneeId ?? 'none') === person) && (!client || (t.businessId ?? 'none') === client)} businessId={client && client !== 'none' ? client : null} />
        </TabsContent>
        <TabsContent value="updates" className="mt-4"><UpdatesByClient /></TabsContent>
      </Tabs>
    </div>
  );
}

/** One client's tasks and news, on the client's page. */
export function ClientWork({ businessId }: { businessId: string }) {
  return <div className="flex flex-col gap-6"><ClientNews businessId={businessId} /><TaskBoard show={(t) => t.businessId === businessId} businessId={businessId} /></div>;
}

function TaskBoard({ show, businessId }: { show: (t: WorkTask) => boolean; businessId: string | null }) {
  const q = useWorkTasks(), names = useNames();
  const [open, setOpen] = useState<string | null>(null); // a task id, or "new"
  const move = useWorkChange((w, v: { id: string; status: TaskStatus }) => w.setStatus(v.id, v.status));
  const error = q.error ?? names.error;
  if (error) return <ErrorState body={error.message} onRetry={() => { void q.refetch(); names.retry(); }} />;
  if (!q.data) return <Skeleton className="h-96" />;
  const tasks = q.data.filter(show).sort(byUrgency), today = todayIST();
  const late = tasks.filter((t) => isLate(t, today)).length, current = q.data.find((t) => t.id === open);
  return (
    <section aria-label="Tasks">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-secondary">{tasks.filter((t) => t.status !== 'done').length} open{late > 0 && <span className="font-semibold text-error"> · {late} late</span>}</p>
        <Button size="sm" onClick={() => setOpen('new')}><Plus />Add task</Button>
      </div>
      <div className="grid grid-cols-4 items-start gap-4 max-xl:grid-cols-2 max-md:grid-cols-1">
        {STATUSES.map((s) => {
          const list = tasks.filter((t) => t.status === s);
          return (
            <div key={s} className="min-w-0 rounded-lg bg-sunken p-3">
              <h3 className="mb-2 flex justify-between text-sm font-semibold text-fg">{TASK_STATUS[s]}<span className="tabular text-fg-secondary">{list.length}</span></h3>
              {!list.length && <p className="py-2 text-xs text-fg-secondary">No tasks</p>}
              <ul className="flex flex-col gap-2">
                {list.map((t) => (
                  <li key={t.id} className="rounded-md border border-default bg-surface p-3">
                    <button className="block w-full break-words text-left text-sm font-semibold text-fg hover:underline" onClick={() => setOpen(t.id)}>{t.title}</button>
                    <p className="mt-1 text-xs text-fg-secondary">{names.client(t.businessId)} · {names.person(t.assigneeId)}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {t.due && <Badge tone={isLate(t, today) ? 'error' : 'neutral'}>{isLate(t, today) ? 'Late, was due' : 'Due'} {formatDue(t.due)}</Badge>}
                      {t.priority !== 'normal' && <Badge tone={t.priority === 'high' ? 'warning' : 'neutral'}>{TASK_PRIORITY[t.priority]}</Badge>}
                      {t.notes.length > 0 && <Badge>{t.notes.length} note{t.notes.length === 1 ? '' : 's'}</Badge>}
                    </div>
                    <div className="mt-2"><Select aria-label={`Status of ${t.title}`} value={t.status} disabled={move.isPending}
                      onChange={(e) => move.mutate({ id: t.id, status: e.target.value as TaskStatus }, { onError: (err) => toast({ tone: 'error', title: 'Couldn’t move the task', body: err.message }) })}>{options(TASK_STATUS)}</Select></div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>{open && <TaskDialog key={open} task={current} businessId={businessId} onDone={() => setOpen(null)} />}</Dialog>
    </section>
  );
}

function TaskDialog({ task: t, businessId, onDone }: { task?: WorkTask; businessId: string | null; onDone: () => void }) {
  const names = useNames();
  const [banner, setBanner] = useState<string | null>(null), [note, setNote] = useState('');
  const save = useWorkChange((w, v: WorkTaskInput) => w.saveTask(v, t?.id));
  const addNote = useWorkChange((w, text: string) => w.addNote(t!.id, text));
  const { register, handleSubmit, setError, formState: { errors } } = useForm<WorkTaskInput>({
    resolver: zodResolver(workTaskSchema),
    defaultValues: t ? { title: t.title, details: t.details, businessId: t.businessId, assigneeId: t.assigneeId, status: t.status, priority: t.priority, due: t.due }
      : { title: '', details: '', businessId, assigneeId: null, status: 'todo', priority: 'normal', due: null },
  });
  const people = names.team.filter((m) => mayWorkFor(m, null) || m.id === t?.assigneeId);
  // The lists arrive after the form: without them a select would drop its saved choice.
  if (!names.team.length || !names.clients.length) return <DialogContent title={t ? 'Task' : 'Add task'}><Skeleton className="h-60" /></DialogContent>;
  return (
    <DialogContent size="lg" title={t ? 'Task' : 'Add task'} description="Only the Amuwa team sees this. No message is sent."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="task" loading={save.isPending}>{t ? 'Save' : 'Add task'}</Button></>}>
      <form id="task" noValidate className="grid grid-cols-2 gap-4 max-sm:grid-cols-1" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: t ? 'Task saved' : 'Task added' }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <div className="col-span-full empty:hidden"><FormError message={banner} /></div>
        <FormField label="What has to be done" className="col-span-full" error={errors.title?.message}>{(p) => <Input autoComplete="off" {...p} {...register('title')} />}</FormField>
        <FormField label="Client" error={errors.businessId?.message}>{(p) => <Select {...p} {...register('businessId', { setValueAs: orNull })}><option value="">Amuwa’s own work</option>{names.clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</FormField>
        <FormField label="Who does it" error={errors.assigneeId?.message}>{(p) => <Select {...p} {...register('assigneeId', { setValueAs: orNull })}><option value="">Nobody yet</option>{people.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}</FormField>
        <FormField label="Status" error={errors.status?.message}>{(p) => <Select {...p} {...register('status')}>{options(TASK_STATUS)}</Select>}</FormField>
        <FormField label="Priority" error={errors.priority?.message}>{(p) => <Select {...p} {...register('priority')}>{options(TASK_PRIORITY)}</Select>}</FormField>
        <FormField label="Due date" optional error={errors.due?.message}>{(p) => <Input type="date" {...p} {...register('due', { setValueAs: orNull })} />}</FormField>
        <FormField label="Details" optional className="col-span-full" error={errors.details?.message}>{(p) => <Textarea {...p} {...register('details')} />}</FormField>
      </form>
      {t && (
        <section aria-label="Notes" className="mt-5 border-t border-subtle pt-4">
          <ul className="flex flex-col gap-3">{t.notes.map((n) => <li key={n.id} className="text-sm"><span className="font-semibold text-fg">{n.by}</span> <span className="text-xs text-fg-muted">{formatWhen(n.at)}</span><p className="whitespace-pre-wrap break-words text-fg-secondary">{n.text}</p></li>)}</ul>
          <FormField label="Add a note" className="mt-3" error={addNote.error?.message}>{(p) => <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} {...p} />}</FormField>
          <Button size="sm" variant="secondary" className="mt-2" disabled={!note.trim()} loading={addNote.isPending} onClick={() => addNote.mutate(note, { onSuccess: () => setNote('') })}>Add note</Button>
        </section>
      )}
    </DialogContent>
  );
}

const HealthBadge = ({ health }: { health: ProjectHealth }) => <Badge tone={HEALTH_TONE[health]}>{PROJECT_HEALTH[health]}</Badge>;

function UpdatesByClient() {
  const q = useProjectUpdates(), tasks = useWorkTasks(), names = useNames();
  const [posting, setPosting] = useState<string | null>(null);
  const error = q.error ?? tasks.error ?? names.error;
  if (error) return <ErrorState body={error.message} onRetry={() => { void q.refetch(); void tasks.refetch(); names.retry(); }} />;
  if (!q.data || !tasks.data) return <Skeleton className="h-96" />;
  return (
    <Card>
      <ul className="divide-y divide-subtle" aria-label="Latest update of each client">
        {names.clients.map((c) => {
          const last = q.data.find((u) => u.businessId === c.id), mine = tasks.data.filter((t) => t.businessId === c.id), done = mine.filter((t) => t.status === 'done').length;
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 max-sm:px-4">
              <span className="min-w-0 flex-1 basis-64">
                <span className="flex flex-wrap items-center gap-2"><Link to={`/admin/businesses/${c.id}?tab=work`} className="text-sm font-semibold text-fg hover:underline">{c.name}</Link>{last && <HealthBadge health={last.health} />}</span>
                <span className="mt-1 block break-words text-sm text-fg-secondary">{last ? last.text : 'No updates yet'}</span>
                <span className="block text-xs text-fg-muted">{last && `${last.by} · ${formatWhen(last.at)} · `}{mine.length ? `${done} of ${mine.length} tasks done` : 'no tasks'}</span>
              </span>
              <Button size="sm" variant="secondary" aria-label={`Post update: ${c.name}`} onClick={() => setPosting(c.id)}>Post update</Button>
            </li>
          );
        })}
      </ul>
      <Dialog open={!!posting} onOpenChange={(o) => !o && setPosting(null)}>{posting && <UpdateDialog businessId={posting} client={names.client(posting)} onDone={() => setPosting(null)} />}</Dialog>
    </Card>
  );
}

function ClientNews({ businessId }: { businessId: string }) {
  const q = useProjectUpdates(), names = useNames();
  const [posting, setPosting] = useState(false);
  const list = q.data?.filter((u) => u.businessId === businessId);
  return (
    <Card>
      <CardHeader title="Project updates" description="Only the Amuwa team sees these" action={<Button size="sm" onClick={() => setPosting(true)}>Post update</Button>} />
      <CardBody className="pt-3">
        {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !list ? <Skeleton className="h-24" /> : !list.length ? <EmptyState title="No updates yet" className="py-6" /> : (
          <ul className="max-h-80 divide-y divide-subtle overflow-y-auto" tabIndex={0} aria-label="Project updates">
            {list.map((u) => <li key={u.id} className="py-3 text-sm"><span className="flex flex-wrap items-center gap-2"><HealthBadge health={u.health} /><span className="text-xs text-fg-muted">{u.by} · {formatWhen(u.at)}</span></span><p className="mt-1 break-words text-fg">{u.text}</p></li>)}
          </ul>
        )}
      </CardBody>
      <Dialog open={posting} onOpenChange={setPosting}>{posting && <UpdateDialog businessId={businessId} client={names.client(businessId)} onDone={() => setPosting(false)} />}</Dialog>
    </Card>
  );
}

function UpdateDialog({ businessId, client, onDone }: { businessId: string; client: string; onDone: () => void }) {
  const [banner, setBanner] = useState<string | null>(null);
  const save = useWorkChange((w, v: ProjectUpdateInput) => w.postUpdate(v));
  const { register, handleSubmit, setError, formState: { errors } } = useForm<ProjectUpdateInput>({ resolver: zodResolver(projectUpdateSchema), defaultValues: { businessId, health: 'on_track', text: '' } });
  return (
    <DialogContent size="sm" title={`Update for ${client}`} description="Only the Amuwa team sees this."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="update" loading={save.isPending}>Post update</Button></>}>
      <form id="update" noValidate className="flex flex-col gap-4" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: 'Update posted' }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <FormError message={banner} />
        <FormField label="How is it going" error={errors.health?.message}>{(p) => <Select {...p} {...register('health')}>{options(PROJECT_HEALTH)}</Select>}</FormField>
        <FormField label="What happened" error={errors.text?.message}>{(p) => <Textarea {...p} {...register('text')} />}</FormField>
      </form>
    </DialogContent>
  );
}
