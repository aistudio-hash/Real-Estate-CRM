import { useState, type ReactNode } from 'react';
import { Copy, ExternalLink, MessageSquareText, Trash2 } from 'lucide-react';
import { mayWorkFor } from '@fms/shared/billing';
import { answerError, businessFrom, isFilled, linesOf, ONBOARDING, reminderText, setupTasks, tally, type OnboardingLine } from '@fms/shared/onboarding';
import { NotebookPen } from '@/components/ui/icons';
import { isConnected } from '@/data/connected';
import { useWorkPeople, useOnboardingChange, useOnboardingFiles, useOnboardingForms } from '@/data/queries';
import type { OnboardingForm } from '@/data/types';
import { Link } from '@/lib/router';
import { cn } from '@/lib/cn';
import { formatWhen } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { confirmAction, EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Select, Textarea } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { PageHeader } from '@/components/ui/page-header';

const nameOf = (f: OnboardingForm) => String(f.answers.v['biz.name'] || 'No name yet');
const linkTo = (code = '') => `${window.location.origin}/client-onboarding${code && `#${code}`}`;
async function copy(text: string, title: string) {
  try { await navigator.clipboard.writeText(text); toast({ tone: 'success', title }); } catch { toast({ tone: 'error', title: 'Could not copy', body: text }); }
}

const Status = ({ form: f }: { form: OnboardingForm }) => (f.approved ? <Badge tone="success">Workspace created</Badge> : f.sentAt ? <Badge tone="warning">Ready to check</Badge> : <Badge>Client is filling</Badge>);

/** Super Admin: every new client's answers in one place, what is still missing, and turning a finished form into a business. */
export function OnboardingPage() {
  const q = useOnboardingForms();
  const [id, setId] = useState('');
  const forms = q.data ?? [], form = forms.find((f) => f.id === id) ?? forms[0];
  return (
    <div className="fms-page">
      <PageHeader title="Client onboarding" description="Everything you need from each new client, in one place. One link works for every client."
        actions={<><a className={buttonVariants({ variant: 'secondary' })} href="/client-onboarding" target="_blank" rel="noreferrer"><ExternalLink />Open the form</a>
          <Button onClick={() => void copy(linkTo(), 'Link copied. Send it to your client.')}><Copy />Copy the link</Button></>} />
      {q.isPending ? <div role="status" aria-label="Loading forms" className="flex flex-col gap-4"><Skeleton className="h-24" /><Skeleton className="h-96" /></div>
        : q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} />
        : !form ? <Card><EmptyState icon={<NotebookPen />} title="No client has started a form yet" body="Copy the link and send it to a new client. Their answers show up here while they type." /></Card> : (
          <>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
              {forms.map((f) => { const t = tally(f.answers); return (
                <li key={f.id}><button type="button" aria-pressed={f === form} onClick={() => setId(f.id)}
                  className={cn('flex w-full flex-col gap-2 rounded-lg border bg-surface p-4 text-left transition-colors transition-fms', f === form ? 'border-accent ring-1 ring-accent' : 'border-default hover:border-strong')}>
                  <span className="flex w-full items-center justify-between gap-2"><span className="truncate font-semibold text-fg">{nameOf(f)}</span><Status form={f} /></span>
                  <span className="h-1.5 w-full overflow-hidden rounded-full bg-sunken"><span className="block h-full rounded-full bg-accent" style={{ width: `${t.percent}%` }} /></span>
                  <span className="flex w-full justify-between text-xs text-fg-muted"><span>{t.percent}% complete</span><span>{t.missing} missing</span></span>
                </button></li>
              ); })}
            </ul>
            <Client key={form.id} form={form} />
          </>
        )}
    </div>
  );
}

function Client({ form: f }: { form: OnboardingForm }) {
  const [show, setShow] = useState<'all' | 'missing'>('all');
  const [dialog, setDialog] = useState<'remind' | 'approve' | null>(null);
  const remove = useOnboardingChange((repo, id: string) => repo.remove(id));
  const t = tally(f.answers);
  const drop = async () => {
    if (await confirmAction({ title: `Remove the form of ${nameOf(f)}?`, body: `All answers and files in it are deleted for good.${f.approved ? ' The workspace stays.' : ''}`, confirmLabel: 'Remove form' }))
      remove.mutate(f.id, { onSuccess: () => toast({ tone: 'success', title: 'Form removed' }), onError: (e) => toast({ tone: 'error', title: 'Not removed', body: e.message }) });
  };
  return (
    <Card>
      <CardBody className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-fg">{nameOf(f)}</h3>
            <p className="text-sm text-fg-secondary">{t.ok} of {t.all} needed answers are in. {t.missing} missing, {t.later} promised for later.</p>
            <p className="text-sm text-fg-muted">{f.sentAt ? `Sent ${formatWhen(f.sentAt)}. ` : ''}Last changed {formatWhen(f.updatedAt)}.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={drop} loading={remove.isPending}><Trash2 />Remove</Button>
            <Button variant="secondary" disabled={f.approved || !(t.missing + t.later)} onClick={() => setDialog('remind')}><MessageSquareText />Write a reminder</Button>
            {f.businessId ? <Link className={buttonVariants()} to={`/admin/businesses/${f.businessId}`}>Open the business</Link>
              : !f.approved && <Button disabled={!f.sentAt} aria-describedby={f.sentAt ? undefined : 'approve-why'} onClick={() => setDialog('approve')}>Approve and create workspace</Button>}
          </div>
        </div>
        {!f.sentAt && <p id="approve-why" className="-mt-2 text-sm text-fg-muted">You can approve once the client presses “Send my details”.</p>}
        <Segmented label="Show" value={show} onChange={setShow} className="self-start" options={[{ value: 'all', label: 'All answers' }, { value: 'missing', label: 'Only what is missing' }]} />
        <Answers form={f} missingOnly={show === 'missing'} />
      </CardBody>
      <Dialog open={dialog !== null} onOpenChange={(o) => { if (!o) setDialog(null); }}>
        {dialog === 'remind' && <Reminder form={f} />}
        {dialog === 'approve' && <Approve form={f} onDone={() => setDialog(null)} />}
      </Dialog>
    </Card>
  );
}

/** Everything the client wrote, section by section. Read-only. */
function Answers({ form: f, missingOnly }: { form: OnboardingForm; missingOnly?: boolean }) {
  const files = useOnboardingFiles(f.id);
  const sections = ONBOARDING.map((s, i) => ({ s, i, t: tally(f.answers, s), lines: linesOf(f.answers, s).filter((l) => !missingOnly || l.state === 'missing' || l.state === 'later') })).filter((x) => x.lines.length);
  return (
    <>
      {files.isError && <ErrorState title="The files can’t be opened right now" body={files.error.message} onRetry={() => files.refetch()} />}
      {!sections.length && <p className="text-fg-secondary">Nothing is missing.</p>}
      {sections.map(({ s, i, t: part, lines }) => (
        <section key={s.id} className="border-t border-subtle pt-5">
          <div className="flex flex-wrap items-center gap-3"><h4 className="font-semibold text-fg">{i + 1}. {s.title}</h4>
            {part.missing ? <Badge tone="error">{part.missing} missing</Badge> : part.later ? <Badge tone="warning">{part.later} later</Badge> : <Badge tone="success">Complete</Badge>}</div>
          <p className="text-xs text-fg-muted">Goes to: {s.goesTo}</p>
          {[...new Set(lines.map((l) => l.group))].map((g) => (
            <div key={g} className="mt-3">
              {g && <p className="text-sm font-semibold text-fg">{g}</p>}
              <dl className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-6 gap-y-3 pt-1">
                {lines.filter((l) => l.group === g).map((l) => <div key={l.key} className="min-w-0"><dt className="text-xs text-fg-muted">{l.label}</dt><dd className="whitespace-pre-line break-words text-sm text-fg"><Answer line={l} links={files.data ?? {}} /></dd></div>)}
              </dl>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

/** The client's answers again on its own page, where the people setting it up look for them. */
export function SetupAnswers({ businessId }: { businessId: string }) {
  const q = useOnboardingForms(), form = q.data?.find((f) => f.businessId === businessId);
  return (
    <Card>
      <CardHeader title="Set-up answers" description="What the client wrote in the onboarding form" />
      <CardBody className="flex flex-col gap-5">
        {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : q.isPending ? <Skeleton className="h-60" />
          : form ? <Answers form={form} /> : <EmptyState icon={<NotebookPen />} title="No onboarding form" body="This client was not created from the onboarding form." />}
      </CardBody>
    </Card>
  );
}

const DATES: Partial<Record<OnboardingLine['field']['type'], (v: string) => string>> = {
  date: (v) => new Date(`${v}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
  month: (v) => new Date(`${v}-01T00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
  time: (v) => new Date(`2026-01-01T${v}`).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
};
function Answer({ line: { state, value, field }, links }: { line: OnboardingLine; links: Record<string, string> }): ReactNode {
  if (state === 'later') return <Badge tone="warning">Client will send later</Badge>;
  if (!isFilled(value)) return state === 'missing' ? <Badge tone="error">Missing</Badge> : <span className="text-fg-muted">Not given</span>;
  if (typeof value === 'string') {
    const nice = DATES[field.type]?.(value);
    return <>{nice && nice !== 'Invalid Date' ? nice : value}{answerError(field, value) && <Badge tone="error" className="ml-2">Check this</Badge>}</>;
  }
  if (field.type !== 'file') return value!.join(', ');
  return <ul>{value!.map((x) => typeof x === 'object' && <li key={x.f}>{links[x.f] ? <a className="text-accent-subtle-fg underline underline-offset-4" href={links[x.f]}>{x.n}</a> : x.n}</li>)}</ul>;
}

function Reminder({ form: f }: { form: OnboardingForm }) {
  const [text, setText] = useState(() => reminderText(f.answers, linkTo(f.code)));
  return (
    <DialogContent title="Reminder for the client" description="Change anything you like, then copy it into WhatsApp. The link opens this client’s own form, so send it to them only." size="lg"
      footer={<><DialogClose asChild><Button variant="secondary">Close</Button></DialogClose><Button onClick={() => void copy(text, 'Message copied')}><Copy />Copy message</Button></>}>
      <FormField label="Message">{(p) => <Textarea {...p} rows={14} value={text} onChange={(e) => setText(e.target.value)} />}</FormField>
    </DialogContent>
  );
}

function Approve({ form: f, onDone }: { form: OnboardingForm; onDone: () => void }) {
  const board = isConnected('work'), { ownerEmail: owner, gstin } = businessFrom(f.answers), t = tally(f.answers);
  const [lead, setLead] = useState('');
  const approve = useOnboardingChange((repo) => repo.approve(f.id, 'Standard', lead || undefined));
  return (
    <DialogContent title={`Create the workspace of ${nameOf(f)}?`} size="md"
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
        <Button loading={approve.isPending} onClick={() => approve.mutate(undefined, { onSuccess: () => { toast({ tone: 'success', title: `${nameOf(f)} is created`, body: board ? 'The set-up tasks are on the task board.' : undefined }); onDone(); } })}>Create workspace</Button></>}>
      <div className="flex flex-col gap-4 text-sm text-fg-secondary">
        <FormError message={approve.error?.message ?? null} />
        <p>This makes the business and fills in what the client wrote: owner, office hours, languages{gstin && ', GST number'} and lead sharing. The client can’t change the form after that.</p>
        {t.missing + t.later > 0 && <p className="font-semibold text-warning">{t.missing} missing, {t.later} promised for later. {board ? 'Getting these answers is the first task.' : 'Ask the client for these answers.'}</p>}
        <p>Team logins, projects, lead sources and messages are not created by this. {board ? `Your team gets ${setupTasks(f.answers).length} tasks for that work, due within 7 days.` : 'Add them from the answers here.'}</p>
        <p>{owner ? <>The owner gets an email invite to sign in, at <strong className="break-words text-fg">{owner}</strong>. Nobody else gets a message.</> : 'No owner email was given, so nobody gets an invite yet.'}</p>
        {board && <SetupPerson value={lead} onChange={setLead} />}
      </div>
    </DialogContent>
  );
}

/** Billing people have no task board, so they are not offered. A project person gets the new client on their list. */
function SetupPerson({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const team = useWorkPeople();
  return (
    <FormField label="Who sets up this client?" optional hint="They get all the set-up tasks. You can hand single tasks to others later." error={team.error?.message}>
      {(p) => <Select {...p} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Choose later</option>{(team.data ?? []).filter((m) => mayWorkFor(m, null)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}
    </FormField>
  );
}
