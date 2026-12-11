import { Bot, Building2, CalendarCheck, ChartColumn, House, Inbox, Palette, SquareKanban, Users, type LucideIcon } from 'lucide-react';

export interface NavItem { to: string; label: string; icon: LucideIcon; badge?: string; badgeTone?: 'neutral' | 'ai'; mobileTab?: boolean }

/** Eight destinations (direction D: simplified). Order is the order of daily use. */
export const NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: House, mobileTab: true },
  { to: '/leads', label: 'Leads', icon: Users, badge: '2,480', mobileTab: true },
  { to: '/pipeline', label: 'Pipeline', icon: SquareKanban },
  { to: '/inbox', label: 'Inbox', icon: Inbox, badge: '12', mobileTab: true },
  { to: '/ai-calling', label: 'AI calling', icon: Bot, badge: '3 live', badgeTone: 'ai', mobileTab: true },
  { to: '/projects', label: 'Projects', icon: Building2 },
  { to: '/site-visits', label: 'Site visits', icon: CalendarCheck },
  { to: '/reports', label: 'Reports', icon: ChartColumn },
];

export const SECONDARY_NAV: NavItem[] = [{ to: '/design-system', label: 'Design system', icon: Palette }];
