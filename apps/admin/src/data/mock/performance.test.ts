import { describe, expect, it } from 'vitest';
import type { Executive, Lead, SiteVisit, TimelineEvent } from '../types';
import { performanceDemo } from './performance';

const now = new Date('2026-12-11T18:00:00+05:30');
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const people: Executive[] = [{ id: 'e2', name: 'Siddharth Pawar', initials: 'SP', role: 'sales_executive' }];
const lead = (id: string, over: Partial<Lead> = {}): Lead => ({
  id, customerName: id, phoneMasked: '', language: null, projectId: 'p1', source: 'Walk-in', stage: 'qualification', qualification: 'in_progress',
  automation: 'not_enrolled', communication: 'none', ownerId: 'e2', score: 50, requirements: {}, lastActivity: '', nextStep: '', createdAt: ago(20), ...over,
});
const ev = (leadId: string, kind: TimelineEvent['kind'], daysAgo: number, actor = 'Siddharth Pawar', title = 'Note'): TimelineEvent =>
  ({ id: `${leadId}-${kind}-${daysAgo}-${title}`, leadId, at: ago(daysAgo), kind, actor, title });

describe('performanceDemo', () => {
  const leads = [
    lead('fresh', { createdAt: ago(0.1) }), lead('stale-new', { createdAt: ago(1.5) }), lead('eight'), lead('six'),
    lead('nego', { stage: 'negotiation' }), lead('not-fit', { qualification: 'not_qualified' }), lead('visit'),
  ];
  const timeline = [
    ev('eight', 'note', 8), ev('six', 'note', 6), ev('nego', 'note', 4),
    ev('six', 'note', 0), ev('six', 'note', 0, 'Siddharth Pawar', 'Follow-up set for Fri'),
    ev('eight', 'ai_call', 0, 'Saanvi (AI)'), ev('stale-new', 'whatsapp', 0.2, 'Automation'),
  ];
  const visits: SiteVisit[] = [{ id: 'v', leadId: 'visit', projectId: 'p1', at: ago(-2), ownerId: 'e2', status: 'scheduled', bookedVia: 'Executive' }];
  const r = performanceDemo({ days: 30, now, leads, timeline, visits, people });

  it('counts distinct leads followed up and real notes only', () => {
    expect(r.rows[0]).toMatchObject({ followedUp: 3, notes: 4, openLeads: 6 });
  });

  it('flags new leads after 24 hours, others after 7 days or 3 in negotiation, and skips not-a-fit and booked visits', () => {
    expect(r.attention.map((a) => a.leadId).sort()).toEqual(['eight', 'nego', 'stale-new']);
    expect(r.attention.find((a) => a.leadId === 'stale-new')?.reason).toBe('new_not_contacted');
  });
});
