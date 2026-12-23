import type { Lead, LeadTask, TimelineEvent } from '@fms/shared/types';
import type { TaskRow, TimelineRow } from './repository';
import { maskPhone } from '@fms/shared/phone';

export type LeadRow = {
  id: string; project_id: string; customer_name: string; email: string | null; language: Lead['language']; source: Lead['source'];
  stage: Lead['stage']; qualification: Lead['qualification']; automation: Lead['automation']; communication: Lead['communication'];
  owner_id: string | null; score: number; requirements: Lead['requirements']; next_step: string; last_activity_at: string; created_at: string;
  phone: string;
  flow_stage: NonNullable<Lead['flow']>['stage']; flow_started_at: string; flow_last_reply_at: string | null; flow_closed_at: string | null; flow_closed_reason: string | null;
};

export const LEAD_COLUMNS = 'id, project_id, customer_name, email, language, source, stage, qualification, automation, communication, owner_id, score, requirements, next_step, last_activity_at, created_at, phone, flow_stage, flow_started_at, flow_last_reply_at, flow_closed_at, flow_closed_reason';

const INDIA_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }); // made once: a new one for each of 3,000 leads is slow
/** The day in India on which something happened, as YYYY-MM-DD. */
export const dayInIndia = (iso: string) => INDIA_DAY.format(new Date(iso));

export function toLead(r: LeadRow): Lead {
  const full = !r.phone.includes('•'); // the database masks numbers the caller doesn't own
  return {
    id: r.id, customerName: r.customer_name, phoneMasked: full ? maskPhone(r.phone) : r.phone, ...(full ? { phone: r.phone } : {}),
    email: r.email ?? undefined, language: r.language, projectId: r.project_id, source: r.source, stage: r.stage,
    qualification: r.qualification, automation: r.automation, communication: r.communication, ownerId: r.owner_id, score: r.score,
    requirements: r.requirements, lastActivity: r.last_activity_at, nextStep: r.next_step, createdAt: dayInIndia(r.created_at),
    flow: {
      stage: r.flow_stage, startedAt: r.flow_started_at, lastWorkedAt: r.last_activity_at, ...(r.flow_last_reply_at ? { lastReplyAt: r.flow_last_reply_at } : {}),
      ...(r.flow_closed_at ? { closedAt: r.flow_closed_at, closedReason: r.flow_closed_reason ?? undefined } : {}),
    },
  };
}

export const toEvent = (r: TimelineRow): TimelineEvent => ({
  id: r.id, leadId: r.lead_id, at: r.at, kind: r.kind as TimelineEvent['kind'], actor: r.actor_name, title: r.title,
  ...(r.body ? { body: r.body } : {}), ...(r.meta ? { meta: r.meta as TimelineEvent['meta'] } : {}),
});
export const toTask = (r: TaskRow): LeadTask => ({ id: r.id, leadId: r.lead_id, title: r.title, due: r.due, done: r.done, ownerId: r.owner_id });
