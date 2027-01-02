'use client';
/** Every screen, mapped to its route in app/. The pages there only pick one of these. */
import { env } from '@/lib/env';
import { screen } from '@/lib/screen';

// Sign-in (no shell)
export const Login = screen(() => import('@/views/auth/LoginPage').then((m) => m.LoginPage));
export const Verify = screen(() => import('@/views/auth/VerifyPage').then((m) => m.VerifyPage));
export const Enroll = screen(() => import('@/views/auth/EnrollPage').then((m) => m.EnrollPage));
export const Recovery = screen(() => import('@/views/auth/VerifyPage').then((m) => m.VerifyPage), 'none', { mode: 'recovery' as const });
export const ForgotPassword = screen(() => import('@/views/auth/PasswordPages').then((m) => m.ForgotPasswordPage));
export const ResetPassword = screen(() => import('@/views/auth/PasswordPages').then((m) => m.ResetPasswordPage));
export const PublicSite = screen(() => import('@/views/website/PublicSitePage').then((m) => m.PublicSitePage), 'none', undefined, 'websites');
export const ClientSiteHome = screen(() => import('@/views/clientsite/ClientSite').then((m) => m.ClientSiteHome), 'none', undefined, 'websites');
export const ClientSiteProject = screen(() => import('@/views/clientsite/ClientSite').then((m) => m.ClientSiteProject), 'none', undefined, 'websites');

// Super Admin
export const AdminOverview = screen(() => import('@/views/admin/AdminOverview').then((m) => m.AdminOverview), 'platform', undefined, 'platform');
export const Businesses = screen(() => import('@/views/admin/BusinessesPage').then((m) => m.BusinessesPage), 'platform', undefined, 'platform');
export const BusinessDetail = screen(() => import('@/views/admin/BusinessDetailPage').then((m) => m.BusinessDetailPage), 'platform', undefined, 'platform');
export const WebsiteRequests = screen(() => import('@/views/admin/WebsiteRequestsPage').then((m) => m.WebsiteRequestsPage), 'platform', undefined, 'platform');
export const Onboarding = screen(() => import('@/views/admin/OnboardingPage').then((m) => m.OnboardingPage), 'platform', undefined, 'platform');
export const Billing = screen(() => import('@/views/admin/BillingPage').then((m) => m.BillingPage), 'platform', undefined, 'billing');
export const Work = screen(() => import('@/views/admin/WorkPage').then((m) => m.WorkPage), 'platform', undefined, 'work');
export const ClientRequests = screen(() => import('@/views/admin/ClientRequestsPage').then((m) => m.ClientRequestsPage), 'platform', undefined, 'requests');
export const Features = screen(() => import('@/views/admin/FeaturesPage').then((m) => m.FeaturesPage), 'platform', undefined, 'features');
export const AmuwaTeam = screen(() => import('@/views/admin/AmuwaTeamPage').then((m) => m.AmuwaTeamPage), 'platform', undefined, 'amuwaTeam');
export const Users = screen(() => import('@/views/admin/UsersPage').then((m) => m.UsersPage), 'platform', undefined, 'platform');
export const Integrations = screen(() => import('@/views/admin/IntegrationsPage').then((m) => m.IntegrationsPage), 'platform', undefined, 'platformSettings');
export const Audit = screen(() => import('@/views/admin/AuditPage').then((m) => m.AuditPage), 'platform', undefined, 'platform');
export const PlatformSettings = screen(() => import('@/views/admin/SettingsPage').then((m) => m.SettingsPage), 'platform', undefined, 'platformSettings');

// Business workspace
export const Home = screen(() => import('@/views/Home').then((m) => m.HomePage), 'business', undefined, 'dashboard');
export const Leads = screen(() => import('@/views/Leads').then((m) => m.LeadsPage), 'business');
export const Customer360 = screen(() => import('@/views/leads/Customer360Page').then((m) => m.Customer360Page), 'business');
export const Sources = screen(() => import('@/views/LeadSourcesPage').then((m) => m.LeadSourcesPage), 'managers', undefined, 'sources');
export const Projects = screen(() => import('@/views/projects/ProjectsPage').then((m) => m.ProjectsPage), 'business', undefined, 'projects');
export const ProjectWizard = screen(() => import('@/views/projects/ProjectWizardPage').then((m) => m.ProjectWizardPage), 'business', undefined, 'projects');
export const WebsiteDetails = screen(() => import('@/views/projects/WebsiteDetailsPage').then((m) => m.WebsiteDetailsPage), 'business', undefined, 'projects');
export const ProjectDetail = screen(() => import('@/views/projects/ProjectDetailPage').then((m) => m.ProjectDetailPage), 'business', undefined, 'projects');
export const WebsiteStudio = screen(() => import('@/views/website/WebsiteStudioPage').then((m) => m.WebsiteStudioPage), 'business', undefined, 'websites');
export const AdminPanel = screen(() => import('@/views/workspace/AdminPanelPage').then((m) => m.AdminPanelPage), 'managers', undefined, 'team');
export const ClientPlan = screen(() => import('@/views/workspace/PlanPage').then((m) => m.PlanPage), 'managers', undefined, 'billing');
export const Requests = screen(() => import('@/views/workspace/RequestsPage').then((m) => m.RequestsPage), 'managers', undefined, 'requests');
export const Pipeline = screen(() => import('@/views/PipelinePage').then((m) => m.PipelinePage), 'business');
// Real data: the WhatsApp and e-mail lines of every lead, sent and received (replying from here is not built yet).
export const Inbox = env.data === 'api'
  ? screen(() => import('@/views/inbox/LiveInboxPage').then((m) => m.LiveInboxPage), 'business')
  : screen(() => import('@/views/inbox/InboxPage').then((m) => m.InboxPage), 'business', undefined, 'inbox');
// Real data: the AI calls placed through Bolify (set up with pitch-demo/setup-demo.sql), live and recent.
export const AiCalling = env.data === 'api'
  ? screen(() => import('@/views/calling/LiveAiCallsPage').then((m) => m.LiveAiCallsPage), 'business')
  : screen(() => import('@/views/calling/AiCallingPage').then((m) => m.AiCallingPage), 'business', undefined, 'calling');
export const CallDetail = screen(() => import('@/views/calling/CallDetailPage').then((m) => m.CallDetailPage), 'business', undefined, 'calling');
export const AgentSettings = screen(() => import('@/views/calling/AgentSettingsPage').then((m) => m.AgentSettingsPage), 'business', undefined, 'calling');
// Real data: the page lists the rules that already run by themselves (building your own automation arrives later).
export const Automations = env.data === 'api'
  ? screen(() => import('@/views/automations/RunningRulesPage').then((m) => m.RunningRulesPage), 'business')
  : screen(() => import('@/views/automations/AutomationsPage').then((m) => m.AutomationsPage), 'business', undefined, 'automations');
export const AutomationStudio = screen(() => import('@/views/automations/AutomationStudioPage').then((m) => m.AutomationStudioPage), 'business', undefined, 'automations');
export const FollowUps = screen(() => import('@/views/automations/FollowUpCyclePage').then((m) => m.FollowUpCyclePage), 'business', undefined, 'followUps');
export const SiteVisits = screen(() => import('@/views/visits/SiteVisitsPage').then((m) => m.SiteVisitsPage), 'business', undefined, 'siteVisits');
export const Reports = screen(() => import('@/views/reports/ReportsPage').then((m) => m.ReportsPage), 'business', undefined, 'reports');
export const Performance = screen(() => import('@/views/performance/PerformancePage').then((m) => m.PerformancePage), 'business', undefined, 'reports');
export const Team = screen(() => import('@/views/workspace/TeamPage').then((m) => m.TeamPage), 'managers', undefined, 'team');
export const SystemHealth = screen(() => import('@/views/workspace/SystemHealthPage').then((m) => m.SystemHealthPage), 'managers', undefined, 'health');
export const BusinessSettings = screen(() => import('@/views/workspace/BusinessSettingsPage').then((m) => m.BusinessSettingsPage), 'managers', undefined, 'settings');
export const NotFound = screen(() => import('@/views/NotFound').then((m) => m.NotFoundPage));
