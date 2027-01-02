/** Demo billing and Amuwa team: fictional clients, people and amounts, kept in memory. Dates follow the calendar, so something is always due. */
import {
  balanceOf, CHARGE_LABEL, chargeSchema, declineSchema, mayWorkFor, monthEnd, PACKAGE, paymentSchema, planSchema, potOf, POTS, receivedIn, rechargeRequestSchema, renewSchema, teamMemberSchema, unpaid,
  type BillEntry, type PackageLimits, type Pot, type RechargeRequest, type TeamAccess, type TeamMember, type Usage,
} from '@fms/shared/billing';
import type { Alert } from '@fms/shared/alerts';
import type { AuditEvent, BusinessDetail, ID } from '../types';
import type { AmuwaTeamRepository, BillingRepository, ClientPackageRepository } from '../repositories';
import { formatDue, formatINR, todayIST } from '@/lib/format';

interface Tools {
  businesses: BusinessDetail[];
  delay: <T>(value: T) => Promise<T>;
  fail: (message: string, field?: string) => Promise<never>;
  log: (action: string, target: string, severity?: AuditEvent['severity']) => void;
}
type Invalid = { error: { issues: { message: string; path: PropertyKey[] }[] } };

const ago = (n: number) => todayIST(new Date(Date.now() - n * 864e5));
const rupees = (n: number) => formatINR(n, { compact: false });

const seed = (): BillEntry[] => ([
  // Paid in two halves, a recharge still open.
  ['b1', 'monthly_fee', 30_000, 25, 18], ['b1', 'payment', 15_000, 22, 'UPI', 'UPI 4412'], ['b1', 'payment', 15_000, 9, 'Bank transfer', 'NEFT 9031'],
  ['b1', 'recharge', 1_000, 4, -6, 1_000],
  // Half paid, the rest is late.
  ['b2', 'monthly_fee', 30_000, 38, 8], ['b2', 'payment', 15_000, 32, 'UPI', 'UPI 7720'],
  // Nothing paid: access is stopped.
  ['b3', 'monthly_fee', 30_000, 62, 32], ['b3', 'recharge', 500, 50, 35, 500],
  // All clear.
  ['b4', 'monthly_fee', 30_000, 26, -4], ['b4', 'payment', 30_000, 20, 'Bank transfer', 'RTGS 1185'],
  // New client, first weeks.
  ['b5', 'monthly_fee', 30_000, 5, -25],
] as const).map((row, i) => {
  const [businessId, kind, amount, on] = row;
  const base = { id: `bill${i + 1}`, businessId, kind, amount, on: ago(on), note: '', by: 'Platform Owner', cancelled: null };
  return kind === 'payment' ? { ...base, due: null, credits: null, method: row[4] as BillEntry['method'], reference: row[5] as string }
    : { ...base, due: ago(row[4] as number), credits: (row as readonly unknown[])[5] as number ?? null, method: null, reference: '' };
});

/** Days since the package started and until it ends, what was used of it, and what is left of recharges. */
const START: Record<ID, { from: number; to: number; used: Record<Pot, number>; extra: Partial<Record<Pot, number>>; crocodial: number }> = {
  b1: { from: 25, to: 5, used: { messages: 8_420, calls: 1_000, pages: 2 }, extra: { calls: 580 }, crocodial: 2 },
  b2: { from: 33, to: -3, used: { messages: 9_310, calls: 1_000, pages: 1 }, extra: {}, crocodial: 2 },
  b3: { from: 62, to: -32, used: { messages: 6_100, calls: 1_000, pages: 2 }, extra: { calls: 500 }, crocodial: 1 },
  b4: { from: 5, to: 25, used: { messages: 1_260, calls: 210, pages: 2 }, extra: { pages: 1 }, crocodial: 2 },
  b5: { from: 5, to: 25, used: { messages: 340, calls: 0, pages: 0 }, extra: {}, crocodial: 0 },
};

/** `usersOf`: people who take a place now. */
export function createMockBilling({ businesses, delay, fail, log, usersOf }: Tools & { usersOf: (b: BusinessDetail) => number }) {
  const entries = seed();
  /** The month each fee is for, and whether a package period already uses it. Not worked out from the due date: an agreed later date moves that. */
  const fees = new Map(entries.filter((e) => e.kind === 'monthly_fee').map((e) => [e.id, { month: e.due!.slice(0, 7), used: true }]));
  const feeFor = (id: ID, month: string, unused = false) => of(id).find((e) => !e.cancelled && fees.get(e.id)?.month === month && !(unused && fees.get(e.id)!.used));
  const limits: Record<ID, PackageLimits> = {}, state: Record<ID, { startsOn: string; endsOn: string; nextStartsOn: string | null; used: Record<Pot, number>; extra: Record<Pot, number>; crocodial: number }> = {};
  const requests: RechargeRequest[] = [{ id: 'req1', businessId: 'b4', pot: 'calls', quantity: 1_000, note: 'For the weekend launch', on: ago(1), status: 'waiting', reply: '' }];
  const times: Record<ID, { asked: string; answered?: string }> = { req1: { asked: new Date(Date.now() - 26 * 36e5).toISOString() } };
  const answered = (r: RechargeRequest, status: 'added' | 'declined') => { r.status = status; times[r.id].answered = new Date().toISOString(); };
  let seq = entries.length;
  const planOf = (id: ID) => (limits[id] ??= { ...PACKAGE });
  // A client added in the demo starts today.
  const stateOf = (id: ID) => (state[id] ??= (() => {
    const s = START[id];
    return { startsOn: ago(s?.from ?? 0), endsOn: s ? ago(-s.to) : monthEnd(todayIST()), nextStartsOn: null, used: { ...(s?.used ?? { messages: 0, calls: 0, pages: 0 }) }, extra: { messages: 0, calls: 0, pages: 0, ...s?.extra }, crocodial: s?.crocodial ?? 0 };
  })());
  const usageOf = (id: ID) => Object.fromEntries((Object.keys(POTS) as Pot[]).map((p) => [p, { included: planOf(id)[p], used: stateOf(id).used[p], extra: stateOf(id).extra[p] }])) as Record<Pot, Usage>;
  const packageOf = (b: BusinessDetail) => ({
    startsOn: stateOf(b.id).startsOn, endsOn: stateOf(b.id).endsOn, nextStartsOn: stateOf(b.id).nextStartsOn, usage: usageOf(b.id), crocodialUsers: { used: stateOf(b.id).crocodial, included: planOf(b.id).crocodialUsers },
  });
  const of = (id: ID) => entries.filter((e) => e.businessId === id);
  const client = (id: ID) => businesses.find((b) => b.id === id);
  const invalid = (r: Invalid) => fail(r.error.issues[0].message, String(r.error.issues[0].path[0] ?? ''));
  const push = (e: Partial<BillEntry> & Pick<BillEntry, 'businessId' | 'kind' | 'amount' | 'on'>) =>
    entries.push({ id: `bill${++seq}`, due: null, credits: null, method: null, reference: '', note: '', by: 'Platform Owner', cancelled: null, ...e });

  const repository: BillingRepository = {
    accounts: () => {
      const today = todayIST();
      return delay(businesses.map((b) => ({
        businessId: b.id, monthlyFee: planOf(b.id).monthlyFee, userLimit: planOf(b.id).userLimit, ...packageOf(b), balance: balanceOf(of(b.id), today),
        receivedThisMonth: receivedIn(of(b.id), today.slice(0, 7)),
      })));
    },
    entries: (id) => delay(of(id).reverse().sort((a, b) => b.on.localeCompare(a.on))),
    savePlan: (id, raw) => {
      const parsed = planSchema.safeParse(raw), b = client(id);
      if (!parsed.success) return invalid(parsed);
      if (!b) return fail('Business not found');
      if (parsed.data.userLimit < usersOf(b)) return fail(`${b.name} already has ${usersOf(b)} users`, 'userLimit');
      limits[id] = parsed.data;
      log(`Changed the package, ${rupees(parsed.data.monthlyFee)} a month`, b.name);
      return delay(undefined);
    },
    addCharge: (id, raw, requestId) => {
      const parsed = chargeSchema.safeParse(raw), b = client(id);
      if (!parsed.success) return invalid(parsed);
      if (!b) return fail('Business not found');
      const c = parsed.data, pot = potOf(c.kind), asked = requests.find((r) => r.id === requestId);
      if (requestId && (asked?.businessId !== id || asked.status !== 'waiting')) return fail('This request is already answered');
      if (c.kind === 'monthly_fee' && feeFor(id, c.due.slice(0, 7)))
        return fail('This client already has a monthly fee for that month', 'due');
      const credits = pot ? c.credits : null;
      push({ businessId: id, kind: c.kind, amount: c.amount, on: todayIST(), due: c.due, credits, note: c.note });
      if (c.kind === 'monthly_fee') fees.set(entries.at(-1)!.id, { month: c.due.slice(0, 7), used: false });
      if (pot) stateOf(id).extra[pot] += c.credits;
      if (asked) answered(asked, 'added');
      log(`Added ${CHARGE_LABEL[c.kind].toLowerCase()} of ${rupees(c.amount)}`, b.name);
      return delay(undefined);
    },
    addPayment: (id, raw) => {
      const parsed = paymentSchema.safeParse(raw), b = client(id);
      if (!parsed.success) return invalid(parsed);
      if (!b) return fail('Business not found');
      const p = parsed.data;
      if (p.on > todayIST()) return fail('The payment date can’t be in the future', 'on');
      if (p.reference && entries.some((e) => !e.cancelled && e.reference.toLowerCase() === p.reference.toLowerCase())) return fail('A payment with this reference is already recorded', 'reference');
      push({ businessId: id, kind: 'payment', ...p });
      log(`Recorded a payment of ${rupees(p.amount)} (${p.method})`, b.name);
      return delay(undefined);
    },
    changeDue: (entryId, due) => {
      const e = entries.find((x) => x.id === entryId);
      if (!e || e.kind === 'payment' || e.cancelled) return fail('Charge not found');
      if (!(unpaid(of(e.businessId)).get(e.id) ?? 0)) return fail('This charge is already paid');
      if (due < todayIST()) return fail('Pick today or a later date', 'due');
      log(`Moved a due date from ${formatDue(e.due!)} to ${formatDue(due)}`, client(e.businessId)?.name ?? '');
      e.due = due;
      return delay(undefined);
    },
    cancel: (entryId, reason) => {
      const e = entries.find((x) => x.id === entryId);
      if (!e || e.cancelled) return fail('Entry not found');
      if (reason.trim().length < 5) return fail('Say why, in at least 5 characters', 'reason');
      e.cancelled = reason.trim();
      const pot = potOf(e.kind);
      if (pot && e.credits) stateOf(e.businessId).extra[pot] = Math.max(0, stateOf(e.businessId).extra[pot] - e.credits);
      log(`Cancelled a ${e.kind === 'payment' ? 'payment' : CHARGE_LABEL[e.kind].toLowerCase()} of ${rupees(e.amount)}: ${e.cancelled}`, client(e.businessId)?.name ?? '', 'warning');
      return delay(undefined);
    },
    requests: () => delay([...requests].reverse()),
    decline: (requestId, reason) => {
      const parsed = declineSchema.safeParse({ reason });
      if (!parsed.success) return invalid(parsed);
      const r = requests.find((x) => x.id === requestId);
      if (r?.status !== 'waiting') return fail('This request is already answered');
      answered(r, 'declined'); r.reply = parsed.data.reason; log(`Declined a request for ${POTS[r.pot].label.toLowerCase()}: ${r.reply}`, client(r.businessId)?.name ?? '');
      return delay(undefined);
    },
    // The counts start again and recharges stay. Every period gets its own fee: one already added by hand for that month, or a new one.
    renew: (id, raw) => {
      const parsed = renewSchema.safeParse(raw), b = client(id);
      if (!parsed.success) return invalid(parsed);
      if (!b) return fail('Business not found');
      const r = parsed.data, s = stateOf(id);
      if (r.startsOn <= s.endsOn) return fail(`The present package runs until ${formatDue(s.endsOn)}. Start after that`, 'startsOn');
      // Renewed early: the running period goes on until its last day, so its counts stay. (The demo has no nightly job that starts the next one.)
      if (r.startsOn <= todayIST()) Object.assign(s, { startsOn: r.startsOn, used: { ...s.used, messages: 0, calls: 0 } });
      else s.nextStartsOn = r.startsOn;
      s.endsOn = r.endsOn;
      const month = r.startsOn.slice(0, 7), ready = feeFor(id, month, true);
      if (ready) fees.get(ready.id)!.used = true;
      else {
        push({ businessId: id, kind: 'monthly_fee', amount: r.amount, on: todayIST(), due: r.due, note: `${formatDue(r.startsOn)} to ${formatDue(r.endsOn)}` });
        fees.set(entries.at(-1)!.id, { month, used: true });
      }
      log(`Renewed the package until ${formatDue(r.endsOn)}`, b.name);
      return delay(undefined);
    },
  };
  const mine: ClientPackageRepository = {
    get: (id) => {
      const b = client(id);
      return b ? delay({ ...packageOf(b), users: { used: usersOf(b), included: planOf(id).userLimit }, requests: requests.filter((r) => r.businessId === id).reverse() }) : fail('Business not found');
    },
    ask: (id, raw) => {
      const parsed = rechargeRequestSchema.safeParse(raw);
      if (!parsed.success) return invalid(parsed);
      if (requests.some((r) => r.businessId === id && r.pot === parsed.data.pot && r.status === 'waiting')) return fail('You already asked for this. Amuwa will answer that request first');
      requests.push({ ...parsed.data, id: `req${++seq}`, businessId: id, on: todayIST(), status: 'waiting', reply: '' });
      times[requests.at(-1)!.id] = { asked: new Date().toISOString() };
      return delay(undefined);
    },
  };
  const alerts = (access: TeamAccess | null, own: ID | null | undefined): Alert[] => requests.flatMap((r) => {
    const t = times[r.id], fact = (key: string, at: string, what: Alert['what']): Alert => ({ id: `${r.id}:${key}`, at, what, client: client(r.businessId)?.name ?? '', title: '', price: null, pot: r.pot, quantity: r.quantity });
    return [...(access === 'full' || access === 'billing' ? [fact('asked', t.asked, 'recharge_asked')] : []),
      ...(r.businessId === own && t.answered ? [fact('answered', t.answered, r.status === 'added' ? 'recharge_added' : 'recharge_declined')] : [])];
  });
  return { repository, mine, alerts, limitOf: (id: ID) => (client(id) ? planOf(id).userLimit : 0) };
}

export function createMockAmuwaTeam({ businesses, delay, fail, log }: Tools): { repository: AmuwaTeamRepository; member: (email: string) => TeamMember | undefined; canTake: (id: ID, businessId: ID | null) => boolean; giveClient: (id: ID, businessId: ID) => void } {
  const team: TeamMember[] = [
    { id: 'tm1', name: 'Platform Owner', email: 'owner@fms.demo', access: 'full', clientIds: [], status: 'active' },
    { id: 'tm2', name: 'Isha Deshmukh', email: 'isha@fms.demo', access: 'projects', clientIds: ['b1', 'b2'], status: 'active' },
    { id: 'tm3', name: 'Farhan Qureshi', email: 'farhan@fms.demo', access: 'projects', clientIds: ['b4', 'b5'], status: 'active' },
    { id: 'tm4', name: 'Leena Joseph', email: 'leena@fms.demo', access: 'billing', clientIds: [], status: 'active' },
  ];
  let seq = team.length;
  const known = (ids: ID[]) => ids.filter((id) => businesses.some((b) => b.id === id));
  const repository: AmuwaTeamRepository = {
    list: () => delay(team),
    add: (raw) => {
      const parsed = teamMemberSchema.safeParse(raw);
      if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
      const i = parsed.data;
      if (team.some((m) => m.email === i.email)) return fail('This person is already on the team', 'email');
      const m: TeamMember = { ...i, id: `tm${++seq}`, clientIds: i.access === 'projects' ? known(i.clientIds) : [], status: 'invited' };
      team.push(m); log('Added team member', m.email);
      return delay(m);
    },
    update: (id, change) => {
      const m = team.find((x) => x.id === id);
      if (!m) return fail('Person not found');
      const next = { ...m, ...change };
      // Somebody must always be able to manage the platform.
      if (!team.some((x) => { const y = x.id === id ? next : x; return y.access === 'full' && y.status === 'active'; })) return fail('At least one active person needs full access');
      Object.assign(m, next, { clientIds: next.access === 'projects' ? known(next.clientIds) : [] });
      log(change.status === 'disabled' ? 'Removed team access' : 'Changed team access', m.email, change.status === 'disabled' ? 'warning' : 'info');
      return delay(m);
    },
  };
  return { repository, member: (email) => team.find((m) => m.email === email.toLowerCase()),
    canTake: (id, businessId) => team.some((m) => m.id === id && mayWorkFor(m, businessId)),
    /** A new client's lead: project people get the client on their list. */
    giveClient: (id: ID, businessId: ID) => { const m = team.find((x) => x.id === id); if (m?.access === 'projects' && !m.clientIds.includes(businessId)) m.clientIds.push(businessId); } };
}
