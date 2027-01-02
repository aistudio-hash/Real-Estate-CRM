/** One client's bill: plan, credits, charges and payments. Access is never stopped from here by itself; a person decides. */
import { useState } from 'react';
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, Plus, TriangleAlert } from 'lucide-react';
import {
  CHARGE_LABEL, chargeSchema, dayAfter, lateStep, monthEnd, PACKAGE, PAYMENT_METHODS, paymentSchema, planSchema, potOf, POTS, priceOf, renewalOf, renewSchema, unpaid,
  type Balance, type BillEntry, type ChargeInput, type ChargeKind, type ClientAccount, type PaymentInput, type PlanInput, type RechargeRequest, type RenewInput,
} from '@fms/shared/billing';
import { hereLink, siteOf } from '@/data/clientSites';
import { Link } from '@/lib/router';
import { useAccounts, useBillEntries, useBillingChange, useRechargeRequests } from '@/data/queries';
import { RepositoryError } from '@/data/repositories';
import type { BusinessDetail } from '@/data/types';
import { cn } from '@/lib/cn';
import { formatCount, formatDue, formatINR, todayIST } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { inUnit, PackageFacts, RenewalPill, UsageBars } from '@/components/domain/PackageUsage';
import { requestText } from '@/views/workspace/PlanPage';

export const rupees = (n: number) => formatINR(n, { compact: false });
const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export function BalancePill({ balance: b }: { balance: Balance }) {
  if (b.overdue) return <Badge tone="error"><TriangleAlert aria-hidden />{daysText(b.daysLate)} late</Badge>;
  if (b.due) return <Badge tone="info">Due {b.nextDue ? formatDue(b.nextDue) : 'now'}</Badge>;
  return <Badge tone="success"><CircleCheck aria-hidden />{b.advance ? 'Paid ahead' : 'Paid'}</Badge>;
}

type Open = { kind: 'payment' } | { kind: 'charge'; charge: ChargeKind; asked?: RechargeRequest } | { kind: 'plan' } | { kind: 'renew' } | { kind: 'due' | 'cancel'; entry: BillEntry } | { kind: 'decline'; asked: RechargeRequest } | null;

export function ClientBilling({ business: b, onAccess }: { business: BusinessDetail; onAccess?: () => void }) {
  const accounts = useAccounts();
  const q = useBillEntries(b.id);
  const asked = useRechargeRequests().data?.filter((r) => r.businessId === b.id && r.status === 'waiting') ?? [];
  const [open, setOpen] = useState<Open>(null);
  const failed = accounts.error ?? q.error;
  if (failed) return <ErrorState body={failed.message} onRetry={() => { void accounts.refetch(); void q.refetch(); }} />;
  const a = accounts.data?.find((x) => x.businessId === b.id);
  if (!accounts.data || !q.data) return <Skeleton className="h-96" />;
  if (!a) return (
    <Card>
      <EmptyState title="No package yet" body="Nothing is counted against a limit and there are no bills. Starting a package does not stop or change anything the client uses now." action={<Button onClick={() => setOpen({ kind: 'renew' })}>Start package</Button>} />
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>{open && <RenewDialog business={b} onDone={() => setOpen(null)} />}</Dialog>
    </Card>
  );
  const { balance } = a, left = unpaid([...q.data].reverse()), step = lateStep(balance.daysLate, !!onAccess), close = () => setOpen(null), renewal = renewalOf(a.endsOn, todayIST()), site = siteOf(b.id);

  return (
    <div className="flex flex-col gap-4">
      {step && b.status === 'active' && (
        <Notice tone="error" title={`${rupees(balance.overdue)} is ${daysText(balance.daysLate)} late`} body={`${step} Nothing is stopped automatically.`}
          action={balance.daysLate > 20 && renewal.state !== 'ended' && onAccess && <Button size="sm" variant="destructive" onClick={onAccess}>Stop access</Button>} />
      )}
      {b.status === 'suspended' && (balance.overdue
        ? <Notice tone="error" title="Access is stopped" body={`${rupees(balance.overdue)} is still late. ${waiting(b)} You can restore access at any time.`} />
        : <Notice tone="success" title="Nothing is late any more" body={`${waiting(b)} Access is still stopped until you restore it.`} action={onAccess && <Button size="sm" onClick={onAccess}>Restore access</Button>} />)}
      {renewal.state !== 'active' && b.status === 'active' && (
        <Notice tone={renewal.state === 'ended' ? 'error' : 'warning'} title={renewal.state === 'ended' ? `The package ended on ${formatDue(a.endsOn)}` : `The package ends on ${formatDue(a.endsOn)}`}
          body={renewal.state === 'ended' ? `The client can still work. Renew it${onAccess ? ', or stop access' : ''}. New leads are saved either way.` : 'The client sees a reminder in the CRM. No message is sent.'}
          action={renewal.state === 'ended' && onAccess && <Button size="sm" variant="destructive" onClick={onAccess}>Stop access</Button>} />
      )}
      {asked.map((r) => (
        <Notice key={r.id} tone="warning" title={`The client asks for a recharge: ${requestText(r)}`} body={[`Asked on ${formatDue(r.on)}.`, r.note].filter(Boolean).join(' ')}
          action={<span className="flex gap-2"><Button size="sm" onClick={() => setOpen({ kind: 'charge', charge: POTS[r.pot].charge, asked: r })}>Add it</Button><Button size="sm" variant="secondary" onClick={() => setOpen({ kind: 'decline', asked: r })}>Decline</Button></span>} />
      ))}

      <Card>
        <CardHeader title={<span className="flex flex-wrap items-center gap-2">Package<RenewalPill renewal={renewal} /></span>} className="flex-wrap" action={<span className="flex flex-wrap items-center gap-2"><Button size="sm" variant="secondary" onClick={() => setOpen({ kind: 'plan' })}>Change package</Button><Button size="sm" onClick={() => setOpen({ kind: 'renew' })}>Renew</Button></span>} />
        <CardBody className="flex flex-col gap-6"><PackageFacts p={{ ...a, users: { used: b.users, included: a.userLimit } }} /><UsageBars usage={a.usage} />{site && <Link to={hereLink(site)} className={cn(buttonVariants({ variant: 'secondary' }), 'self-start')}>Open the client’s website</Link>}</CardBody>
      </Card>

      <Card>
        <CardHeader title="Balance" />
        <CardBody>
          <dl className="grid grid-cols-3 gap-x-6 gap-y-4 text-sm max-sm:grid-cols-2">
            {([
              ['Total due', balance.advance ? `${rupees(balance.advance)} paid ahead` : rupees(balance.due)], ['Late', rupees(balance.overdue)], ['Next payment by', balance.nextDue ? formatDue(balance.nextDue) : '—'],
              ['Monthly fee', rupees(a.monthlyFee)],
            ] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="tabular mt-0.5 break-words font-semibold text-fg">{v}</dd></div>)}
          </dl>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Bills and payments" description="Payments settle the oldest bill first. Amounts include GST." className="flex-wrap" />
        <div className="flex flex-wrap gap-2 px-5 pt-3 max-sm:px-4">
          <Button size="sm" onClick={() => setOpen({ kind: 'payment' })}>Record payment</Button>
          <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: 'charge', charge: 'recharge' })}><Plus />Recharge</Button>
          <Button size="sm" variant="secondary" onClick={() => setOpen({ kind: 'charge', charge: 'monthly_fee' })}><Plus />Bill</Button>
        </div>
        {!q.data.length ? <EmptyState title="No bills yet" body="Add the set-up fee or the first monthly fee." /> : (
          <ul className="mt-3 divide-y divide-subtle border-t border-subtle">
            {q.data.map((e) => <EntryRow key={e.id} e={e} left={left.get(e.id) ?? 0} onOpen={setOpen} />)}
          </ul>
        )}
      </Card>

      <Dialog open={!!open} onOpenChange={(o) => !o && close()}>
        {open?.kind === 'payment' && <PaymentDialog businessId={b.id} due={balance.due} onDone={close} />}
        {open?.kind === 'charge' && <ChargeDialog businessId={b.id} account={a} initial={open.charge} asked={open.asked} onDone={close} />}
        {open?.kind === 'renew' && <RenewDialog business={b} account={a} onDone={close} />}
        {open?.kind === 'plan' && <PlanDialog business={b} account={a} onDone={close} />}
        {open?.kind === 'decline' && <DeclineDialog asked={open.asked} onDone={close} />}
        {(open?.kind === 'due' || open?.kind === 'cancel') && <EntryDialog kind={open.kind} entry={open.entry} onDone={close} />}
      </Dialog>
    </div>
  );
}

const NOTICE = { error: ['bg-error-subtle', 'text-error'], warning: ['bg-warning-subtle', 'text-warning'], success: ['bg-success-subtle', 'text-success'] } as const;
const waiting = (b: BusinessDetail) => (b.leadsWaiting ? `${formatCount(b.leadsWaiting)} new leads are saved and waiting.` : 'New leads are still saved.');
const added = (e: BillEntry) => { const pot = potOf(e.kind); return pot && e.credits && `adds ${inUnit(pot, e.credits)}${pot === 'calls' ? ' credit' : ` ${POTS[pot].unit}`}`; };
function Notice({ tone, title, body, action }: { tone: keyof typeof NOTICE; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3 rounded-md border border-default p-3 text-sm', NOTICE[tone][0])}>
      <span className="min-w-0 flex-1 basis-60"><span className={cn('block font-semibold', NOTICE[tone][1])}>{title}</span><span className="text-fg-secondary">{body}</span></span>
      {action}
    </div>
  );
}

const nameOf = (e: BillEntry) => (e.kind === 'payment' ? `Payment · ${e.method}` : e.kind === 'other' && e.note ? e.note : CHARGE_LABEL[e.kind]);

function EntryRow({ e, left, onOpen }: { e: BillEntry; left: number; onOpen: (o: Open) => void }) {
  const paid = e.kind === 'payment', name = nameOf(e);
  const details = [formatDue(e.on), !paid && e.due && `pay by ${formatDue(e.due)}`, added(e), e.reference, e.kind !== 'other' && e.note].filter(Boolean).join(' · ');
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 max-sm:px-4">
      <span className="min-w-0 flex-1 basis-52">
        <span className={cn('block text-sm font-semibold text-fg', e.cancelled && 'line-through')}>{name}</span>
        <span className="block break-words text-xs text-fg-muted">{details}</span>
        {e.cancelled && <span className="block text-xs text-fg-secondary">Cancelled: {e.cancelled}</span>}
      </span>
      {!e.cancelled && !paid && (left === 0 ? <Badge tone="success">Paid</Badge> : <Badge tone={e.due! < todayIST() ? 'error' : 'info'}>{left < e.amount ? `${rupees(left)} left` : 'Not paid'}</Badge>)}
      <span className={cn('tabular text-right text-sm font-semibold', paid && 'text-success', e.cancelled && 'text-fg-muted line-through')}>{paid ? '+' : ''}{rupees(e.amount)}</span>
      {!e.cancelled && (
        <span className="flex gap-1">
          {left > 0 && <Button size="sm" variant="ghost" aria-label={`Change date: ${name}, ${rupees(e.amount)}`} onClick={() => onOpen({ kind: 'due', entry: e })}>Change date</Button>}
          <Button size="sm" variant="ghost" aria-label={`Cancel entry: ${name}, ${rupees(e.amount)}`} onClick={() => onOpen({ kind: 'cancel', entry: e })}>Cancel entry</Button>
        </span>
      )}
    </li>
  );
}

/** Puts a server message on its field; anything else is shown above the form. */
export function onField<T extends FieldValues>(setError: UseFormSetError<T>, setBanner: (m: string | null) => void) {
  return (e: Error) => { if (e instanceof RepositoryError && e.field) setError(e.field as Path<T>, { message: e.message }); else setBanner(e.message); };
}
const Footer = ({ form, label, loading }: { form: string; label: string; loading: boolean }) => (
  <><DialogClose asChild><Button variant="secondary">Close</Button></DialogClose><Button type="submit" form={form} loading={loading}>{label}</Button></>
);

function PaymentDialog({ businessId, due, onDone }: { businessId: string; due: number; onDone: () => void }) {
  const [banner, setBanner] = useState<string | null>(null);
  const save = useBillingChange((r, v: PaymentInput) => r.addPayment(businessId, v));
  const { register, handleSubmit, setError, formState: { errors } } = useForm<PaymentInput>({ resolver: zodResolver(paymentSchema), defaultValues: { amount: due || undefined, on: todayIST(), method: 'UPI', reference: '', note: '' } });
  return (
    <DialogContent title="Record payment" description="Enter money you have already received. This does not collect a payment." footer={<Footer form="payment" label="Record payment" loading={save.isPending} />}>
      <form id="payment" noValidate className="grid grid-cols-2 gap-4 max-sm:grid-cols-1" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: `${rupees(v.amount)} recorded` }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <div className="col-span-full empty:hidden"><FormError message={banner} /></div>
        <FormField label="Amount received (₹)" hint={due ? `${rupees(due)} is due` : undefined} error={errors.amount?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('amount', { valueAsNumber: true })} />}</FormField>
        <FormField label="Received on" error={errors.on?.message}>{(p) => <Input type="date" max={todayIST()} {...p} {...register('on')} />}</FormField>
        <FormField label="How it was paid" error={errors.method?.message}>{(p) => <Select {...p} {...register('method')}>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</Select>}</FormField>
        <FormField label="Reference" optional hint="UPI, bank or cheque number" error={errors.reference?.message}>{(p) => <Input autoComplete="off" {...p} {...register('reference')} />}</FormField>
        <FormField label="Note" optional className="col-span-full" error={errors.note?.message}>{(p) => <Input {...p} {...register('note')} />}</FormField>
      </form>
    </DialogContent>
  );
}

function ChargeDialog({ businessId, account, initial, asked, onDone }: { businessId: string; account: ClientAccount; initial: ChargeKind; asked?: RechargeRequest; onDone: () => void }) {
  const [banner, setBanner] = useState<string | null>(null);
  const save = useBillingChange((r, v: ChargeInput) => r.addCharge(businessId, v, asked && potOf(v.kind) === asked.pot ? asked.id : undefined));
  const { register, handleSubmit, setError, watch, setValue, formState: { errors } } = useForm<ChargeInput>({
    resolver: zodResolver(chargeSchema), defaultValues: { kind: initial, amount: initial === 'monthly_fee' ? account.monthlyFee : asked ? priceOf(asked.pot, asked.quantity) ?? undefined : undefined, due: todayIST(new Date(Date.now() + 7 * 864e5)), credits: asked?.quantity ?? 0, note: '' },
  });
  const kind = watch('kind'), pot = potOf(kind);
  const kindField = register('kind');
  return (
    <DialogContent title={potOf(initial) ? 'Add recharge' : 'Add bill'} description="It is added to what the client owes. No message is sent to them." footer={<Footer form="charge" label={pot ? 'Add recharge' : 'Add bill'} loading={save.isPending} />}>
      <form id="charge" noValidate className="grid grid-cols-2 gap-4 max-sm:grid-cols-1" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: `${CHARGE_LABEL[v.kind]} added`, body: potOf(v.kind) ? 'Ready to use at once.' : undefined }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <div className="col-span-full empty:hidden"><FormError message={banner} /></div>
        <FormField label="What it is for" error={errors.kind?.message}>{(p) => (
          <Select {...p} {...kindField} onChange={(e) => { void kindField.onChange(e); if (e.target.value === 'monthly_fee') setValue('amount', account.monthlyFee); }}>
            {Object.entries(CHARGE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>)}</FormField>
        <FormField label="Amount with GST (₹)" hint={pot === 'messages' ? 'The price of extra messages is not fixed yet' : undefined} error={errors.amount?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('amount', { valueAsNumber: true })} />}</FormField>
        {pot && <FormField label={pot === 'calls' ? 'Credit to add (₹)' : pot === 'pages' ? 'Pages to add' : 'Messages to add'} hint="Ready to use at once, before it is paid" error={errors.credits?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('credits', { valueAsNumber: true })} />}</FormField>}
        <FormField label="Pay by" error={errors.due?.message}>{(p) => <Input type="date" {...p} {...register('due')} />}</FormField>
        <FormField label="Note" optional={kind !== 'other'} className="col-span-full" error={errors.note?.message}>{(p) => <Input {...p} {...register('note')} />}</FormField>
      </form>
    </DialogContent>
  );
}

function PlanDialog({ business: b, account: a, onDone }: { business: BusinessDetail; account: ClientAccount; onDone: () => void }) {
  const [banner, setBanner] = useState<string | null>(null);
  const save = useBillingChange((r, v: PlanInput) => r.savePlan(b.id, v));
  const { register, handleSubmit, setError, formState: { errors } } = useForm<PlanInput>({
    resolver: zodResolver(planSchema),
    defaultValues: { monthlyFee: a.monthlyFee, userLimit: a.userLimit, messages: a.usage.messages.included, calls: a.usage.calls.included, pages: a.usage.pages.included, crocodialUsers: a.crocodialUsers.included },
  });
  const number = (name: keyof PlanInput, label: string, hint?: string) => (
    <FormField label={label} hint={hint} error={errors[name]?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register(name, { valueAsNumber: true })} />}</FormField>
  );
  return (
    <DialogContent title="Change package" description="Only for this client. It counts at once, also for the month that is running." footer={<Footer form="plan" label="Save package" loading={save.isPending} />}>
      <form id="plan" noValidate className="grid grid-cols-2 gap-4 max-sm:grid-cols-1" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: 'Package saved', body: 'Bills already added stay as they are.' }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <div className="col-span-full empty:hidden"><FormError message={banner} /></div>
        {number('monthlyFee', 'Monthly fee with GST (₹)')}
        {number('userLimit', 'User limit', `${b.users} in use, the admin included`)}
        {number('messages', 'WhatsApp messages a month')}
        {number('calls', 'AI calling credit a month (₹)')}
        {number('pages', 'Project pages on the website')}
        {number('crocodialUsers', 'Crocodial calling users')}
      </form>
    </DialogContent>
  );
}

function RenewDialog({ business: b, account: a, onDone }: { business: BusinessDetail; /** None: this starts the first package. */ account?: ClientAccount; onDone: () => void }) {
  const [banner, setBanner] = useState<string | null>(null);
  const save = useBillingChange((r, v: RenewInput) => r.renew(b.id, v));
  // Renewed in time: the next period follows this one. Renewed late: it starts today.
  const next = a ? dayAfter(a.endsOn) : todayIST(), start = next < todayIST() ? todayIST() : next;
  const week = todayIST(new Date(Date.now() + 7 * 864e5)); // like every other bill: never late the day after it is added
  const { register, handleSubmit, setError, setValue, formState: { errors } } = useForm<RenewInput>({ resolver: zodResolver(renewSchema), defaultValues: { startsOn: start, endsOn: monthEnd(start), amount: a?.monthlyFee ?? PACKAGE.monthlyFee, due: start > week ? start : week } });
  const field = register('startsOn');
  return (
    <DialogContent title={a ? 'Renew the package' : 'Start the package'} description={a ? 'Messages and calling credit start again on the start date. Recharges stay. The fee is added to the client’s bills, unless you already added one for that month.' : 'It starts with the usual limits, which you can change afterwards. Messages are counted from the start date, and the fee is added to the client’s bills.'}
      footer={<Footer form="renew" label={a ? 'Renew' : 'Start package'} loading={save.isPending} />}>
      <form id="renew" noValidate className="grid grid-cols-2 gap-4 max-sm:grid-cols-1" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: `${a ? 'Renewed' : 'Started'} until ${formatDue(v.endsOn)}`, body: b.status === 'suspended' ? 'Access is still stopped. Restore it when you are ready.' : undefined }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <div className="col-span-full empty:hidden"><FormError message={banner} /></div>
        <FormField label="Starts on" error={errors.startsOn?.message}>{(p) => <Input type="date" {...p} {...field} onChange={(e) => { void field.onChange(e); if (e.target.value) setValue('endsOn', monthEnd(e.target.value)); }} />}</FormField>
        <FormField label="Ends on" error={errors.endsOn?.message}>{(p) => <Input type="date" {...p} {...register('endsOn')} />}</FormField>
        <FormField label="Fee with GST (₹)" error={errors.amount?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('amount', { valueAsNumber: true })} />}</FormField>
        <FormField label="Pay by" error={errors.due?.message}>{(p) => <Input type="date" {...p} {...register('due')} />}</FormField>
      </form>
    </DialogContent>
  );
}

function DeclineDialog({ asked: r, onDone }: { asked: RechargeRequest; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const decline = useBillingChange((repo, why: string) => repo.decline(r.id, why));
  return (
    <DialogContent size="sm" title="Decline this recharge?" description={`${requestText(r)}. Nothing is added and there is no bill.`}
      footer={<><DialogClose asChild><Button variant="secondary">Close</Button></DialogClose>
        <Button variant="destructive" loading={decline.isPending} disabled={reason.trim().length < 5} onClick={() => decline.mutate(reason, { onSuccess: () => { toast({ tone: 'success', title: 'Declined. The client can read why' }); onDone(); } })}>Decline recharge</Button></>}>
      <FormField label="Why not" hint="The client reads this on their Plan & usage page. At least 5 characters." error={decline.error?.message}>
        {(p) => <Input autoComplete="off" maxLength={200} value={reason} onChange={(ev) => setReason(ev.target.value)} {...p} />}
      </FormField>
    </DialogContent>
  );
}

function EntryDialog({ kind, entry: e, onDone }: { kind: 'due' | 'cancel'; entry: BillEntry; onDone: () => void }) {
  const moving = kind === 'due';
  const [value, setValue] = useState(moving && e.due! >= todayIST() ? e.due! : '');
  const save = useBillingChange((r, v: string) => (moving ? r.changeDue(e.id, v) : r.cancel(e.id, v)));
  return (
    <DialogContent size="sm" title={moving ? 'Agree a new date' : 'Cancel this entry?'}
      description={moving ? `${nameOf(e)}, ${rupees(e.amount)}. Pay by was ${formatDue(e.due!)}.` : `${nameOf(e)}, ${rupees(e.amount)}. Use this only for a mistake. It stays on the list but no longer counts${e.credits ? ', and what it added is taken back' : ''}.`}
      footer={<><DialogClose asChild><Button variant="secondary">Close</Button></DialogClose>
        <Button variant={moving ? 'primary' : 'destructive'} loading={save.isPending} disabled={moving ? !value : value.trim().length < 5}
          onClick={() => save.mutate(value, { onSuccess: () => { toast({ tone: 'success', title: moving ? `Moved to ${formatDue(value)}` : 'Entry cancelled' }); onDone(); } })}>{moving ? 'Save new date' : 'Cancel entry'}</Button></>}>
      <FormField label={moving ? 'Pay by' : 'Reason'} hint={moving ? undefined : 'At least 5 characters. Saved in the audit log.'} error={save.error?.message}>
        {(p) => <Input type={moving ? 'date' : 'text'} min={moving ? todayIST() : undefined} value={value} onChange={(ev) => setValue(ev.target.value)} {...p} />}
      </FormField>
    </DialogContent>
  );
}
