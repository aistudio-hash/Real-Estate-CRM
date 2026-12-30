/** Demo billing and Amuwa team: fictional clients, people and amounts, kept in memory. Dates follow the calendar, so something is always due. */
import {
  balanceOf, CHARGE_LABEL, chargeSchema, paymentSchema, PLAN_DEFAULTS, planSchema, teamMemberSchema, unpaid,
  type BillEntry, type TeamMember,
} from '@fms/shared/billing';
import type { AuditEvent, BusinessDetail, ID } from '../types';
import type { AmuwaTeamRepository, BillingRepository } from '../repositories';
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
  ['b1', 'monthly_fee', 30_000, 28, -2], ['b1', 'payment', 15_000, 22, 'UPI', 'UPI 4412'], ['b1', 'payment', 15_000, 9, 'Bank transfer', 'NEFT 9031'],
  ['b1', 'recharge', 8_000, 4, -6, 1_000],
  // Half paid, the rest is late.
  ['b2', 'monthly_fee', 27_500, 38, 8], ['b2', 'payment', 13_750, 32, 'UPI', 'UPI 7720'],
  // Nothing paid: access is stopped.
  ['b3', 'monthly_fee', 25_000, 62, 32], ['b3', 'recharge', 4_000, 50, 35, 500],
  // All clear.
  ['b4', 'monthly_fee', 27_500, 26, -4], ['b4', 'payment', 27_500, 20, 'Bank transfer', 'RTGS 1185'],
  // New client, first weeks.
  ['b5', 'setup_fee', 15_000, 20, 13], ['b5', 'payment', 15_000, 15, 'Cheque', 'Cheque 000218'], ['b5', 'monthly_fee', 25_000, 5, -25],
] as const).map((row, i) => {
  const [businessId, kind, amount, on] = row;
  const base = { id: `bill${i + 1}`, businessId, kind, amount, on: ago(on), note: '', by: 'Platform Owner', cancelled: null };
  return kind === 'payment' ? { ...base, due: null, credits: null, method: row[4] as BillEntry['method'], reference: row[5] as string }
    : { ...base, due: ago(row[4] as number), credits: (row as readonly unknown[])[5] as number ?? null, method: null, reference: '' };
});

export function createMockBilling({ businesses, delay, fail, log }: Tools) {
  const entries = seed();
  const creditsLeft: Record<ID, number> = { b1: 580, b2: 0, b3: 1_000, b4: 120, b5: 240 };
  const plans: Record<ID, { monthlyFee: number; userLimit: number; monthlyCredits: number }> = {};
  let seq = entries.length;
  const planOf = (b: BusinessDetail) => (plans[b.id] ??= { ...PLAN_DEFAULTS[b.plan] });
  const of = (id: ID) => entries.filter((e) => e.businessId === id);
  const client = (id: ID) => businesses.find((b) => b.id === id);
  const invalid = (r: Invalid) => fail(r.error.issues[0].message, String(r.error.issues[0].path[0] ?? ''));
  const push = (e: Partial<BillEntry> & Pick<BillEntry, 'businessId' | 'kind' | 'amount' | 'on'>) =>
    entries.push({ id: `bill${++seq}`, due: null, credits: null, method: null, reference: '', note: '', by: 'Platform Owner', cancelled: null, ...e });

  const repository: BillingRepository = {
    accounts: () => {
      const today = todayIST();
      return delay(businesses.map((b) => ({
        businessId: b.id, ...planOf(b), creditsLeft: (creditsLeft[b.id] ??= planOf(b).monthlyCredits), balance: balanceOf(of(b.id), today),
        receivedThisMonth: of(b.id).filter((e) => e.kind === 'payment' && !e.cancelled && e.method !== 'TDS deducted by client' && e.on.slice(0, 7) === today.slice(0, 7)).reduce((n, e) => n + e.amount, 0),
      })));
    },
    entries: (id) => delay(of(id).reverse().sort((a, b) => b.on.localeCompare(a.on))),
    savePlan: (id, raw) => {
      const parsed = planSchema.safeParse(raw), b = client(id);
      if (!parsed.success) return invalid(parsed);
      if (!b) return fail('Business not found');
      const { plan, ...limits } = parsed.data;
      if (limits.userLimit < b.users) return fail(`${b.name} already has ${b.users} users`, 'userLimit');
      b.plan = plan; plans[id] = limits;
      log(`Changed plan to ${plan}, ${rupees(limits.monthlyFee)} a month`, b.name);
      return delay(undefined);
    },
    addCharge: (id, raw) => {
      const parsed = chargeSchema.safeParse(raw), b = client(id);
      if (!parsed.success) return invalid(parsed);
      if (!b) return fail('Business not found');
      const c = parsed.data;
      if (c.kind === 'monthly_fee' && of(id).some((e) => e.kind === 'monthly_fee' && !e.cancelled && e.due?.slice(0, 7) === c.due.slice(0, 7)))
        return fail('This client already has a monthly fee due in that month', 'due');
      const credits = c.kind === 'recharge' ? c.credits : null;
      push({ businessId: id, kind: c.kind, amount: c.amount, on: todayIST(), due: c.due, credits, note: c.note });
      if (credits) creditsLeft[id] = (creditsLeft[id] ?? planOf(b).monthlyCredits) + credits;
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
      if (e.credits) creditsLeft[e.businessId] = Math.max(0, creditsLeft[e.businessId] - e.credits);
      log(`Cancelled a ${e.kind === 'payment' ? 'payment' : CHARGE_LABEL[e.kind].toLowerCase()} of ${rupees(e.amount)}: ${e.cancelled}`, client(e.businessId)?.name ?? '', 'warning');
      return delay(undefined);
    },
  };
  return { repository, limitOf: (id: ID) => { const b = client(id); return b ? planOf(b).userLimit : 0; } };
}

export function createMockAmuwaTeam({ businesses, delay, fail, log }: Tools): AmuwaTeamRepository & { isActive: (id: ID) => boolean } {
  const team: TeamMember[] = [
    { id: 'tm1', name: 'Platform Owner', email: 'owner@fms.demo', access: 'full', clientIds: [], status: 'active' },
    { id: 'tm2', name: 'Isha Deshmukh', email: 'isha@fms.demo', access: 'projects', clientIds: ['b1', 'b2'], status: 'active' },
    { id: 'tm3', name: 'Farhan Qureshi', email: 'farhan@fms.demo', access: 'projects', clientIds: ['b4', 'b5'], status: 'active' },
    { id: 'tm4', name: 'Leena Joseph', email: 'leena@fms.demo', access: 'billing', clientIds: [], status: 'active' },
  ];
  let seq = team.length;
  const known = (ids: ID[]) => ids.filter((id) => businesses.some((b) => b.id === id));
  return {
    isActive: (id) => team.some((m) => m.id === id && m.status !== 'disabled'),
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
}
