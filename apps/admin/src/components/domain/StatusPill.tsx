/** Status is always glyph + text, never colour alone (WCAG 1.4.1). */
import { Circle, CircleCheck, CircleDashed, CircleX, Pause, Play, CircleAlert } from 'lucide-react';
import { env } from '@/lib/env';
import { Badge } from '@/components/ui/badge';
import { QUALIFICATION_LABEL } from '@/data/stages';
import type { AutomationStatus, QualificationStatus } from '@/data/types';

export function QualificationPill({ status }: { status: QualificationStatus }) {
  const map = {
    new: { tone: 'neutral', Icon: Circle },
    in_progress: { tone: 'ai', Icon: CircleDashed },
    qualified: { tone: 'success', Icon: CircleCheck },
    not_qualified: { tone: 'error', Icon: CircleX },
  } as const;
  const { tone, Icon } = map[status];
  return <Badge tone={tone}><Icon aria-hidden />{QUALIFICATION_LABEL[status]}</Badge>;
}

const AUTOMATION = {
  not_enrolled: { tone: 'outline', Icon: Circle, label: 'Not enrolled' },
  running: { tone: 'accent', Icon: Play, label: 'Running' },
  paused: { tone: 'warning', Icon: Pause, label: 'Paused' },
  failed: { tone: 'error', Icon: CircleAlert, label: 'Failed' },
  completed: { tone: 'success', Icon: CircleCheck, label: 'Completed' },
  exited: { tone: 'neutral', Icon: CircleX, label: 'Exited' },
} as const;
export function AutomationPill({ status }: { status: AutomationStatus }) {
  const { tone, Icon, label } = AUTOMATION[status];
  return <Badge tone={tone}><Icon aria-hidden />{label}</Badge>;
}

/** Marks demo content. Real-data mode shows no demo content, so it shows no badge. */
export const SimulatedBadge = ({ label = 'Simulated' }: { label?: string }) => env.data === 'api' ? null : (
  <Badge tone="warning" title="Demo data — no real calls or messages are sent">{label}</Badge>
);
