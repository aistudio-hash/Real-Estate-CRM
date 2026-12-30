/**
 * What a client owes Amuwa: the bill (charges and payments), AI credits and Amuwa's own team. Pure rules and zod schemas,
 * shared by the Super Admin screens and, later, the API. All money is in whole rupees with GST already included.
 */
import { z } from 'zod';
import type { ID } from './types';

export type Plan = 'Standard' | 'Growth' | 'Enterprise';
/** What a new client starts with. Example figures until the owner confirms the plans; every client's own can be changed. */
export const PLAN_DEFAULTS: Record<Plan, { monthlyFee: number; userLimit: number; monthlyCredits: number }> = {
  Standard: { monthlyFee: 25_000, userLimit: 6, monthlyCredits: 1_000 },
  Growth: { monthlyFee: 27_500, userLimit: 12, monthlyCredits: 2_000 },
  Enterprise: { monthlyFee: 30_000, userLimit: 25, monthlyCredits: 3_000 },
};

export const CHARGE_LABEL = { monthly_fee: 'Monthly fee', recharge: 'AI credit recharge', setup_fee: 'Set-up fee', other: 'Other charge' } as const;
export type ChargeKind = keyof typeof CHARGE_LABEL;
export const PAYMENT_METHODS = ['UPI', 'Bank transfer', 'Cheque', 'Cash', 'TDS deducted by client'] as const;

export interface BillEntry {
  id: ID; businessId: ID; kind: ChargeKind | 'payment'; amount: number;
  /** The day it was added or paid (YYYY-MM-DD). */
  on: string;
  /** Charges only: pay by this day. */
  due: string | null;
  /** Recharges only. */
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
  businessId: ID; monthlyFee: number; userLimit: number; monthlyCredits: number; creditsLeft: number; balance: Balance; receivedThisMonth: number;
}

const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);

/** What is still unpaid of each charge: payments settle the oldest charge first. Moving a due date does not change that order. */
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

/** A suggestion for the person deciding (docs: late payment policy). Nothing happens by itself. */
export function lateStep(daysLate: number): string | null {
  if (daysLate <= 0) return null;
  if (daysLate <= 5) return 'Call the client and agree a payment date.';
  if (daysLate <= 20) return 'Send a last reminder. Tell the client that access may be stopped.';
  return 'Stop access, or agree a new date with the client.';
}

const rupees = z.number({ message: 'Enter an amount' }).int('Enter whole rupees').min(1, 'Enter an amount').max(10_000_000, 'That is more than ₹1 crore. Check the amount');
const day = z.iso.date('Pick a date');
const note = z.string().trim().max(200, 'Keep it under 200 characters');

export const chargeSchema = z.object({
  kind: z.enum(['monthly_fee', 'recharge', 'setup_fee', 'other']),
  amount: rupees,
  due: day,
  credits: z.number({ message: 'Enter the credits' }).int('Enter whole credits').min(0).max(1_000_000, 'That is too many credits'),
  note,
}).refine((c) => c.kind !== 'recharge' || c.credits > 0, { path: ['credits'], message: 'Enter how many credits to add' })
  .refine((c) => c.kind !== 'other' || c.note.length > 1, { path: ['note'], message: 'Say what the charge is for' });
export type ChargeInput = z.infer<typeof chargeSchema>;

export const paymentSchema = z.object({
  amount: rupees, on: day, method: z.enum(PAYMENT_METHODS), reference: z.string().trim().max(60, 'Keep it under 60 characters'), note,
});
export type PaymentInput = z.infer<typeof paymentSchema>;

export const planSchema = z.object({
  plan: z.enum(['Standard', 'Growth', 'Enterprise']),
  monthlyFee: rupees,
  userLimit: z.number({ message: 'Enter a number' }).int().min(1, 'At least 1').max(1_000, 'At most 1,000'),
  monthlyCredits: z.number({ message: 'Enter a number' }).int().min(0, 'Can’t be below 0').max(1_000_000, 'That is too many credits'),
});
export type PlanInput = z.infer<typeof planSchema>;

// ── Amuwa's own team ──
export const TEAM_ACCESS = {
  full: { label: 'Full access', can: 'Clients, billing, team and stopping access' },
  billing: { label: 'Billing', can: 'Bills, payments, dues and recharges' },
  projects: { label: 'Projects', can: 'Assigned clients and their projects, no billing' },
} as const;
export type TeamAccess = keyof typeof TEAM_ACCESS;
export interface TeamMember { id: ID; name: string; email: string; access: TeamAccess; /** Only for "projects" access: the clients they work on. */ clientIds: ID[]; status: 'active' | 'invited' | 'disabled' }

export const teamMemberSchema = z.object({
  name: z.string().trim().min(2, 'Enter their name').max(60),
  email: z.string().trim().toLowerCase().min(1, 'Enter their email').email('Enter a valid email address'),
  access: z.enum(['full', 'billing', 'projects']),
  clientIds: z.array(z.string()),
});
export type TeamMemberInput = z.infer<typeof teamMemberSchema>;
