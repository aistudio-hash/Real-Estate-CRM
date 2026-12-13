import type { Context } from 'hono';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';

type C = Context<AppEnv>;
const STAGES = ['acquisition', 'awareness', 'qualification', 'sales_conversation', 'site_visit', 'negotiation', 'booking'] as const;
type SummaryRow = { new_leads: number; new_leads_prev: number; qualified: number; bookings: number; stage_counts: Record<string, number> };
type AttentionRow = { id: string; kind: 'task' | 'lead'; lead_id: string; customer_name: string; urgency: 'overdue' | 'today' | 'new'; reason: string; due: string | null };

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/**
 * Home numbers for the signed-in business, counted in the database over every lead and visit. Booking value and AI calling
 * are not connected yet, so they are null rather than zero.
 */
export const dashboardController = {
  get: async (c: C) => {
    const db = userDb(c.env, c.get('caller').token);
    const [summary, attention, visits] = await Promise.all([db.rpc('dashboard_summary').single<SummaryRow>(), db.rpc('dashboard_attention'),
      db.rpc('visit_summary').single<{ this_month: number; this_saturday: number }>()]);
    if (summary.error) throw new Error(`dashboard summary failed: ${summary.error.code}`);
    if (visits.error) throw new Error(`visit summary failed: ${visits.error.code}`);
    if (attention.error) throw new Error(`dashboard attention failed: ${attention.error.code}`);
    const s = summary.data;
    return ok(c, {
      summary: {
        newLeads: s.new_leads, newLeadsDeltaPct: s.new_leads_prev ? pct(s.new_leads - s.new_leads_prev, s.new_leads_prev) : null, qualified: s.qualified,
        bookings: s.bookings, conversionPct: pct(s.bookings, s.new_leads), bookingValue: null, siteVisits: visits.data.this_month, siteVisitsThisSaturday: visits.data.this_saturday, aiCalls: null,
        stageCounts: Object.fromEntries(STAGES.map((st) => [st, s.stage_counts[st] ?? 0])),
      },
      attention: (attention.data as AttentionRow[]).map((a) => ({ id: a.id, kind: a.kind, leadId: a.lead_id, customerName: a.customer_name, urgency: a.urgency,
        reason: a.reason, action: a.kind === 'task' ? 'Mark done' : 'Assign', due: a.due ?? undefined })),
    });
  },
};
