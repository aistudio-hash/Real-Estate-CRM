import { Activity, Bot, Building2, CalendarCheck, ChartColumn, Gauge, House, Inbox, LayoutDashboard, Palette, Plug, Repeat, ScrollText, Settings, SquareKanban, Store, UserCog, Users, Waypoints, Workflow, type LucideIcon } from 'lucide-react';

export interface NavItem { to: string; label: string; icon: LucideIcon; badge?: string; badgeTone?: 'neutral' | 'ai'; mobileTab?: boolean; end?: boolean }

/** Business workspace — nine destinations (direction D: simplified), in order of daily use. */
export const BUSINESS_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: House, mobileTab: true, end: true },
  { to: '/leads', label: 'Leads', icon: Users, badge: '2,480', mobileTab: true },
  { to: '/pipeline', label: 'Pipeline', icon: SquareKanban },
  { to: '/inbox', label: 'Inbox', icon: Inbox, badge: '5', mobileTab: true },
  { to: '/ai-calling', label: 'AI calling', icon: Bot, badge: '3 live', badgeTone: 'ai' },
  { to: '/projects', label: 'Projects', icon: Building2, mobileTab: true },
  { to: '/site-visits', label: 'Site visits', icon: CalendarCheck },
  { to: '/reports', label: 'Reports', icon: ChartColumn },
  { to: '/performance', label: 'Performance', icon: Gauge },
];

/** Platform (Super Admin — the client who owns the platform). */
export const PLATFORM_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, mobileTab: true, end: true },
  { to: '/admin/businesses', label: 'Businesses', icon: Store, mobileTab: true },
  { to: '/admin/users', label: 'Users & roles', icon: UserCog, mobileTab: true },
  { to: '/admin/integrations', label: 'Integrations', icon: Plug },
  { to: '/admin/audit', label: 'Audit log', icon: ScrollText, mobileTab: true },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

export const SECONDARY_NAV: NavItem[] = [{ to: '/design-system', label: 'Design system', icon: Palette }];
/** Set-up pages a business visits occasionally — kept out of the nine daily destinations. */
export const BUSINESS_SECONDARY_NAV: NavItem[] = [
  { to: '/follow-ups', label: 'Follow-up cycle', icon: Repeat },
  { to: '/automations', label: 'Automations', icon: Workflow },
  { to: '/sources', label: 'Lead sources', icon: Waypoints },
  { to: '/team', label: 'Team', icon: UserCog },
  { to: '/system-health', label: 'System health', icon: Activity },
  { to: '/settings', label: 'Settings', icon: Settings },
  ...SECONDARY_NAV,
];

export const ALL_NAV = [...PLATFORM_NAV, ...BUSINESS_NAV, ...BUSINESS_SECONDARY_NAV];
/** Longest matching nav entry names the current page. */
export function titleFor(pathname: string) {
  if (pathname.startsWith('/projects/new')) return 'New project';
  if (/^\/projects\/[^/]+\/website/.test(pathname)) return 'Website studio';
  if (/^\/leads\/[^/]+/.test(pathname)) return 'Lead';
  const match = ALL_NAV.filter((n) => (n.end ? pathname === n.to : pathname === n.to || pathname.startsWith(n.to + '/')))
    .sort((a, b) => b.to.length - a.to.length)[0];
  return match?.label ?? 'Home';
}
