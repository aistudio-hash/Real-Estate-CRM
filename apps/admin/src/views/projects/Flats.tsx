/** SAMPLE ONLY: flat-by-flat availability and bookings, on invented customers and prices. Nothing is saved. */
import { useMemo, useState, type FormEvent } from 'react';
import { Check, CircleCheck, CircleDashed, Clock, Lock, TriangleAlert } from 'lucide-react';
import { IndianRupee, KeyRound } from '@/components/ui/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { Field, Input, Select } from '@/components/ui/input';
import { Dialog, SheetContent } from '@/components/ui/overlay';
import { toast } from '@/components/ui/feedback';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/cn';
import { formatDue, formatINR } from '@/lib/format';

type Status = 'free' | 'hold' | 'sold';
interface Booking { customer: string; by: string; on: string; value: number; paid: number; docs: number }
interface Flat { no: string; floor: number; type: string; carpet: number; facing: string; price: number; status: Status; hold?: { customer: string; by: string; until: string }; booking?: Booking }

const TODAY = '2026-12-29';
const TEAM = ['Kavya Rao', 'Siddharth Pawar', 'Neha Gupta'];
const LINE = [ // the six flats on every floor
  { type: '2 BHK', carpet: 690, facing: 'East, hill view', base: 9_400_000 }, { type: '1 BHK', carpet: 440, facing: 'East', base: 6_200_000 },
  { type: '3 BHK', carpet: 1040, facing: 'North-east, hill view', base: 14_200_000 }, { type: '3 BHK', carpet: 1040, facing: 'North-west', base: 13_900_000 },
  { type: '1 BHK', carpet: 440, facing: 'West', base: 6_200_000 }, { type: '2 BHK', carpet: 690, facing: 'West, city view', base: 9_200_000 },
];
const FIRST = ['Rohan', 'Meera', 'Sandeep', 'Farida', 'Nilesh', 'Anjali', 'Vikram', 'Kavita', 'Imran', 'Pooja', 'Suresh', 'Neha', 'Ganesh'];
const LAST = ['Deshmukh', 'Iyer', 'Patil', 'Shaikh', 'Joshi', 'Shah', 'Pawar', 'Menon', 'Naik', 'Kadam', 'D’Souza'];
/** Share of the price at each step. Not more than 10% before the registered agreement (RERA, section 13). */
const PLAN = [['Booking amount', 10], ['Registered agreement', 10], ['Plinth complete', 20], ['10th floor slab', 20], ['20th floor slab', 20], ['Finishing work', 10], ['Possession', 10]] as const;
const LATER = ['2027-02-15', '2027-08-15', '2028-02-15', '2028-08-15', '2028-12-15'];
const DOCS = ['PAN and Aadhaar', 'Signed booking form', 'Agreement for sale', 'Home loan letter'];
const HOLDS: Record<string, [string, string, string]> = {
  '1203': ['Amit Bhosale', TEAM[0], 'today, 18:00'], '802': ['Shweta Rane', TEAM[1], 'tomorrow, 11:00'], '1706': ['Harish Shetty', TEAM[2], 'today, 20:30'],
  '504': ['Rekha Pillai', TEAM[0], 'tomorrow, 13:00'], '1501': ['Zubin Mistry', TEAM[1], 'tomorrow, 17:30'],
};
const plusDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 864e5).toISOString().slice(0, 10);

const START: Flat[] = Array.from({ length: 20 }, (_, i) => 20 - i).flatMap((floor) => LINE.map((l, c) => {
  const no = `${floor}${String(c + 1).padStart(2, '0')}`, n = floor * 6 + c;
  const flat: Flat = { no, floor, type: l.type, carpet: l.carpet, facing: l.facing, price: l.base + (floor - 1) * l.carpet * 40, status: 'free' };
  const h = HOLDS[no];
  if (h) return { ...flat, status: 'hold', hold: { customer: h[0], by: h[1], until: h[2] } };
  if ((n * 37) % 101 < 38 + (10 - floor)) {
    const age = (n * 17) % 74 + 1;
    const paid = age > 30 ? (n % 9 === 0 ? 1 : 2) : age > 18 && n % 2 ? 2 : 1;
    return { ...flat, status: 'sold', booking: { customer: `${FIRST[n % 13]} ${LAST[n % 11]}`, by: TEAM[n % 3], on: plusDays(TODAY, -age), value: flat.price, paid, docs: paid === 2 ? 3 + (n % 2) : 1 + (n % 2) } };
  }
  return flat;
}));

const steps = (b: Booking) => PLAN.map(([label, pct], i) => {
  const due = i === 0 ? b.on : i === 1 ? plusDays(b.on, 30) : LATER[i - 2];
  return { label, amount: (b.value * pct) / 100, due, state: i < b.paid ? 'paid' as const : due < TODAY ? 'late' as const : i === b.paid ? 'next' as const : 'later' as const };
});
const received = (b: Booking) => steps(b).reduce((a, s) => a + (s.state === 'paid' ? s.amount : 0), 0);

const LOOK: Record<Status, { label: string; cell: string }> = {
  free: { label: 'Free', cell: 'border-success/45 bg-success-subtle text-success' },
  hold: { label: 'On hold', cell: 'border-warning bg-warning-subtle text-warning' },
  sold: { label: 'Sold', cell: 'border-transparent bg-[var(--fms-navy-2)] text-white' },
};

export function Flats() {
  const [flats, setFlats] = useState(START);
  const [show, setShow] = useState<'all' | Status>('all');
  const [type, setType] = useState('all');
  const [pick, setPick] = useState<string | null>(null);
  const [booking, setBooking] = useState(false);
  const wide = useMediaQuery('(min-width: 64rem)');
  const count = (s: Status) => flats.filter((f) => f.status === s).length;
  const chosen = flats.find((f) => f.no === pick);
  const change = (no: string, next: Partial<Flat>) => setFlats((all) => all.map((f) => (f.no === no ? { ...f, ...next } : f)));
  const open = (no: string) => { setPick(no); setBooking(false); };
  const panel = chosen && <FlatPanel key={chosen.no} flat={chosen} booking={booking} onBooking={setBooking} onChange={(n) => change(chosen.no, n)} />;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-fg-muted">Sample screen. Customers, prices and payments are invented, and nothing is saved.</p>
      <div className="grid grid-cols-[minmax(0,1fr)_400px] items-start gap-4 max-lg:grid-cols-1">
        <Card>
          <CardHeader title="Every flat in the tower" description="Tap a flat to see it, hold it or book it." />
          <CardBody className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <Segmented label="Show flats" value={show} onChange={setShow} options={[{ value: 'all', label: `All ${flats.length}` }, ...(['free', 'hold', 'sold'] as const).map((s) => ({ value: s, label: `${LOOK[s].label} ${count(s)}` }))]} />
              <Segmented label="Flat type" value={type} onChange={setType} options={['all', '1 BHK', '2 BHK', '3 BHK'].map((t) => ({ value: t, label: t === 'all' ? 'Any type' : t }))} />
            </div>
            <div className="grid grid-cols-[2rem_repeat(6,minmax(0,1fr))] gap-1.5 max-sm:grid-cols-[1.4rem_repeat(6,minmax(0,1fr))] max-sm:gap-1">
              <span />{LINE.map((l, i) => <span key={i} className="text-center text-xs font-medium text-fg-muted">{l.type}</span>)}
              {flats.map((f, i) => {
                const dim = (show !== 'all' && f.status !== show) || (type !== 'all' && f.type !== type);
                const Icon = f.status === 'hold' ? Clock : f.status === 'sold' ? Check : null;
                return [
                  i % 6 === 0 && <span key={`f${f.floor}`} className="tabular self-center text-xs text-fg-muted"><span className="sr-only">Floor </span>{f.floor}</span>,
                  <button key={f.no} type="button" data-flat={f.no} onClick={() => open(f.no)} aria-pressed={pick === f.no} aria-label={`Flat ${f.no}, ${f.type}, ${LOOK[f.status].label}`}
                    className={cn('tabular flex h-9 items-center justify-center gap-1 rounded-sm border text-sm font-semibold transition-opacity transition-fms max-sm:h-11 max-sm:flex-col max-sm:gap-0.5 max-sm:text-xs [&_svg]:size-3 [&_svg]:shrink-0', LOOK[f.status].cell, dim && 'opacity-20', pick === f.no && 'outline-2 outline-offset-2 outline-[var(--fms-focus)]')}>
                    {f.no}{Icon && <Icon strokeWidth={3} aria-hidden />}
                  </button>,
                ];
              })}
            </div>
          </CardBody>
        </Card>
        {wide && <Card className="sticky top-20">{panel ?? <CardBody><p className="text-sm text-fg-muted">Choose a flat to see its price, booking, payments and documents.</p></CardBody>}</Card>}
      </div>
      {!wide && <Dialog open={!!chosen} onOpenChange={(o) => !o && setPick(null)}><SheetContent title={`Flat ${pick}`} hideTitle><div className="overflow-y-auto">{panel}</div></SheetContent></Dialog>}
      <Bookings flats={flats} onOpen={open} />
    </div>
  );
}

function FlatPanel({ flat: f, booking, onBooking, onChange }: { flat: Flat; booking: boolean; onBooking: (b: boolean) => void; onChange: (n: Partial<Flat>) => void }) {
  return (
    <CardBody className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold text-fg">Flat {f.no}</h2><p className="text-sm text-fg-muted">{f.type} · {f.carpet} sq ft carpet · floor {f.floor}</p><p className="text-sm text-fg-muted">{f.facing}</p></div>
        <Badge tone={f.status === 'free' ? 'success' : f.status === 'hold' ? 'warning' : 'accent'}>{LOOK[f.status].label}</Badge>
      </div>
      {f.booking ? <BookingView b={f.booking} /> : booking ? <BookForm f={f} onBack={() => onBooking(false)} onDone={(b) => { onChange({ status: 'sold', hold: undefined, booking: b }); onBooking(false); toast({ tone: 'success', title: `Flat ${f.no} booked for ${b.customer}` }); }} /> : (
        <>
          <div><p className="text-xs text-fg-muted">Price before GST and stamp duty</p><p className="tabular text-xl font-bold text-fg">{formatINR(f.price)}</p></div>
          {f.hold ? (
            <div className="rounded-md border border-warning-border bg-warning-subtle p-3 text-sm text-fg">
              <p className="flex items-center gap-2 font-semibold"><Lock className="size-4 text-warning" aria-hidden />Held for {f.hold.customer}</p>
              <p className="mt-1 text-fg-secondary">By {f.hold.by} until {f.hold.until}. Nobody else can book it before then. After that it becomes free by itself.</p>
            </div>
          ) : <p className="text-sm text-fg-secondary">Nobody is holding this flat. A hold keeps it for one customer for 24 hours.</p>}
          <div className="flex flex-wrap gap-2">
            {f.hold ? <><Button onClick={() => onBooking(true)}><KeyRound />Book for {f.hold.customer.split(' ')[0]}</Button><Button variant="secondary" onClick={() => onChange({ status: 'free', hold: undefined })}>Release hold</Button></>
              : <><Button onClick={() => onBooking(true)}><KeyRound />Book this flat</Button><Button variant="secondary" onClick={() => onChange({ status: 'hold', hold: { customer: 'Rohan Deshmukh', by: TEAM[0], until: 'tomorrow, 12:30' } })}><Clock />Hold for 24 hours</Button></>}
          </div>
        </>
      )}
    </CardBody>
  );
}

function BookForm({ f, onBack, onDone }: { f: Flat; onBack: () => void; onDone: (b: Booking) => void }) {
  const [value, setValue] = useState(f.price);
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const d = new FormData(e.currentTarget); onDone({ customer: String(d.get('customer')), by: String(d.get('by')), on: TODAY, value, paid: 1, docs: 1 }); };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Customer" hint="Picked from your leads">{(p) => <Select {...p} name="customer" defaultValue={f.hold?.customer}>{[...(f.hold ? [f.hold.customer] : []), 'Rohan Deshmukh', 'Meera Iyer', 'Sandeep Patil'].map((n) => <option key={n}>{n}</option>)}</Select>}</Field>
      <Field label="Agreed price (₹)" hint={`List price ${formatINR(f.price)}`}>{(p) => <Input {...p} type="number" min={1} required value={value || ''} onChange={(e) => setValue(Number(e.target.value))} />}</Field>
      <Field label="Sold by">{(p) => <Select {...p} name="by">{TEAM.map((n) => <option key={n}>{n}</option>)}</Select>}</Field>
      <p className="rounded-md bg-sunken p-3 text-sm text-fg-secondary">Booking amount to take now: <strong className="tabular text-fg">{formatINR(value * 0.1)}</strong> (10%). The other six instalments are set up for you.</p>
      <div className="flex gap-2"><Button type="submit">Confirm booking</Button><Button type="button" variant="ghost" onClick={onBack}>Cancel</Button></div>
    </form>
  );
}

const STATE = {
  paid: { icon: CircleCheck, text: 'text-success', word: 'Paid' }, late: { icon: TriangleAlert, text: 'text-error', word: 'Late' },
  next: { icon: Clock, text: 'text-warning', word: 'Next' }, later: { icon: CircleDashed, text: 'text-fg-muted', word: '' },
};
function BookingView({ b }: { b: Booking }) {
  const got = received(b);
  return (
    <>
      <div className="rounded-md bg-sunken p-3">
        <p className="font-semibold text-fg">{b.customer}</p><p className="text-sm text-fg-muted">Booked {formatDue(b.on)} · sold by {b.by}</p>
        <div className="mt-3 flex items-end justify-between gap-2"><span className="tabular text-xl font-bold text-fg">{formatINR(b.value)}</span><span className="tabular text-sm text-fg-secondary">{formatINR(got)} received</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface" role="img" aria-label={`${Math.round((got / b.value) * 100)}% received`}><div className="h-full rounded-full bg-[var(--fms-highlight)]" style={{ width: `${(got / b.value) * 100}%` }} /></div>
      </div>
      <section><h3 className="text-sm font-semibold text-fg">Instalments</h3>
        <ul className="mt-1 divide-y divide-[var(--fms-border-subtle)]">{steps(b).map((s) => { const S = STATE[s.state]; return (
          <li key={s.label} className="flex items-center gap-2.5 py-2 text-sm"><S.icon className={cn('size-4 shrink-0', S.text)} aria-hidden />
            <span className="min-w-0 flex-1"><span className="block text-fg">{s.label}</span><span className={cn('block text-xs', s.state === 'late' ? 'font-semibold text-error' : 'text-fg-muted')}>{S.word && `${S.word} · `}{formatDue(s.due)}{s.due > '2027' ? ` ${s.due.slice(0, 4)}` : ''}</span></span>
            <span className="tabular font-semibold text-fg">{formatINR(s.amount)}</span></li>); })}</ul>
      </section>
      <section><h3 className="text-sm font-semibold text-fg">Documents</h3>
        <ul className="mt-2 grid grid-cols-2 gap-2 max-sm:grid-cols-1">{DOCS.map((d, i) => <li key={d} className={cn('flex items-center gap-2 text-sm', i < b.docs ? 'text-fg' : 'text-fg-muted')}>{i < b.docs ? <CircleCheck className="size-4 shrink-0 text-success" aria-label="Received" /> : <CircleDashed className="size-4 shrink-0" aria-label="Missing" />}{d}</li>)}</ul>
      </section>
      <div className="flex flex-wrap gap-2"><Button><IndianRupee />Record payment</Button><Button variant="secondary">Add document</Button></div>
    </>
  );
}

function Bookings({ flats, onOpen }: { flats: Flat[]; onOpen: (no: string) => void }) {
  const rows = useMemo(() => flats.flatMap((f) => (f.booking ? [{ f, b: f.booking, wait: steps(f.booking).find((s) => s.state !== 'paid') }] : []))
    .sort((a, z) => (a.wait?.due ?? '9').localeCompare(z.wait?.due ?? '9')), [flats]);
  const sum = (pickOne: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + pickOne(r), 0);
  const late = rows.filter((r) => r.wait?.state === 'late');
  const money = [['Booking value', formatINR(sum((r) => r.b.value)), `${rows.length} flats sold`], ['Received', formatINR(sum((r) => received(r.b))), 'From all customers'],
    ['Due in 30 days', formatINR(sum((r) => (r.wait?.state === 'next' && r.wait.due <= plusDays(TODAY, 30) ? r.wait.amount : 0))), 'Next instalments'], ['Late', formatINR(late.reduce((a, r) => a + (r.wait?.amount ?? 0), 0)), `${late.length} customers to call`]];
  return (
    <Card>
      <CardHeader title="Bookings and payments" description="Late payments come first, then the next ones due." />
      <CardBody className="flex flex-col gap-5">
        <dl className="grid grid-cols-4 gap-4 max-lg:grid-cols-2">{money.map(([k, v, h]) => <div key={k}><dt className="text-sm text-fg-secondary">{k}</dt><dd className={cn('tabular text-xl font-bold', k === 'Late' ? 'text-error' : 'text-fg')}>{v}</dd><dd className="text-xs text-fg-muted">{h}</dd></div>)}</dl>
        <ul className="divide-y divide-[var(--fms-border-subtle)] border-t border-default">{rows.slice(0, 8).map(({ f, b, wait }) => (
          <li key={f.no}><button type="button" onClick={() => onOpen(f.no)} className="grid w-full grid-cols-[4rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.5fr)_8.5rem] items-center gap-3 py-3 text-left text-sm hover:bg-hover max-md:grid-cols-[3rem_minmax(0,1fr)_auto]">
            <span className="tabular font-semibold text-fg">{f.no}</span>
            <span className="min-w-0"><span className="block truncate font-medium text-fg">{b.customer}</span><span className="text-xs text-fg-muted">{f.type} · {b.by}</span></span>
            <span className="tabular text-fg-secondary max-md:hidden">{formatINR(received(b))} of {formatINR(b.value)}</span>
            {wait && <span className="max-md:text-right"><span className={cn('tabular block font-semibold', wait.state === 'late' ? 'text-error' : 'text-fg')}>{formatINR(wait.amount)} {wait.state === 'late' ? 'late' : 'due'}</span><span className="text-xs text-fg-muted">{wait.label}, {formatDue(wait.due)}</span></span>}
            <span className="max-md:hidden"><Badge tone={b.docs === DOCS.length ? 'success' : 'neutral'}>{b.docs} of {DOCS.length} documents</Badge></span>
          </button></li>))}</ul>
        <p className="text-xs text-fg-muted">Showing 8 of {rows.length} bookings.</p>
      </CardBody>
    </Card>
  );
}
