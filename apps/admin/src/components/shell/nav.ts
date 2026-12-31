import { Activity, Bot, Building2, CalendarCheck, ChartColumn, Globe, House, Inbox, IndianRupee, LayoutDashboard, MessageCircle, Network, NotebookPen, ScrollText, Settings, SquareKanban, TrendingUp, UserCog, UserPlus, Users, UsersRound, Waypoints, Workflow, type IconComponent } from '@/components/ui/icons';

export interface NavItem { to: string; label: string; icon: IconComponent; badge?: string; badgeTone?: 'neutral' | 'ai'; mobileTab?: boolean; end?: boolean;
  /** Sidebar section heading; consecutive items with the same group are shown together. */
  group?: string;
  /** Not offered to a salesperson: the server answers only managers and admins. */
  managersOnly?: boolean }

/** Business workspace — nine destinations (direction D: simplified), grouped into sections, in order of daily use within each. */
export const BUSINESS_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: LayoutDashboard, mobileTab: true, end: true, group: 'Sales' },
  { to: '/leads', label: 'Leads', icon: UserPlus, badge: '2,480', mobileTab: true, group: 'Sales' },
  { to: '/pipeline', label: 'Pipeline', icon: SquareKanban, group: 'Sales' },
  { to: '/site-visits', label: 'Site visits', icon: CalendarCheck, group: 'Sales' },
  { to: '/inbox', label: 'Inbox', icon: Inbox, badge: '5', mobileTab: true, group: 'Engagement' },
  { to: '/ai-calling', label: 'AI calling', icon: Bot, badge: '3 live', badgeTone: 'ai', group: 'Engagement' },
  { to: '/projects', label: 'Projects', icon: House, mobileTab: true, group: 'Portfolio' },
  { to: '/reports', label: 'Reports', icon: ChartColumn, group: 'Insights' },
  { to: '/performance', label: 'Performance', icon: TrendingUp, group: 'Insights' },
];

/** Platform (Super Admin: Amuwa, which owns the platform). */
export const PLATFORM_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, mobileTab: true, end: true },
  { to: '/admin/businesses', label: 'Businesses', icon: Building2, mobileTab: true },
  { to: '/admin/website-requests', label: 'Website requests', icon: Globe },
  { to: '/admin/onboarding', label: 'Client onboarding', icon: NotebookPen },
  { to: '/admin/billing', label: 'Billing & dues', icon: IndianRupee },
  { to: '/admin/team', label: 'Amuwa team', icon: UsersRound },
  { to: '/admin/users', label: 'Users & roles', icon: UserCog, mobileTab: true },
  { to: '/admin/integrations', label: 'Integrations', icon: Network },
  { to: '/admin/audit', label: 'Audit log', icon: ScrollText, mobileTab: true },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

export const SECONDARY_NAV: NavItem[] = [];
/** Set-up pages a business visits occasionally — kept out of the nine daily destinations. */
export const BUSINESS_SECONDARY_NAV: NavItem[] = [
  { to: '/follow-ups', label: 'Follow-up cycle', icon: MessageCircle },
  { to: '/automations', label: 'Automations', icon: Workflow },
  { to: '/sources', label: 'Lead sources', icon: Waypoints },
  { to: '/team', label: 'Team', icon: Users, managersOnly: true },
  { to: '/plan', label: 'Plan & usage', icon: IndianRupee, managersOnly: true },
  { to: '/system-health', label: 'System health', icon: Activity, managersOnly: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const ALL_NAV = [...PLATFORM_NAV, ...BUSINESS_NAV, ...BUSINESS_SECONDARY_NAV];
/** Longest matching nav entry names the current page. */
export function titleFor(pathname: string) {
  if (pathname.startsWith('/projects/new')) return 'New project';
  if (/^\/projects\/[^/]+\/website-details/.test(pathname)) return 'Website details';
  if (/^\/projects\/[^/]+\/website/.test(pathname)) return 'Website studio';
  if (/^\/leads\/[^/]+/.test(pathname)) return 'Lead';
  const match = ALL_NAV.filter((n) => (n.end ? pathname === n.to : pathname === n.to || pathname.startsWith(n.to + '/')))
    .sort((a, b) => b.to.length - a.to.length)[0];
  return match?.label ?? 'Home';
}
