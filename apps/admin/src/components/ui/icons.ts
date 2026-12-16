/**
 * Feature icons for the app: each name matches the Lucide icon it replaces, so a page switches by changing its import.
 * Small utility glyphs (chevrons, close, tick, plus, arrows) stay on lucide-react, where a line glyph reads better at 14–16px.
 */
import * as P from './pictograms';

export const LayoutDashboard = P.DashboardPicto;
export const UserPlus = P.LeadPicto, UserRound = P.LeadPicto, User = P.LeadPicto, UserCheck = P.LeadPicto, UsersRound = P.LeadPicto;
export const Users = P.TeamPicto, UserCog = P.TeamPicto;
export const SquareKanban = P.PipelinePicto;
export const CalendarCheck = P.CalendarPicto, CalendarDays = P.CalendarPicto, CalendarPlus = P.CalendarPicto;
export const Inbox = P.InboxPicto, Mail = P.InboxPicto, MailCheck = P.InboxPicto;
export const Bot = P.RobotPicto;
export const House = P.HousePicto;
export const Building2 = P.BuildingPicto, Store = P.BuildingPicto;
export const ChartColumn = P.ChartPicto;
export const TrendingUp = P.GrowthPicto;
export const MessageCircle = P.ChatPhonePicto, MessageSquareText = P.ChatPhonePicto;
export const Workflow = P.GearsPicto;
export const Settings = P.GearPicto, Settings2 = P.GearPicto;
export const Network = P.NetworkPicto, Plug = P.NetworkPicto, PlugZap = P.NetworkPicto;
export const Waypoints = P.FunnelPicto;
export const Activity = P.MonitorPulsePicto;
export const ScrollText = P.ClipboardPicto, NotebookPen = P.ClipboardPicto, FileText = P.ClipboardPicto;
export const Bell = P.BellPicto;
export const KeyRound = P.KeyPicto;
export const IndianRupee = P.WalletPicto;
export const Phone = P.PhonePicto, PhoneCall = P.PhonePicto;
export const Clock = P.ClockPicto, Timer = P.ClockPicto, Hourglass = P.ClockPicto, History = P.ClockPicto;
export const Trophy = P.TrophyPicto;
export const Megaphone = P.MegaphonePicto;
export const ShieldCheck = P.ShieldPicto, BadgeCheck = P.ShieldPicto;
export const PackageOpen = P.BoxPicto;
export const Globe = P.GlobePicto;
export const MapPin = P.PinPicto;
export const Send = P.PlanePicto;

/** Anything usable as an icon: a pictogram or a Lucide glyph. */
export type IconComponent = import('react').ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>;
