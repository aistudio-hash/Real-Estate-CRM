/**
 * What a client owes Amuwa: the bill (charges and payments), AI credits and Amuwa's own team. Pure rules and zod schemas,
 * shared by the Super Admin screens, the client's own Plan & usage page and, later, the API. All money is in whole rupees with GST
 * already included.
 */
import { z } from 'zod';
import type { ID } from './types';

/** The one package every client starts with (owner's plan, 30 Dec 2026); a client's own figures can be changed. Calling credit is in rupees. */
export const PACKAGE = { monthlyFee: 30_000, userLimit: 6, messages: 10_000, calls: 1_000, pages: 2, crocodialUsers: 2 };
export type PackageLimits = typeof PACKAGE;

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

// ── What the package counts ──
export const POTS = {
  messages: { label: 'WhatsApp messages', ask: 'More WhatsApp messages', unit: 'messages', charge: 'messages' },
  calls: { label: 'AI calling credit', ask: 'More AI calling credit', unit: 'rupees', charge: 'recharge' },
  pages: { label: 'Project pages on the website', ask: 'Another project page', unit: 'pages', charge: 'page' },
} as const;
export type Pot = keyof typeof POTS;
/** `used` comes out of the package first. `extra` is what is left of recharges: it stays while the client keeps renewing. */
export interface Usage {
  included: number; used: number; extra: number;
  /** Used above the package and every recharge so far: the next recharge covers this first. */
  over?: number;
  /** Real calls only: the time talked. The price of a minute is not agreed yet, so it does not come out of the credit. */
  seconds?: number;
}
export const leftOf = (u: Usage) => Math.max(0, u.included - u.used) + u.extra;
/** From 80% used with no recharge behind it. */
export const runningLow = (u: Usage) => u.included > 0 && leftOf(u) <= u.included * 0.2;
/** Agreed so far: ₹1 of calling credit costs ₹1, and an extra page ₹5,000. The price of extra messages is still to be decided. */
export const priceOf = (pot: Pot, quantity: number): number | null => (pot === 'calls' ? quantity : pot === 'pages' ? quantity * 5_000 : null);

// ── Renewal ──
// shortcut: the reminder starts 7 days before the end, make it a setting once the owner has fixed the days.
export const REMIND_DAYS = 7;
export type Renewal = { state: 'active' | 'soon' | 'ended'; days: number };
/** The last day still counts. `days` is how many are left, or how many days ago it ended. */
export function renewalOf(endsOn: string, today: string): Renewal {
  const left = days(today, endsOn);
  return left < 0 ? { state: 'ended', days: -left } : { state: left <= REMIND_DAYS ? 'soon' : 'active', days: left };
}
/** One month from `start`, last day included: 5 Jan to 4 Feb. A start on the 31st ends on the last day of a shorter month. */
export function monthEnd(start: string): string {
  const [y, m, d] = start.split('-').map(Number) as [number, number, number];
  const lastOfNext = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(d > lastOfNext ? Date.UTC(y, m, lastOfNext) : Date.UTC(y, m, d - 1)).toISOString().slice(0, 10);
}
export const dayAfter = (day: string) => new Date(Date.parse(day) + 864e5).toISOString().slice(0, 10);

export interface RechargeRequest { id: ID; businessId: ID; pot: Pot; quantity: number; note: string; on: string; status: 'waiting' | 'added' | 'declined'; /** Why it was declined, for the client to read. */ reply: string }
export const declineSchema = z.object({ reason: z.string().trim().min(5, 'Tell the client why, in 5 to 200 characters').max(200, 'Keep it under 200 characters') });
export const rechargeRequestSchema = z.object({
  pot: z.enum(['messages', 'calls', 'pages']),
  quantity: z.number({ message: 'Enter how much you need' }).int('Enter a whole number').min(1, 'Enter how much you need').max(1_000_000, 'That is too much'),
  note: z.string().trim().max(200, 'Keep it under 200 characters'),
});
export type RechargeRequestInput = z.infer<typeof rechargeRequestSchema>;

/** What a client sees of its own package: never another client, and no bills. */
export interface ClientPackage {
  startsOn: string; endsOn: string;
  /** Renewed before the end: the day the counts start again. */
  nextStartsOn: string | null;
  usage: Record<Pot, Usage>; users: { used: number; included: number }; crocodialUsers: { used: number; included: number };
  requests: RechargeRequest[];
}

export const CHARGE_LABEL = {
  monthly_fee: 'Monthly fee', recharge: 'AI calling recharge', messages: 'WhatsApp message recharge', page: 'Extra project page', setup_fee: 'Set-up fee', other: 'Other charge',
} as const;
/** Charges that add to a pot. */
export const potOf = (kind: string) => (Object.keys(POTS) as Pot[]).find((p) => POTS[p].charge === kind);
export type ChargeKind = keyof typeof CHARGE_LABEL;
export const PAYMENT_METHODS = ['UPI', 'Bank transfer', 'Cheque', 'Cash', 'TDS deducted by client'] as const;

export interface BillEntry {
  id: ID; businessId: ID; kind: ChargeKind | 'payment'; amount: number;
  /** The day it was added or paid (YYYY-MM-DD). */
  on: string;
  /** Charges only: pay by this day. */
  due: string | null;
  /** Recharges only: how much is added, in the unit of its pot. */
  credits: number | null;
  /** Payments only. */
  method: (typeof PAYMENT_METHODS)[number] | null;
  reference: string; note: string; by: string;
  /** Set when the entry was a mistake: it stays on the list but no longer counts. */
  cancelled: string | null;
}

export interface Balance {
  /** Everything not paid yet, late or not. */
  due: number;
  /** The part whose date has passed. */
  overdue: number;
  daysLate: number;
  /** The next date something has to be paid by. */
  nextDue: string | null;
  /** Paid more than was charged. */
  advance: number;
}
export interface ClientAccount {
  businessId: ID; monthlyFee: number; userLimit: number; crocodialUsers: ClientPackage['crocodialUsers']; startsOn: string; endsOn: string; nextStartsOn: string | null;
  usage: Record<Pot, Usage>; balance: Balance; receivedThisMonth: number;
}

/** What is still unpaid of each charge: payments settle the oldest charge first (give the entries oldest first, that decides within a day). Moving a due date does not change that order. */
export function unpaid(entries: BillEntry[]): Map<ID, number> {
  const live = entries.filter((e) => !e.cancelled);
  let paid = live.filter((e) => e.kind === 'payment').reduce((n, e) => n + e.amount, 0);
  const left = new Map<ID, number>();
  for (const c of live.filter((e) => e.kind !== 'payment').sort((a, b) => a.on.localeCompare(b.on))) {
    const settled = Math.min(paid, c.amount);
    paid -= settled;
    left.set(c.id, c.amount - settled);
  }
  return left;
}

/** `today` is a date in India (YYYY-MM-DD). Something due today is not late yet. */
export function balanceOf(entries: BillEntry[], today: string): Balance {
  const left = unpaid(entries);
  const open = entries.filter((e) => (left.get(e.id) ?? 0) > 0).map((e) => ({ due: e.due ?? e.on, left: left.get(e.id)! }));
  const late = open.filter((e) => e.due < today);
  const sum = (rows: { left: number }[]) => rows.reduce((n, r) => n + r.left, 0);
  const live = entries.filter((e) => !e.cancelled);
  const net = live.reduce((n, e) => n + (e.kind === 'payment' ? e.amount : -e.amount), 0);
  return {
    due: sum(open), overdue: sum(late), advance: Math.max(0, net),
    daysLate: late.length ? days(late.map((e) => e.due).sort()[0], today) : 0,
    nextDue: open.map((e) => e.due).filter((d) => d >= today).sort()[0] ?? null,
  };
}

/** Money that came in during a month (YYYY-MM); tax the client paid for Amuwa is not money received. */
export const receivedIn = (entries: BillEntry[], month: string) =>
  entries.filter((e) => e.kind === 'payment' && !e.cancelled && e.method !== 'TDS deducted by client' && e.on.slice(0, 7) === month).reduce((n, e) => n + e.amount, 0);

/** A suggestion for the person deciding (docs: late payment policy). Nothing happens by itself. */
export function lateStep(daysLate: number, mayStop = true): string | null {
  if (daysLate <= 0) return null;
  if (daysLate <= 5) return 'Call the client and agree a payment date.';
  if (daysLate <= 20) return 'Send a last reminder. Tell the client that access may be stopped.';
  return mayStop ? 'Stop access, or agree a new date with the client.' : 'Agree a new date with the client, or ask somebody with full access to stop access.';
}

const rupees = z.number({ message: 'Enter an amount' }).int('Enter whole rupees').min(1, 'Enter an amount').max(10_000_000, 'That is more than ₹1 crore. Check the amount');
const day = z.iso.date('Pick a date');
const note = z.string().trim().max(200, 'Keep it under 200 characters');

export const chargeSchema = z.object({
  kind: z.enum(['monthly_fee', 'recharge', 'messages', 'page', 'setup_fee', 'other']),
  amount: rupees,
  due: day,
  credits: z.number({ message: 'Enter how much to add' }).int('Enter a whole number').min(0).max(1_000_000, 'That is too much'),
  note,
}).refine((c) => !potOf(c.kind) || c.credits > 0, { path: ['credits'], message: 'Enter how much to add' })
  .refine((c) => c.kind !== 'other' || c.note.length > 1, { path: ['note'], message: 'Say what the charge is for' });
export type ChargeInput = z.infer<typeof chargeSchema>;

export const paymentSchema = z.object({
  amount: rupees, on: day, method: z.enum(PAYMENT_METHODS), reference: z.string().trim().max(60, 'Keep it under 60 characters'), note,
});
export type PaymentInput = z.infer<typeof paymentSchema>;

const upTo = (max: number) => z.number({ message: 'Enter a number' }).int('Enter a whole number').min(0, 'Can’t be below 0').max(max, 'That is too much');
export const planSchema = z.object({
  monthlyFee: rupees,
  userLimit: z.number({ message: 'Enter a number' }).int().min(1, 'At least 1').max(1_000, 'At most 1,000'),
  messages: upTo(1_000_000), calls: upTo(1_000_000), pages: upTo(100), crocodialUsers: upTo(100),
});
export type PlanInput = z.infer<typeof planSchema>;

export const renewSchema = z.object({ startsOn: day, endsOn: day, amount: rupees, due: day })
  .refine((r) => r.endsOn > r.startsOn, { path: ['endsOn'], message: 'The end date must be after the start date' });
export type RenewInput = z.infer<typeof renewSchema>;

// ── Amuwa's own team ──
export const TEAM_ACCESS = {
  full: { label: 'Full access', can: 'Clients, billing, team and stopping access' },
  billing: { label: 'Billing', can: 'Bills, payments, dues and recharges' },
  projects: { label: 'Projects', can: 'Assigned clients, their projects and tasks, no billing' },
} as const;
export type TeamAccess = keyof typeof TEAM_ACCESS;
const OPENS: Record<TeamAccess, RegExp> = {
  full: /^\/admin(\/|$)/, billing: /^\/admin($|\/(billing|businesses)(\/|$))/, projects: /^\/admin\/(businesses|website-requests|work)(\/|$)/,
};
/** Which pages of Amuwa's control panel a level opens. The screens only hide what the database refuses anyway (20261231000400_amuwa_levels.sql). */
export const amuwaMayOpen = (access: TeamAccess, path: string) => OPENS[access].test(path);
export interface TeamMember { id: ID; name: string; email: string; access: TeamAccess; /** Only for "projects" access: the clients they work on. */ clientIds: ID[]; status: 'active' | 'invited' | 'disabled' }

/** Whoever gets a task must be able to open it: not an invite that is still open; billing people have no task board, project people only their own clients. */
export const mayWorkFor = (m: TeamMember, businessId: ID | null) => m.status === 'active' && (m.access === 'full' || (m.access === 'projects' && (!businessId || m.clientIds.includes(businessId))));

export const teamMemberSchema = z.object({
  name: z.string().trim().min(2, 'Enter their name').max(60),
  email: z.string().trim().toLowerCase().min(1, 'Enter their email').email('Enter a valid email address'),
  access: z.enum(['full', 'billing', 'projects']),
  clientIds: z.array(z.string()).max(1_000),
});
export type TeamMemberInput = z.infer<typeof teamMemberSchema>;
