import { CircleAlert, CircleCheck, CircleX, Clock, Info, Lock, Pause, Play, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ROLE_LABEL } from '@/store/session';
import type { AuditEvent, BusinessDetail, ProjectStatus, Role, User } from '@/data/types';

export function HealthPill({ health }: { health: BusinessDetail['health'] }) {
  const m = { healthy: ['success', CircleCheck, 'Healthy'], attention: ['warning', TriangleAlert, 'Needs attention'], blocked: ['error', CircleX, 'Access stopped'] } as const;
  const [tone, Icon, label] = m[health];
  return <Badge tone={tone}><Icon aria-hidden />{label}</Badge>;
}
export function BusinessStatusPill({ status }: { status: BusinessDetail['status'] }) {
  return status === 'active' ? <Badge tone="accent"><Play aria-hidden />Active</Badge> : <Badge tone="error"><Lock aria-hidden />Access stopped</Badge>;
}
export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone={role === 'super_admin' ? 'ai' : role === 'business_admin' ? 'accent' : 'neutral'}>{ROLE_LABEL[role]}</Badge>;
}
export function UserStatusPill({ status }: { status: User['status'] }) {
  const m = { active: ['success', CircleCheck, 'Active'], invite_waiting: ['info', Clock, 'Invite waiting'], invited: ['info', Clock, 'Invited'], invite_failed: ['error', CircleX, 'Invite failed'], disabled: ['neutral', CircleX, 'Disabled'] } as const;
  const [tone, Icon, label] = m[status];
  return <Badge tone={tone}><Icon aria-hidden />{label}</Badge>;
}
export function MfaPill({ on }: { on: boolean }) {
  return on ? <Badge tone="success"><ShieldCheck aria-hidden />MFA on</Badge> : <Badge tone="warning"><ShieldAlert aria-hidden />MFA off</Badge>;
}
export function SeverityPill({ severity }: { severity: AuditEvent['severity'] }) {
  const m = { info: ['neutral', Info, 'Info'], warning: ['warning', TriangleAlert, 'Warning'], critical: ['error', CircleAlert, 'Critical'] } as const;
  const [tone, Icon, label] = m[severity];
  return <Badge tone={tone}><Icon aria-hidden />{label}</Badge>;
}
export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = { pre_launch: 'Pre-launch', selling: 'Selling', sold_out: 'Sold out', paused: 'Paused' };
/** The same statuses in the words of a resale property (it has no pre-launch). */
export const RESALE_STATUS_LABEL: Record<ProjectStatus, string> = { pre_launch: 'Pre-launch', selling: 'For sale', sold_out: 'Sold', paused: 'On hold' };
export function ProjectStatusPill({ status, resale }: { status: ProjectStatus; resale?: boolean }) {
  const m = { pre_launch: ['info', Clock], selling: ['success', Play], sold_out: ['neutral', CircleCheck], paused: ['warning', Pause] } as const;
  const [tone, Icon] = m[status];
  return <Badge tone={tone}><Icon aria-hidden />{(resale ? RESALE_STATUS_LABEL : PROJECT_STATUS_LABEL)[status]}</Badge>;
}
