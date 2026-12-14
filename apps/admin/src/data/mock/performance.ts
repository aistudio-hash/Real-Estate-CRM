/**
 * Demo version of the Performance page, built from the demo leads, history and visits with the same rules as the
 * database function team_performance_report (simplified: the demo has no Crocodial calls, so a logged call counts as connected).
 */
import type { Executive, FunnelStage, Lead, SiteVisit, TimelineEvent } from '../types';
import type { PerformanceReport } from '../repositories';

const ORDER: FunnelStage[] = ['acquisition', 'awareness', 'qualification', 'sales_conversation', 'site_visit', 'negotiation', 'booking'];
const DAY = 86_400_000;

/** A real follow-up: a note, WhatsApp or call written by a team member (not automation, AI or the customer). */
const isFollowUp = (e: TimelineEvent, names: Set<string>) =>
  names.has(e.actor) && (e.kind === 'whatsapp' || e.kind === 'call' || (e.kind === 'note' && !e.title.startsWith('Follow-up set for')));

/** Midnight India time, (days - 1) days before `now`. */
export const periodStart = (days: number, now: Date) => {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3_600_000 - (days - 1) * DAY;
};

export function performanceDemo(
  { days, now, leads, timeline, visits, people }:
  { days: 1 | 7 | 30; now: Date; leads: Lead[]; timeline: TimelineEvent[]; visits: SiteVisit[]; people: Executive[] },
): PerformanceReport {
  const start = periodStart(days, now);
  const t = now.getTime();
  const names = new Set(people.map((p) => p.name));
  const inPeriod = (at: string) => { const x = Date.parse(at); return x >= start && x <= t; };
  const isOpen = (l: Lead) => l.stage !== 'booking' && l.qualification !== 'not_qualified' && !l.flow?.closedAt;
  const receivedAt = (l: Lead) => Math.max(Date.parse(l.createdAt), ...timeline.filter((e) => e.leadId === l.id && e.kind === 'assignment').map((e) => Date.parse(e.at)));
  const fu = timeline.filter((e) => isFollowUp(e, names) && inPeriod(e.at));

  const rows = people.map((p) => {
    const mine = fu.filter((e) => e.actor === p.name);
    const stageMoves = timeline.filter((e) => e.kind === 'stage' && inPeriod(e.at));
    const hosted = visits.filter((v) => v.ownerId === p.id && v.status === 'completed' && inPeriod(v.at));
    return {
      profileId: p.id, name: p.name, role: p.role,
      newLeads: leads.filter((l) => l.ownerId === p.id && receivedAt(l) >= start).length,
      openLeads: leads.filter((l) => l.ownerId === p.id && isOpen(l)).length,
      followedUp: new Set(mine.map((e) => e.leadId)).size,
      connected: mine.filter((e) => e.kind === 'call').length,
      attempts: 0,
      notes: mine.filter((e) => e.kind === 'note').length,
      movedForward: stageMoves.filter((e) => e.actor === p.name && e.meta?.from && e.meta.to && ORDER.indexOf(e.meta.to) > ORDER.indexOf(e.meta.from)).length,
      visits: hosted.length,
      aiVisits: hosted.filter((v) => v.bookedVia === 'AI call').length,
      bookings: new Set(stageMoves.filter((e) => e.meta?.to === 'booking' && leads.find((l) => l.id === e.leadId)?.ownerId === p.id).map((e) => e.leadId)).size,
    };
  }).sort((a, b) => a.name.localeCompare(b.name));

  const upcoming = new Set(visits.filter((v) => (v.status === 'scheduled' || v.status === 'confirmed') && Date.parse(v.at) > t).map((v) => v.leadId));
  const attention = leads.filter((l) => l.ownerId && isOpen(l) && !upcoming.has(l.id)).flatMap((l) => {
    const from = receivedAt(l);
    const touches = timeline.filter((e) => e.leadId === l.id && isFollowUp(e, names) && Date.parse(e.at) >= from).map((e) => Date.parse(e.at));
    const last = touches.length ? Math.max(...touches) : null;
    const idle = t - (last ?? from);
    const limit = (l.stage === 'negotiation' ? 3 : 7) * DAY;
    if (!(last === null && idle > DAY) && idle <= limit) return [];
    const owner = people.find((p) => p.id === l.ownerId);
    return [{
      leadId: l.id, customerName: l.customerName, ownerId: l.ownerId!, ownerName: owner?.name ?? 'Unknown', stage: l.stage,
      daysUntouched: Math.floor(idle / DAY), reason: last === null ? 'new_not_contacted' as const : 'untouched' as const,
    }];
  }).sort((a, b) => b.daysUntouched - a.daysUntouched);

  return { rows, unmatched: [], attention };
}
