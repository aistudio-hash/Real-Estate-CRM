/** Where a lead is in the follow-up cycle: glyph + text, never colour alone. */
import { CircleAlert, CircleCheck, CircleX } from 'lucide-react';
import { Clock, Hourglass } from '@/components/ui/icons';
import { Badge } from '@/components/ui/badge';
import { flowLabel, flowStatus } from '@/data/flow';
import type { LeadFlow } from '@/data/types';
import { formatWhen } from '@/lib/format';
import { env } from '@/lib/env';

export function FlowBadge({ flow, now = new Date() }: { flow: LeadFlow; now?: Date }) {
  const s = flowStatus(flow, now);
  if (s.state === 'closed') return <Badge tone="neutral"><CircleX aria-hidden />Closed</Badge>;
  // Real data: messages are not sent until phase 3, so a passed day is "due", never "sent".
  const where = `${flowLabel(flow.stage)} · ${s.lastSent ? `Day ${s.lastSent} ${env.data === 'api' ? 'due' : 'sent'}` : 'Day 1 next'}`;
  if (s.state === 'needs_attention') return <Badge tone="warning"><CircleAlert aria-hidden />{where}</Badge>;
  if (s.state === 'closing_soon') return <Badge tone="error"><Hourglass aria-hidden />{where}</Badge>;
  return <Badge tone={flow.stage === 'conversion' ? 'success' : 'accent'}>{flow.stage === 'conversion' ? <CircleCheck aria-hidden /> : <Clock aria-hidden />}{where}</Badge>;
}

/** The plain-words next step: "Day 7 · 15 Dec, 09:00", "Closes 18 Dec, 09:00", "Needs a person"… */
export function flowNext(flow: LeadFlow, now = new Date()): string {
  const s = flowStatus(flow, now);
  if (s.state === 'closed') return flow.closedReason ?? 'Closed';
  if (s.state === 'needs_attention') return flow.stage === 'conversion' ? 'Day 21 done · hand over to the CRM team' : 'Day 21 done · still talking, a person takes over';
  if (s.state === 'closing_soon') return s.closesAt! <= now ? 'No reply after Day 21 · closes at the next check' : `No reply · closes ${formatWhen(s.closesAt!.toISOString(), now)}`;
  return `Day ${s.nextDay} · ${formatWhen(s.nextAt!.toISOString(), now)}`;
}
