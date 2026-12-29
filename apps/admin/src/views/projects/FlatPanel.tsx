/** One flat: its price, hold and booking, with the forms to hold, book, record money, set dates and tick off papers. */
import { useDeferredValue, useState, type FormEvent, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, CircleDashed, Clock, Lock, TriangleAlert } from 'lucide-react';
import { Link } from '@/lib/router';
import { IndianRupee, KeyRound } from '@/components/ui/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CardBody } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/controls';
import { confirmAction, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, SearchField, Select, Textarea } from '@/components/ui/input';
import { FLAT_DOCUMENTS, instalmentStates, received } from '@/data/flats';
import { useFlatChange, useLeads, useTeam } from '@/data/queries';
import { RepositoryError, type FlatRepository } from '@/data/repositories';
import { flatBookingSchema, flatPaymentSchema, type FlatBookingInput, type FlatPaymentInput } from '@/data/schemas';
import type { Flat, FlatBooking, FlatInstalment, FlatStatus, ID } from '@/data/types';
import { cn } from '@/lib/cn';
import { env } from '@/lib/env';
import { formatCount, formatDue, formatINR, formatWhen, todayIST } from '@/lib/format';
import { actsAsBusinessAdmin, useSession } from '@/store/session';

const real = env.data === 'api';
export const STATUS_LABEL: Record<FlatStatus, string> = { free: 'Free', hold: 'On hold', sold: 'Sold' };
/** "15 Feb", with the year when it is not this year's. */
export const dayOf = (ymd: string) => formatDue(ymd) + (ymd.slice(0, 4) === todayIST().slice(0, 4) ? '' : ` ${ymd.slice(0, 4)}`);
/** The end of a hold is today or tomorrow. */
const untilWhen = (iso: string) => { const w = formatWhen(iso); return todayIST(new Date(iso)) === todayIST() ? w.replace('Today', 'today') : `tomorrow, ${w.split(', ').pop()}`; };

/** One change to flats at a time: a refusal is shown as a message, and the flat is loaded again either way. */
function useChange() {
  const m = useFlatChange((flats, run: (f: FlatRepository) => Promise<unknown>) => run(flats));
  return { busy: m.isPending, save: async (run: (f: FlatRepository) => Promise<unknown>, done?: string, body?: string) => {
    try { await m.mutateAsync(run); if (done) toast({ tone: 'success', title: done, body }); return true; }
    catch (e) { toast({ tone: 'error', title: 'Couldn’t save it', body: (e as Error).message }); return false; }
  }, tryIt: m.mutateAsync };
}
const useManager = () => useSession((s) => !real || s.session?.role === 'sales_manager' || actsAsBusinessAdmin(s));

export function FlatPanel({ flat: f, manyTowers, admin }: { flat: Flat; manyTowers: boolean; admin: boolean }) {
  const [form, setForm] = useState<'hold' | 'book' | null>(null);
  const change = useChange();
  // A Super Admin looks around; to change something they act on behalf of the business (the server checks again).
  const mayChange = useSession((s) => !real || s.session?.role !== 'super_admin' || actsAsBusinessAdmin(s));
  const manager = useManager();
  const remove = async () => {
    if (await confirmAction({ title: `Remove flat ${f.unitNo} from the list?`, body: 'For a flat that is in the list by mistake. You can add it again with the next list you upload.', confirmLabel: 'Remove flat' }))
      await change.save((r) => r.remove(f.id), `Flat ${f.unitNo} removed`);
  };
  const place = [f.configuration, `${formatCount(f.carpetSqft)} sq ft carpet`, manyTowers && f.tower && (f.tower.length <= 2 ? `tower ${f.tower}` : f.tower), f.floor === 0 ? 'ground floor' : `floor ${f.floor}`].filter(Boolean).join(' · ');
  return (
    <CardBody className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-fg">Flat {f.unitNo}</h2><p className="text-sm text-fg-muted">{place}</p>{f.facing && <p className="text-sm text-fg-muted">{f.facing}</p>}</div>
        <Badge tone={f.status === 'free' ? 'success' : f.status === 'hold' ? 'warning' : 'accent'}>{STATUS_LABEL[f.status]}</Badge>
      </div>
      {f.booking ? <BookingView flat={f} b={f.booking} /> : f.status === 'sold' ? (
        <p className="text-sm text-fg-secondary">{manager ? 'Marked as sold in the flat list, so there is no booking to show.' : 'Sold by a colleague, or before bookings were kept here.'}</p>
      ) : form === 'book' ? <BookForm f={f} onDone={() => setForm(null)} /> : form === 'hold' && f.status === 'free' ? <HoldForm f={f} onDone={() => setForm(null)} /> : (
        <>
          <div><p className="text-xs text-fg-muted">Price before GST and stamp duty</p><p className="tabular text-xl font-bold text-fg">{formatINR(f.price)}</p></div>
          {f.hold ? (
            <div className="rounded-md border border-warning-border bg-warning-subtle p-3 text-sm text-fg">
              <p className="flex items-center gap-2 font-semibold"><Lock className="size-4 shrink-0 text-warning" aria-hidden />Held for {f.hold.customerName ?? 'a colleague’s customer'}</p>
              <p className="mt-1 text-fg-secondary">{f.hold.by && `By ${f.hold.by}, `}{f.hold.by ? 'until' : 'Until'} {untilWhen(f.hold.until)}. Nobody else can book it before then. After that it becomes free by itself.</p>
            </div>
          ) : <p className="text-sm text-fg-secondary">Nobody is holding this flat. A hold keeps it for one customer for 24 hours.</p>}
          {mayChange && <div className="flex flex-wrap gap-2">
            {f.hold ? <>
              {f.hold.leadId && <Button onClick={() => setForm('book')}><KeyRound />Book for {f.hold.customerName?.split(' ')[0]}</Button>}
              {f.hold.mayRelease && <Button variant="secondary" loading={change.busy} onClick={() => change.save((r) => r.release(f.id), `Flat ${f.unitNo} is free again`)}>Release hold</Button>}
            </> : <><Button onClick={() => setForm('book')}><KeyRound />Book this flat</Button><Button variant="secondary" onClick={() => setForm('hold')}><Clock />Hold for 24 hours</Button></>}
          </div>}
        </>
      )}
      {admin && !f.booking && !form && <Button variant="link" className="self-start px-0 text-sm" onClick={remove}>Remove from the list</Button>}
    </CardBody>
  );
}

/** Search and choose one of the leads the person may book for: their own, or anyone's for a manager. */
function CustomerFields({ value, onChange, error }: { value: ID; onChange: (id: ID, ownerId: ID | null) => void; error?: string }) {
  const [search, setSearch] = useState('');
  const term = useDeferredValue(search.trim());
  const q = useLeads(term ? { search: term } : {});
  const me = useSession((s) => (real && s.session?.role === 'sales_executive' ? s.session.userId : null));
  const leads = (q.data ?? []).filter((l) => l.qualification !== 'not_qualified' && (!me || l.ownerId === me));
  return (
    <>
      <SearchField aria-label="Search your leads" placeholder="Search by name or phone" value={search} onChange={(e) => { setSearch(e.target.value); onChange('', null); }} />
      <FormField label="Customer" error={error ?? (q.isError ? q.error.message : undefined)} hint={q.isPending ? 'Loading your leads' : leads.length ? 'From your leads. A new customer? Add them on the Leads page first.' : 'No lead found. Add the customer on the Leads page first.'}>{(a) => (
        <Select {...a} value={value} onChange={(e) => onChange(e.target.value, leads.find((l) => l.id === e.target.value)?.ownerId ?? null)}>
          <option value="">Pick a customer</option>
          {leads.map((l) => <option key={l.id} value={l.id}>{l.customerName} · {l.phoneMasked}</option>)}
        </Select>)}</FormField>
    </>
  );
}

function HoldForm({ f, onDone }: { f: Flat; onDone: () => void }) {
  const [leadId, setLeadId] = useState('');
  const [error, setError] = useState<string>();
  const { busy, save } = useChange();
  const submit = async (e: FormEvent) => { e.preventDefault(); if (!leadId) return setError('Pick a customer'); if (await save((r) => r.hold(f.id, leadId), `Flat ${f.unitNo} is on hold for 24 hours`)) onDone(); };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <CustomerFields value={leadId} onChange={(id) => { setLeadId(id); setError(undefined); }} error={error} />
      <Actions busy={busy} label="Hold for 24 hours" onBack={onDone} />
    </form>
  );
}

const Actions = ({ busy, label, onBack, destructive }: { busy: boolean; label: string; onBack: () => void; destructive?: boolean }) => (
  <div className="flex flex-wrap gap-2"><Button type="submit" loading={busy} variant={destructive ? 'destructive' : 'primary'}>{label}</Button><Button variant="ghost" onClick={onBack}>Back</Button></div>
);

/** A refusal about one field goes under that field, anything else above the form. */
const refusal = (e: unknown, fields: string[], onField: (field: string, message: string) => void, onForm: (message: string) => void) =>
  e instanceof RepositoryError && e.field && fields.includes(e.field) ? onField(e.field, e.message) : onForm((e as Error).message);

function BookForm({ f, onDone }: { f: Flat; onDone: () => void }) {
  const team = useTeam().data ?? [];
  const me = useSession((s) => s.session?.userId);
  const { busy, tryIt } = useChange();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setValue, setError, watch, formState: { errors, dirtyFields } } = useForm<FlatBookingInput>({
    resolver: zodResolver(flatBookingSchema),
    defaultValues: { leadId: f.hold?.leadId ?? '', price: f.price, soldBy: team.some((t) => t.id === me) ? me : '', received: Math.round(f.price / 10) },
  });
  const [leadId, price, got] = watch(['leadId', 'price', 'received']);
  const submit = handleSubmit(async (input) => {
    setFormError(null);
    try { await tryIt((r) => r.book(f.id, input)); toast({ tone: 'success', celebrate: true, title: `Flat ${f.unitNo} is booked` }); onDone(); }
    catch (e) { refusal(e, ['leadId', 'price', 'soldBy', 'received'], (k, message) => setError(k as keyof FlatBookingInput, { message }), setFormError); }
  });
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormError message={formError} />
      {f.hold ? <div><p className="text-sm font-semibold text-fg">Customer</p><p className="text-sm text-fg-secondary">{f.hold.customerName}</p></div>
        : <CustomerFields value={leadId} error={errors.leadId?.message} onChange={(id, owner) => { setValue('leadId', id, { shouldValidate: !!id }); if (owner && !dirtyFields.soldBy) setValue('soldBy', owner); }} />}
      <FormField label="Agreed price (₹)" error={errors.price?.message} hint={`${price > 0 ? formatINR(price) : '—'}. List price ${formatINR(f.price)}, before GST and stamp duty.`}>{(a) => (
        <Input {...a} type="number" inputMode="numeric" min={1} {...register('price', { valueAsNumber: true, onChange: (e) => { if (!dirtyFields.received) setValue('received', Math.round(Number(e.target.value) / 10)); } })} />)}</FormField>
      <FormField label="Money received now (₹)" error={errors.received?.message} hint={`${got > 0 ? formatINR(got) : 'Nothing yet'}. At most 10% before the registered agreement.`}>{(a) => (
        <Input {...a} type="number" inputMode="numeric" min={0} {...register('received', { valueAsNumber: true })} />)}</FormField>
      <FormField label="Sold by" error={errors.soldBy?.message}>{(a) => <Select {...a} {...register('soldBy')}><option value="">Pick a team member</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>}</FormField>
      <p className="rounded-md bg-sunken p-3 text-sm text-fg-secondary">The customer moves to Booked{real && ', and gets your booking message on WhatsApp if follow-up messages are on'}. Seven instalments are set up for you.</p>
      <Actions busy={busy} label="Confirm booking" onBack={onDone} />
    </form>
  );
}

const STATE = {
  paid: { icon: CircleCheck, text: 'text-success', word: 'Paid' }, late: { icon: TriangleAlert, text: 'text-error', word: 'Late' },
  next: { icon: Clock, text: 'text-warning', word: 'Next' }, later: { icon: CircleDashed, text: 'text-fg-muted', word: 'Later' },
};

function BookingView({ flat: f, b }: { flat: Flat; b: FlatBooking }) {
  const [form, setForm] = useState<'pay' | 'cancel' | null>(null);
  const [dating, setDating] = useState<ID | null>(null);
  const manager = useManager();
  const { busy, save } = useChange();
  const got = received(b), pct = Math.round((got / b.price) * 100);
  const steps = instalmentStates(b);
  const removePayment = async (id: ID, amount: number) => {
    if (await confirmAction({ title: `Remove the payment of ${formatINR(amount, { compact: false })}?`, body: 'For a payment entered by mistake. The instalments are worked out again.', confirmLabel: 'Remove payment' }))
      await save((r) => r.removePayment(id), 'Payment removed');
  };
  return (
    <>
      <div className="rounded-md bg-sunken p-3">
        <p className="font-semibold"><Link to={`/leads/${b.leadId}`} className="text-fg underline-offset-4 hover:underline">{b.customerName}</Link></p>
        <p className="text-sm text-fg-muted">Booked {dayOf(b.bookedOn)}{b.soldBy && ` · sold by ${b.soldBy}`}</p>
        <div className="mt-3 flex items-end justify-between gap-2"><span className="tabular text-xl font-bold text-fg">{formatINR(b.price)}</span><span className="tabular text-sm text-fg-secondary">{formatINR(got)} received</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface" role="img" aria-label={`${pct}% received`}><div className="h-full rounded-full bg-[var(--fms-highlight)]" style={{ width: `${pct}%` }} /></div>
      </div>
      {form === 'pay' ? <PayForm f={f} b={b} next={steps.find((s) => s.state !== 'paid')?.left ?? 0} onDone={() => setForm(null)} />
        : form === 'cancel' ? <CancelForm f={f} b={b} onDone={() => setForm(null)} />
        : b.mayEdit && got < b.price && <Button className="self-start" onClick={() => setForm('pay')}><IndianRupee />Record payment</Button>}
      <Section title="Instalments">
        <ul className="mt-1 divide-y divide-[var(--fms-border-subtle)]">{steps.map((s) => { const S = STATE[s.state]; return (
          <li key={s.id} className="py-2 text-sm">
            <div className="flex items-center gap-2.5"><S.icon className={cn('size-4 shrink-0', S.text)} aria-hidden />
              <span className="min-w-0 flex-1"><span className="block text-fg">{s.label}</span>
                <span className={cn('block text-xs', s.state === 'late' ? 'font-semibold text-error' : 'text-fg-muted')}>{S.word}{s.dueOn ? ` · ${dayOf(s.dueOn)}` : s.state !== 'paid' && ' · no date yet'}{s.left > 0 && s.left < s.amount && ` · ${formatINR(s.left)} still to pay`}</span></span>
              <span className="text-right"><span className="tabular block font-semibold text-fg">{formatINR(s.amount)}</span>
                {b.mayEdit && s.state !== 'paid' && <button type="button" aria-expanded={dating === s.id} onClick={() => setDating(dating === s.id ? null : s.id)} className="min-h-6 text-xs font-semibold text-accent-subtle-fg underline-offset-4 hover:underline">{s.dueOn ? 'Change date' : 'Set date'}<span className="sr-only"> of {s.label}</span></button>}</span></div>
            {dating === s.id && <DateForm step={s} manager={manager} onDone={() => setDating(null)} />}
          </li>); })}</ul>
      </Section>
      {b.payments.length > 0 && <Section title="Payments received">
        <ul className="mt-1 divide-y divide-[var(--fms-border-subtle)]">{b.payments.map((p) => (
          <li key={p.id} className="flex items-center gap-2.5 py-2 text-sm"><span className="min-w-0 flex-1"><span className="block text-fg">{dayOf(p.receivedOn)}</span>{p.note && <span className="block break-words text-xs text-fg-muted">{p.note}</span>}</span>
            <span className="text-right"><span className="tabular block font-semibold text-fg">{formatINR(p.amount)}</span>
              {manager && b.mayEdit && <button type="button" disabled={busy} onClick={() => removePayment(p.id, p.amount)} className="min-h-6 text-xs font-semibold text-accent-subtle-fg underline-offset-4 hover:underline">Remove<span className="sr-only"> payment of {formatINR(p.amount)}</span></button>}</span></li>))}</ul>
      </Section>}
      <Section title="Documents received">
        <ul className="mt-2 flex flex-col gap-1">{FLAT_DOCUMENTS.map((d) => { const has = b.documents.includes(d.id); return (
          <li key={d.id}><label className="flex min-h-8 items-center gap-2 text-sm text-fg"><Checkbox checked={has} disabled={!b.mayEdit || busy} onCheckedChange={(v) => save((r) => r.setDocument(b.id, d.id, v === true))} />{d.label}</label></li>); })}</ul>
        <p className="mt-1 text-xs text-fg-muted">Only a tick is saved here, not the papers themselves.</p>
      </Section>
      {manager && b.mayEdit && form !== 'cancel' && <Button variant="link" className="self-start px-0 text-sm text-error" onClick={() => setForm('cancel')}>Cancel this booking</Button>}
    </>
  );
}
const Section = ({ title, children }: { title: string; children: ReactNode }) => <section><h3 className="text-sm font-semibold text-fg">{title}</h3>{children}</section>;

function PayForm({ f, b, next, onDone }: { f: Flat; b: FlatBooking; next: number; onDone: () => void }) {
  const { busy, tryIt } = useChange();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, watch, formState: { errors } } = useForm<FlatPaymentInput>({ resolver: zodResolver(flatPaymentSchema), defaultValues: { amount: next, receivedOn: todayIST(), note: '' } });
  const amount = watch('amount');
  const submit = handleSubmit(async (input) => {
    setFormError(null);
    try { await tryIt((r) => r.recordPayment(b.id, input)); toast({ tone: 'success', title: 'Payment saved', body: `${formatINR(input.amount)} for flat ${f.unitNo}` }); onDone(); }
    catch (e) { refusal(e, ['amount', 'receivedOn', 'note'], (k, message) => setError(k as keyof FlatPaymentInput, { message }), setFormError); }
  });
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-md border border-default p-3">
      <FormError message={formError} />
      <FormField label="Amount received (₹)" error={errors.amount?.message} hint={`${amount > 0 ? `${formatINR(amount)}. ` : ''}${formatINR(b.price - received(b))} left to pay in all.`}>{(a) => <Input {...a} type="number" inputMode="numeric" min={1} {...register('amount', { valueAsNumber: true })} />}</FormField>
      <FormField label="Received on" error={errors.receivedOn?.message}>{(a) => <Input {...a} type="date" max={todayIST()} {...register('receivedOn')} />}</FormField>
      <FormField label="Note" optional error={errors.note?.message}>{(a) => <Input {...a} placeholder="Cheque or transfer number" {...register('note')} />}</FormField>
      <Actions busy={busy} label="Save payment" onBack={onDone} />
    </form>
  );
}

function DateForm({ step, manager, onDone }: { step: FlatInstalment; manager: boolean; onDone: () => void }) {
  const [day, setDay] = useState(step.dueOn ?? todayIST());
  // The first two dates count from the customer's own booking day; the others are stages of the building, the same for everyone.
  const [all, setAll] = useState(manager && !step.dueOn);
  const { busy, save } = useChange();
  const submit = async (e: FormEvent) => { e.preventDefault(); if (await save((r) => r.setDue(step.id, day, all), 'Date saved', all ? `${step.label}, every booking in this project` : step.label)) onDone(); };
  return (
    <form onSubmit={submit} className="mt-2 flex flex-col gap-3 rounded-md border border-default p-3">
      <FormField label="Pay by">{(a) => <Input {...a} type="date" required value={day} onChange={(e) => setDay(e.target.value)} />}</FormField>
      {manager && <label className="flex items-start gap-2 text-sm text-fg"><Checkbox checked={all} onCheckedChange={(v) => setAll(v === true)} />For every booking in this project</label>}
      <Actions busy={busy} label="Save date" onBack={onDone} />
    </form>
  );
}

function CancelForm({ f, b, onDone }: { f: Flat; b: FlatBooking; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const { busy, save } = useChange();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 3) return setError('Say why it is cancelled');
    await save((r) => r.cancel(b.id, reason.trim()), 'Booking cancelled', `Flat ${f.unitNo} is free again`);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-md border border-error/30 p-3">
      <p className="text-sm text-fg-secondary">Flat {f.unitNo} becomes free and {b.customerName} moves back to Negotiation. This can’t be undone. No money is returned from here.</p>
      <FormField label="Why is it cancelled?" error={error}>{(a) => <Textarea {...a} rows={2} maxLength={300} value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined); }} />}</FormField>
      <Actions busy={busy} label="Cancel booking" onBack={onDone} destructive />
    </form>
  );
}
