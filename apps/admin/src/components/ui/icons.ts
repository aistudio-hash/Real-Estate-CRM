/**
 * Feature icons for the app: Lucide outlines, all drawn with one stroke width (set on .lucide in styles/index.css).
 * Pages import them from here, so the icon set can change in one place.
 */
export {
  LayoutDashboard, UserPlus, UserRound, User, UserCheck, UsersRound, Users, UserCog,
  SquareKanban, CalendarCheck, CalendarDays, CalendarPlus, Inbox, Mail, MailCheck, Bot,
  House, Building2, Store, ChartColumn, TrendingUp, MessageCircle, MessageSquareText, Workflow,
  Settings, Settings2, Network, Plug, PlugZap, Waypoints, Activity, ScrollText,
  NotebookPen, FileText, Bell, KeyRound, IndianRupee, Phone, PhoneCall, Clock,
  Timer, Hourglass, History, Trophy, Megaphone, ShieldCheck, BadgeCheck, PackageOpen,
  Globe, MapPin, Send,
} from 'lucide-react';

/** Anything usable as an icon. */
export type IconComponent = import('react').ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
