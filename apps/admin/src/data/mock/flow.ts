/**
 * Fictional follow-up cycle positions for the demo leads, relative to page load.
 * Some are deliberately one step behind their funnel stage, or silent past Day 21,
 * so "Check replies and bookings now" has something to move and close.
 */
import type { ID, Lead, LeadFlow } from '../types';
import { flowStageOf, startStage } from '../flow';

const DAY = 86_400_000;
/** daysIn: days since this stage's Day 1; repliedDaysAgo: last reply; stage: when not the funnel's own. */
const SEED: Record<ID, { daysIn: number; repliedDaysAgo?: number; stage?: LeadFlow['stage'] }> = {
  L1: { daysIn: 4.2, repliedDaysAgo: 0.4, stage: 'awareness' }, // replied: moves to Conversation
  L2: { daysIn: 9.3, repliedDaysAgo: 1 },
  L3: { daysIn: 16.2, repliedDaysAgo: 0.1 },
  L4: { daysIn: 2.4, repliedDaysAgo: 1 },
  L6: { daysIn: 19.6, repliedDaysAgo: 0.1 },
  L7: { daysIn: 25.1 }, // silent past Day 21: closes
  L8: { daysIn: 22.2, repliedDaysAgo: 0.2 }, // Day 21 out, still talking: needs a person
  L9: { daysIn: 1.2 },
  L10: { daysIn: 6.4, repliedDaysAgo: 5 }, // not a fit: closes
  L11: { daysIn: 12.3, repliedDaysAgo: 2 },
  L12: { daysIn: 7.5, repliedDaysAgo: 3 },
  L13: { daysIn: 18.1, repliedDaysAgo: 1, stage: 'conversation' }, // booked: moves to Conversion
};

export function seedFlow(lead: Lead, now: Date): LeadFlow {
  const s = SEED[lead.id];
  if (!s) return startStage(flowStageOf(lead.stage), now); // e.g. L5, captured minutes ago: Day 1 next
  const iso = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY).toISOString();
  const day1 = new Date(now.getTime() - s.daysIn * DAY);
  day1.setUTCHours(3, 30, 0, 0); // messages go out at 09:00 India time
  return { stage: s.stage ?? flowStageOf(lead.stage), startedAt: day1.toISOString(), lastReplyAt: s.repliedDaysAgo === undefined ? undefined : iso(s.repliedDaysAgo) };
}
