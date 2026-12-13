import { describe, expect, it } from 'vitest';
import { decideFlow, flowStageOf, flowStatus, flowStep, nextNineIST } from './flow';
import { createMockRepositories } from './repositories';
import type { LeadFlow } from './types';

const now = new Date('2026-12-12T06:00:00Z'); // 11:30 India time
const ago = (days: number) => new Date(now.getTime() - days * 864e5).toISOString();
const flow = (stage: LeadFlow['stage'], daysIn: number, repliedDaysAgo?: number): LeadFlow =>
  ({ stage, startedAt: ago(daysIn), lastReplyAt: repliedDaysAgo === undefined ? undefined : ago(repliedDaysAgo) });

describe('follow-up cycle rules', () => {
  it('maps funnel steps to cycle stages', () => {
    expect(flowStageOf('acquisition')).toBe('awareness');
    expect(flowStageOf('site_visit')).toBe('conversation');
    expect(flowStageOf('booking')).toBe('conversion');
  });

  it('schedules Day 1 at the next 09:00 India time', () => {
    expect(nextNineIST(now).toISOString()).toBe('2026-12-13T03:30:00.000Z'); // past 09:00 today → tomorrow
    expect(nextNineIST(new Date('2026-12-12T01:00:00Z')).toISOString()).toBe('2026-12-12T03:30:00.000Z');
  });

  it('works out the last sent and next day', () => {
    const s = flowStatus(flow('awareness', 4.2), now);
    expect([s.state, s.lastSent, s.nextDay]).toEqual(['active', 3, 7]);
    expect(flowStep(flow('awareness', 4.2), now)).toBe('awareness_fu');
    expect(flowStep(flow('awareness', -0.5), now)).toBe('awareness'); // Day 1 not out yet
  });

  it('moves a lead when the funnel stage moved on', () => {
    expect(decideFlow({ stage: 'qualification', qualification: 'in_progress', flow: flow('awareness', 4) }, now))
      .toEqual({ kind: 'move', to: 'conversation', reason: 'Replied positively' });
    expect(decideFlow({ stage: 'booking', qualification: 'qualified', flow: flow('conversation', 4) }, now))
      .toEqual({ kind: 'move', to: 'conversion', reason: 'Booking made' });
  });

  it('closes silent leads only after Day 21 + 3 days, never booked or replying ones', () => {
    const lead = (f: LeadFlow, stage: 'awareness' | 'sales_conversation' | 'booking' = 'awareness') => ({ stage, qualification: 'new' as const, flow: f });
    expect(decideFlow(lead(flow('awareness', 22)), now)).toBeNull(); // Day 21 out, still inside the 3 days
    expect(flowStatus(flow('awareness', 22), now).state).toBe('closing_soon');
    expect(decideFlow(lead(flow('awareness', 24)), now)).toEqual({ kind: 'close', reason: 'No reply or activity after Awareness Day 21' });
    // Real data has no replies until messaging exists: a lead the team worked on in this stage is not silent.
    expect(decideFlow(lead({ ...flow('conversation', 30), lastWorkedAt: ago(5) }, 'sales_conversation'), now)).toBeNull();
    expect(decideFlow(lead({ ...flow('conversation', 30), lastWorkedAt: ago(31) }, 'sales_conversation'), now)?.kind).toBe('close');
    expect(decideFlow(lead(flow('conversation', 30, 2), 'sales_conversation'), now)).toBeNull(); // replied in this stage
    expect(decideFlow(lead(flow('conversion', 60), 'booking'), now)).toBeNull();
    expect(flowStatus(flow('conversion', 60), now).state).toBe('needs_attention');
  });

  it('closes a lead marked “Not a fit”', () => {
    expect(decideFlow({ stage: 'qualification', qualification: 'not_qualified', flow: flow('conversation', 3) }, now))
      .toEqual({ kind: 'close', reason: 'Marked “Not a fit”' });
  });
});

describe('follow-up cycle repository', () => {
  it('moves and closes the demo leads, and reopens a closed one', async () => {
    const repo = createMockRepositories({ latency: 0 });
    const r = await repo.flow.run();
    expect(r.moved.map((m) => [m.id, m.to])).toEqual([['L1', 'conversation'], ['L13', 'conversion']]);
    expect(r.closed.map((c) => c.id).sort()).toEqual(['L10', 'L7']);
    expect((await repo.flow.run()).moved).toHaveLength(0); // a second run changes nothing
    await expect(repo.flow.reopen('L10')).rejects.toThrow('Not a fit');
    const reopened = await repo.flow.reopen('L7');
    expect(reopened.flow?.closedAt).toBeUndefined();
    expect(reopened.flow?.stage).toBe('conversation');
  });
});
