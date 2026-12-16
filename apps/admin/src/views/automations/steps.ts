import { GitBranch, MoveRight } from 'lucide-react';
import { Bot, Clock, MessageCircle, UserPlus, type IconComponent } from '@/components/ui/icons';
import { STAGES } from '@/data/stages';
import type { AutomationStep, AutomationTrigger, Executive, MessageTemplate } from '@/data/types';

export const TRIGGER_LABEL: Record<AutomationTrigger, string> = {
  lead_created: 'A new lead arrives', stage_changed: 'A lead moves to a stage', no_reply: 'A lead stops replying', site_visit_booked: 'A site visit is booked',
};
export const STEP_META: Record<AutomationStep['kind'], { label: string; icon: IconComponent; tone: string }> = {
  wait: { label: 'Wait', icon: Clock, tone: 'bg-sunken text-fg-secondary' },
  whatsapp: { label: 'Send WhatsApp', icon: MessageCircle, tone: 'bg-success-subtle text-success' },
  ai_call: { label: 'AI call', icon: Bot, tone: 'bg-ai-subtle text-ai' },
  assign: { label: 'Assign', icon: UserPlus, tone: 'bg-info-subtle text-info' },
  condition: { label: 'Check', icon: GitBranch, tone: 'bg-warning-subtle text-warning' },
  move_stage: { label: 'Move stage', icon: MoveRight, tone: 'bg-accent-subtle text-accent-subtle-fg' },
};
export const CONDITION_LABEL = { replied: 'the lead replied', qualified: 'the lead is qualified', budget_known: 'the budget is known' } as const;

export function newStep(kind: AutomationStep['kind']): AutomationStep {
  const id = 's' + Date.now().toString(36) + Math.floor(Math.random() * 1e3);
  switch (kind) {
    case 'wait': return { id, kind, hours: 24 };
    case 'whatsapp': return { id, kind, templateId: 'tp1' };
    case 'ai_call': return { id, kind, goal: 'Qualify budget and timeline' };
    case 'assign': return { id, kind, ownerId: 'round_robin' };
    case 'condition': return { id, kind, field: 'replied', ifFalse: 'stop' };
    case 'move_stage': return { id, kind, stage: 'sales_conversation' };
  }
}

export const formatWait = (h: number) => (h >= 24 && h % 24 === 0 ? `${h / 24} day${h === 24 ? '' : 's'}` : h < 1 ? `${Math.round(h * 60)} min` : `${h} h`);

/** Plain-language sentence for a step — used in the summary and the simulated test run. */
export function describe(s: AutomationStep, templates: MessageTemplate[], team: Executive[]): string {
  switch (s.kind) {
    case 'wait': return `Wait ${formatWait(Number(s.hours) || 0)}`;
    case 'whatsapp': return `Send the “${templates.find((t) => t.id === s.templateId)?.name ?? 'unknown'}” template on WhatsApp`;
    case 'ai_call': return `AI call to ${s.goal.charAt(0).toLowerCase() + s.goal.slice(1)}`;
    case 'assign': return s.ownerId === 'round_robin' ? 'Assign to the next person (round robin)' : `Assign to ${team.find((t) => t.id === s.ownerId)?.name ?? 'someone'}`;
    case 'condition': return `Check that ${CONDITION_LABEL[s.field]} — if not, ${s.ifFalse === 'stop' ? 'stop here' : 'carry on anyway'}`;
    case 'move_stage': return `Move the lead to ${STAGES.find((x) => x.id === s.stage)?.label}`;
  }
}
