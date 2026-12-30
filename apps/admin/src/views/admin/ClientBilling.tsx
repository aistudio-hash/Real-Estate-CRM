/** One client's bill: plan, credits, charges and payments. Access is never stopped from here by itself; a person decides. */
import { useState } from 'react';
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, Plus, TriangleAlert } from 'lucide-react';
import {
  CHARGE_LABEL, chargeSchema, lateStep, PAYMENT_METHODS, paymentSchema, PLAN_DEFAULTS, planSchema, unpaid,
  type Balance, type BillEntry, type ChargeInput, type ChargeKind, type ClientAccount, type PaymentInput, type Plan, type PlanInput,
} from '@fms/shared/billing';
import { useAccounts, useBillEntries, useBillingChange } from '@/data/queries';
import { RepositoryError } from '@/data/repositories';
import type { BusinessDetail } from '@/data/types';
import { cn } from '@/lib/cn';
import { formatCount, formatDue, formatINR, todayIST } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';

export const rupees = (n: number) => formatINR(n, { compact: false });
const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export function BalancePill({ balance: b }: { balance: Balance }) {
  if (b.overdue) return <Badge tone="error"><TriangleAlert aria-hidden />{daysText(b.daysLate)} late</Badge>;
  if (b.due) return <Badge tone="info">Due {b.nextDue ? formatDue(b.nextDue) : 'now'}</Badge>;
  return <Badge tone="success"><CircleCheck aria-hidden />{b.advance ? 'Paid ahead' : 'Paid'}</Badge>;
}

type Open = { kind: 'payment' } | { kind: 'charge'; charge: ChargeKind } | { kind: 'plan' } | { kind: 'due' | 'cancel'; entry: BillEntry } | null;

export function ClientBilling({ business: b, onAccess }: { business: BusinessDetail; onAccess: () => void }) {
  const accounts = useAccounts();
  const q = useBillEntries(b.id);
  const [open, setOpen] = useState<Open>(null);
  const failed = accounts.error ?? q.error;
  if (failed) return <ErrorState body={failed.message} onRetry={() => { void accounts.refetch(); void q.refetch(); }} />;
  const a = accounts.data?.find((x) => x.businessId === b.id);
  if (!a || !q.data) return <Skeleton className="h-96" />;
  const { balance } = a, left = unpaid(q.data), step = lateStep(balance.daysLate), close = () => setOpen(null);

  return (
    <div className="flex flex-col gap-4">
      {step && b.status === 'active' && (
        <Notice tone="error" title={`${rupees(balance.overdue)} is ${daysText(balance.daysLate)} late`} body={`${step} Nothing is stopped automatically.`}
          action={balance.daysLate > 20 && <Button size="sm" variant="destructive" onClick={onAccess}>Stop access</Button>} />
      )}
      {b.status === 'suspended' && (balance.overdue
        ? <Notice tone="error" title="Access is stopped" body={`${rupees(balance.overdue)} is still late. You can restore access at any time.`} />
        : <Notice tone="success" title="Nothing is late any more" body="Access is still stopped until you restore it." action={<Button size="sm" onClick={onAccess}>Restore access</Button>} />)}

      <Card>
        <CardHeader title="Plan and balance" action={<Button size="sm" variant="secondary" onClick={() => setOpen({ kind: 'plan' })}>Change plan</Button>} />
        <CardBody>
          <dl className="grid grid-cols-3 gap-x-6 gap-y-4 text-sm max-sm:grid-cols-2">
            {([
              ['Total due', balance.advance ? `${rupees(balance.advance)} paid ahead` : rupees(balance.due)], ['Late', rupees(balance.overdue)], ['Next payment by', balance.nextDue ? formatDue(balance.nextDue) : '—'],
              [`${b.plan} plan`, `${rupees(a.monthlyFee)} a month`], ['Users', `${b.users} of ${a.userLimit}`], ['AI credits left', `${formatCount(a.creditsLeft)} (${formatCount(a.monthlyCredits)} in the plan)`],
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
        {open?.kind === 'charge' && <ChargeDialog businessId={b.id} account={a} initial={open.charge} onDone={close} />}
        {open?.kind === 'plan' && <PlanDialog business={b} account={a} onDone={close} />}
        {(open?.kind === 'due' || open?.kind === 'cancel') && <EntryDialog kind={open.kind} entry={open.entry} onDone={close} />}
      </Dialog>
    </div>
  );
}

function Notice({ tone, title, body, action }: { tone: 'error' | 'success'; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-3 rounded-md border border-default p-3 text-sm', tone === 'error' ? 'bg-error-subtle' : 'bg-success-subtle')}>
      <span className="min-w-0 flex-1 basis-60"><span className={cn('block font-semibold', tone === 'error' ? 'text-error' : 'text-success')}>{title}</span><span className="text-fg-secondary">{body}</span></span>
      {action}
    </div>
  );
}

const nameOf = (e: BillEntry) => (e.kind === 'payment' ? `Payment · ${e.method}` : CHARGE_LABEL[e.kind]);

function EntryRow({ e, left, onOpen }: { e: BillEntry; left: number; onOpen: (o: Open) => void }) {
  const paid = e.kind === 'payment', name = nameOf(e);
  const details = [formatDue(e.on), !paid && e.due && `pay by ${formatDue(e.due)}`, e.credits && `${formatCount(e.credits)} credits`, e.reference, e.note].filter(Boolean).join(' · ');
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

function ChargeDialog({ businessId, account, initial, onDone }: { businessId: string; account: ClientAccount; initial: ChargeKind; onDone: () => void }) {
  const [banner, setBanner] = useState<string | null>(null);
  const save = useBillingChange((r, v: ChargeInput) => r.addCharge(businessId, v));
  const { register, handleSubmit, setError, watch, setValue, formState: { errors } } = useForm<ChargeInput>({
    resolver: zodResolver(chargeSchema), defaultValues: { kind: initial, amount: initial === 'monthly_fee' ? account.monthlyFee : undefined, due: todayIST(new Date(Date.now() + 7 * 864e5)), credits: 0, note: '' },
  });
  const kind = watch('kind');
  const kindField = register('kind');
  return (
    <DialogContent title={initial === 'recharge' ? 'Add recharge' : 'Add bill'} description="It is added to what the client owes. No message is sent to them." footer={<Footer form="charge" label={kind === 'recharge' ? 'Add recharge' : 'Add bill'} loading={save.isPending} />}>
      <form id="charge" noValidate className="grid grid-cols-2 gap-4 max-sm:grid-cols-1" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: `${CHARGE_LABEL[v.kind]} added`, body: v.kind === 'recharge' ? `${formatCount(v.credits)} credits are ready to use` : undefined }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <div className="col-span-full empty:hidden"><FormError message={banner} /></div>
        <FormField label="What it is for" error={errors.kind?.message}>{(p) => (
          <Select {...p} {...kindField} onChange={(e) => { void kindField.onChange(e); if (e.target.value === 'monthly_fee') setValue('amount', account.monthlyFee); }}>
            {Object.entries(CHARGE_LABEL).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </Select>)}</FormField>
        <FormField label="Amount with GST (₹)" error={errors.amount?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('amount', { valueAsNumber: true })} />}</FormField>
        {kind === 'recharge' && <FormField label="AI credits to add" hint="Ready to use at once, before it is paid" error={errors.credits?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('credits', { valueAsNumber: true })} />}</FormField>}
        <FormField label="Pay by" error={errors.due?.message}>{(p) => <Input type="date" {...p} {...register('due')} />}</FormField>
        <FormField label="Note" optional={kind !== 'other'} className="col-span-full" error={errors.note?.message}>{(p) => <Input {...p} {...register('note')} />}</FormField>
      </form>
    </DialogContent>
  );
}

function PlanDialog({ business: b, account: a, onDone }: { business: BusinessDetail; account: ClientAccount; onDone: () => void }) {
  const [banner, setBanner] = useState<string | null>(null);
  const save = useBillingChange((r, v: PlanInput) => r.savePlan(b.id, v));
  const { register, handleSubmit, setError, setValue, formState: { errors } } = useForm<PlanInput>({ resolver: zodResolver(planSchema), defaultValues: { plan: b.plan, monthlyFee: a.monthlyFee, userLimit: a.userLimit, monthlyCredits: a.monthlyCredits } });
  const plan = register('plan');
  return (
    <DialogContent title="Change plan" description="Picking a plan fills in its usual figures. You can change them for this client." footer={<Footer form="plan" label="Save plan" loading={save.isPending} />}>
      <form id="plan" noValidate className="grid grid-cols-2 gap-4 max-sm:grid-cols-1" onSubmit={handleSubmit((v) => save.mutate(v, { onSuccess: () => { toast({ tone: 'success', title: 'Plan saved', body: 'Bills already added stay as they are.' }); onDone(); }, onError: onField(setError, setBanner) }))}>
        <div className="col-span-full empty:hidden"><FormError message={banner} /></div>
        <FormField label="Plan" error={errors.plan?.message}>{(p) => (
          <Select {...p} {...plan} onChange={(e) => { void plan.onChange(e); const d = PLAN_DEFAULTS[e.target.value as Plan]; setValue('monthlyFee', d.monthlyFee); setValue('userLimit', d.userLimit); setValue('monthlyCredits', d.monthlyCredits); }}>
            {Object.keys(PLAN_DEFAULTS).map((k) => <option key={k}>{k}</option>)}
          </Select>)}</FormField>
        <FormField label="Monthly fee with GST (₹)" error={errors.monthlyFee?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('monthlyFee', { valueAsNumber: true })} />}</FormField>
        <FormField label="User limit" hint={`${b.users} in use`} error={errors.userLimit?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('userLimit', { valueAsNumber: true })} />}</FormField>
        <FormField label="AI credits a month" error={errors.monthlyCredits?.message}>{(p) => <Input type="number" inputMode="numeric" {...p} {...register('monthlyCredits', { valueAsNumber: true })} />}</FormField>
      </form>
    </DialogContent>
  );
}

function EntryDialog({ kind, entry: e, onDone }: { kind: 'due' | 'cancel'; entry: BillEntry; onDone: () => void }) {
  const moving = kind === 'due';
  const [value, setValue] = useState(moving && e.due! >= todayIST() ? e.due! : '');
  const save = useBillingChange((r, v: string) => (moving ? r.changeDue(e.id, v) : r.cancel(e.id, v)));
  return (
    <DialogContent size="sm" title={moving ? 'Agree a new date' : 'Cancel this entry?'}
      description={moving ? `${nameOf(e)}, ${rupees(e.amount)}. Pay by was ${formatDue(e.due!)}.` : `${nameOf(e)}, ${rupees(e.amount)}. Use this only for a mistake. It stays on the list but no longer counts${e.credits ? ', and its credits are taken back' : ''}.`}
      footer={<><DialogClose asChild><Button variant="secondary">Close</Button></DialogClose>
        <Button variant={moving ? 'primary' : 'destructive'} loading={save.isPending} disabled={moving ? !value : value.trim().length < 5}
          onClick={() => save.mutate(value, { onSuccess: () => { toast({ tone: 'success', title: moving ? `Moved to ${formatDue(value)}` : 'Entry cancelled' }); onDone(); } })}>{moving ? 'Save new date' : 'Cancel entry'}</Button></>}>
      <FormField label={moving ? 'Pay by' : 'Reason'} hint={moving ? undefined : 'At least 5 characters. Saved in the audit log.'} error={save.error?.message}>
        {(p) => <Input type={moving ? 'date' : 'text'} min={moving ? todayIST() : undefined} value={value} onChange={(ev) => setValue(ev.target.value)} {...p} />}
      </FormField>
    </DialogContent>
  );
}
