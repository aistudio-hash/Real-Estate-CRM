/**
 * Stage-by-stage follow-up cycle (adapted from the Sales Admin "stage-by-stage cycle").
 * Three cycle stages sit over the seven funnel steps; each has its own Day 1/3/7/15/21 messages.
 * The funnel stage decides when a lead moves on (a reply or a booking moves it there); these rules
 * only follow it, and close leads that stay silent. Pure functions: the screens and the repository share them.
 */
import type { FunnelStage, LeadFlow, QualificationStatus } from './types';

export type FlowStage = LeadFlow['stage'];
export const FLOW_DAYS = [1, 3, 7, 15, 21] as const;
const DAY = 86_400_000;
/** A silent lead closes this long after its stage's Day 21 is due. */
export const CLOSE_AFTER_DAYS = 3;

export const FLOW_STAGES: { id: FlowStage; label: string; who: string; days: Record<(typeof FLOW_DAYS)[number], string> }[] = [
  { id: 'awareness', label: 'Awareness', who: 'New and contacted leads, no reply yet',
    days: { 1: 'Introduce the project', 3: 'Location and connectivity', 7: '3D walkthrough video', 15: 'Price and payment plan', 21: 'Last check-in' } },
  { id: 'conversation', label: 'Conversation', who: 'Replied: qualifying, in discussion, site visit, negotiation',
    days: { 1: 'Thank them, ask what they need', 3: 'Matching units and floor plans', 7: 'Invite to a site visit', 15: 'Home loan help and offers', 21: 'Final nudge before a person steps in' } },
  { id: 'conversion', label: 'Conversion', who: 'Booked: token paid',
    days: { 1: 'Booking welcome and documents list', 3: 'Agreement signing date', 7: 'Payment schedule', 15: 'Construction update', 21: 'Ask for a referral' } },
];
export const flowLabel = (s: FlowStage) => FLOW_STAGES.find((x) => x.id === s)!.label;
const RANK: Record<FlowStage, number> = { awareness: 0, conversation: 1, conversion: 2 };

/** Which cycle stage a funnel step belongs to. */
export function flowStageOf(stage: FunnelStage): FlowStage {
  if (stage === 'acquisition' || stage === 'awareness') return 'awareness';
  return stage === 'booking' ? 'conversion' : 'conversation';
}

/** Day 1 of a new stage goes out at the next 09:00 India time (UTC+5:30, no daylight saving). */
export function nextNineIST(now: Date): Date {
  const nine = new Date(now);
  nine.setUTCHours(3, 30, 0, 0); // 09:00 IST
  return nine > now ? nine : new Date(nine.getTime() + DAY);
}
export const dayAt = (flow: LeadFlow, day: number) => new Date(new Date(flow.startedAt).getTime() + (day - 1) * DAY);
const closesAt = (flow: LeadFlow) => new Date(dayAt(flow, 21).getTime() + CLOSE_AFTER_DAYS * DAY);
const after = (at: string | undefined, start: string) => !!at && Date.parse(at) >= Date.parse(start);
/** A reply, or the team working on the lead, since this stage started: not silent. */
const repliedInStage = (flow: LeadFlow) => after(flow.lastReplyAt, flow.startedAt) || after(flow.lastWorkedAt, flow.startedAt);

export type FlowState = 'active' | 'closing_soon' | 'needs_attention' | 'closed';
export interface FlowStatus { state: FlowState; lastSent?: number; nextDay?: number; nextAt?: Date; closesAt?: Date }

export function flowStatus(flow: LeadFlow, now: Date): FlowStatus {
  if (flow.closedAt) return { state: 'closed' };
  const sent = FLOW_DAYS.filter((d) => dayAt(flow, d) <= now);
  const lastSent = sent.at(-1);
  const nextDay = FLOW_DAYS.find((d) => dayAt(flow, d) > now);
  if (nextDay) return { state: 'active', lastSent, nextDay, nextAt: dayAt(flow, nextDay) };
  // Day 21 is out: a booked or still-talking lead needs a person; a silent one is about to close.
  if (flow.stage === 'conversion' || repliedInStage(flow)) return { state: 'needs_attention', lastSent };
  return { state: 'closing_soon', lastSent, closesAt: closesAt(flow) };
}

/** Funnel strip steps: a stage's "follow-up" step holds leads whose Day 1 is already out. */
export type FlowStep = FlowStage | `${FlowStage}_fu` | 'closed';
export function flowStep(flow: LeadFlow, now: Date): FlowStep {
  const s = flowStatus(flow, now);
  if (s.state === 'closed') return 'closed';
  return s.nextDay && s.nextDay > 1 ? `${flow.stage}_fu` : flow.stage;
}

export type FlowDecision = { kind: 'move'; to: FlowStage; reason: string } | { kind: 'close'; reason: string } | null;

export function decideFlow(lead: { stage: FunnelStage; qualification: QualificationStatus; flow: LeadFlow }, now: Date): FlowDecision {
  const { flow } = lead;
  if (flow.closedAt) return null;
  if (lead.qualification === 'not_qualified') return { kind: 'close', reason: 'Marked “Not a fit”' };
  const target = flowStageOf(lead.stage);
  if (RANK[target] > RANK[flow.stage]) return { kind: 'move', to: target, reason: target === 'conversion' ? 'Booking made' : 'Replied positively' };
  if (flow.stage !== 'conversion' && !repliedInStage(flow) && now >= closesAt(flow))
    return { kind: 'close', reason: `No reply or activity after ${flowLabel(flow.stage)} Day 21` };
  return null;
}

/** A fresh stage: Day 1 at the next 09:00 India time; the old stage's remaining messages are dropped. */
export const startStage = (stage: FlowStage, now: Date): LeadFlow => ({ stage, startedAt: nextNineIST(now).toISOString() });
