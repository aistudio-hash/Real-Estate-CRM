'use client';
/** Every screen, mapped to its route in app/. The pages there only pick one of these. */
import { screen } from '@/lib/screen';

// Sign-in (no shell)
export const Login = screen(() => import('@/views/auth/LoginPage').then((m) => m.LoginPage));
export const Verify = screen(() => import('@/views/auth/VerifyPage').then((m) => m.VerifyPage));
export const Enroll = screen(() => import('@/views/auth/EnrollPage').then((m) => m.EnrollPage));
export const Recovery = screen(() => import('@/views/auth/VerifyPage').then((m) => m.VerifyPage), 'none', { mode: 'recovery' as const });
export const ForgotPassword = screen(() => import('@/views/auth/PasswordPages').then((m) => m.ForgotPasswordPage));
export const ResetPassword = screen(() => import('@/views/auth/PasswordPages').then((m) => m.ResetPasswordPage));
export const PublicSite = screen(() => import('@/views/website/PublicSitePage').then((m) => m.PublicSitePage));

// Super Admin
export const AdminOverview = screen(() => import('@/views/admin/AdminOverview').then((m) => m.AdminOverview), 'platform');
export const Businesses = screen(() => import('@/views/admin/BusinessesPage').then((m) => m.BusinessesPage), 'platform');
export const BusinessDetail = screen(() => import('@/views/admin/BusinessDetailPage').then((m) => m.BusinessDetailPage), 'platform');
export const Users = screen(() => import('@/views/admin/UsersPage').then((m) => m.UsersPage), 'platform');
export const Integrations = screen(() => import('@/views/admin/IntegrationsPage').then((m) => m.IntegrationsPage), 'platform');
export const Audit = screen(() => import('@/views/admin/AuditPage').then((m) => m.AuditPage), 'platform');
export const PlatformSettings = screen(() => import('@/views/admin/SettingsPage').then((m) => m.SettingsPage), 'platform');

// Business workspace
export const Home = screen(() => import('@/views/Home').then((m) => m.HomePage), 'business');
export const Leads = screen(() => import('@/views/Leads').then((m) => m.LeadsPage), 'business');
export const Customer360 = screen(() => import('@/views/leads/Customer360Page').then((m) => m.Customer360Page), 'business');
export const Sources = screen(() => import('@/views/LeadSourcesPage').then((m) => m.LeadSourcesPage), 'business');
export const Projects = screen(() => import('@/views/projects/ProjectsPage').then((m) => m.ProjectsPage), 'business');
export const ProjectWizard = screen(() => import('@/views/projects/ProjectWizardPage').then((m) => m.ProjectWizardPage), 'business');
export const ProjectDetail = screen(() => import('@/views/projects/ProjectDetailPage').then((m) => m.ProjectDetailPage), 'business');
export const WebsiteStudio = screen(() => import('@/views/website/WebsiteStudioPage').then((m) => m.WebsiteStudioPage), 'business');
export const Pipeline = screen(() => import('@/views/PipelinePage').then((m) => m.PipelinePage), 'business');
export const Inbox = screen(() => import('@/views/inbox/InboxPage').then((m) => m.InboxPage), 'business');
export const AiCalling = screen(() => import('@/views/calling/AiCallingPage').then((m) => m.AiCallingPage), 'business');
export const CallDetail = screen(() => import('@/views/calling/CallDetailPage').then((m) => m.CallDetailPage), 'business');
export const AgentSettings = screen(() => import('@/views/calling/AgentSettingsPage').then((m) => m.AgentSettingsPage), 'business');
export const Automations = screen(() => import('@/views/automations/AutomationsPage').then((m) => m.AutomationsPage), 'business');
export const AutomationStudio = screen(() => import('@/views/automations/AutomationStudioPage').then((m) => m.AutomationStudioPage), 'business');
export const FollowUps = screen(() => import('@/views/automations/FollowUpCyclePage').then((m) => m.FollowUpCyclePage), 'business');
export const SiteVisits = screen(() => import('@/views/visits/SiteVisitsPage').then((m) => m.SiteVisitsPage), 'business');
export const Reports = screen(() => import('@/views/reports/ReportsPage').then((m) => m.ReportsPage), 'business');
export const Team = screen(() => import('@/views/workspace/TeamPage').then((m) => m.TeamPage), 'business');
export const SystemHealth = screen(() => import('@/views/workspace/SystemHealthPage').then((m) => m.SystemHealthPage), 'business');
export const BusinessSettings = screen(() => import('@/views/workspace/BusinessSettingsPage').then((m) => m.BusinessSettingsPage), 'business');
export const DesignSystem = screen(() => import('@/views/DesignSystem').then((m) => m.DesignSystemPage));
export const NotFound = screen(() => import('@/views/Placeholder').then((m) => m.PlaceholderPage), 'none', { title: 'This page', sprint: 'a later sprint' });
