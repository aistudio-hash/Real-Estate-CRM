/** Site visit rules: grouping by day and the visit → booking conversion. Pure functions, IST dates. */
import type { Lead, SiteVisit } from './types';
import { todayIST } from '@/lib/format';

export const visitDay = (v: SiteVisit) => todayIST(new Date(v.at));
export type VisitView = 'today' | 'upcoming' | 'past';

export function visitsFor(view: VisitView, visits: SiteVisit[], now = new Date()): SiteVisit[] {
  const today = todayIST(now);
  const pick = visits.filter((v) => (view === 'today' ? visitDay(v) === today : view === 'upcoming' ? visitDay(v) > today : visitDay(v) < today));
  return pick.sort((a, b) => (view === 'past' ? b.at.localeCompare(a.at) : a.at.localeCompare(b.at)));
}

/** Of the visits that happened, how many led to a booking. No-shows count as not visited. */
export function visitConversion(visits: SiteVisit[], leads: Lead[]) {
  const done = visits.filter((v) => v.status === 'completed');
  const booked = done.filter((v) => leads.find((l) => l.id === v.leadId)?.stage === 'booking').length;
  const noShows = visits.filter((v) => v.status === 'no_show').length;
  const held = done.length + noShows;
  return { completed: done.length, booked, pct: done.length ? Math.round((booked / done.length) * 100) : 0, showRatePct: held ? Math.round((done.length / held) * 100) : 0 };
}
