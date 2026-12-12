import { lazy, Suspense, useState, type ReactNode } from 'react';
import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '@/data/queries';
import { AppShell } from '@/components/shell/AppShell';
import { RequireAuth, RequireBusiness, RequireRole } from '@/components/shell/guards';
import { TooltipProvider } from '@/components/ui/controls';
import { Skeleton, Toaster } from '@/components/ui/feedback';
import { HomePage } from '@/pages/Home';
import { PlaceholderPage } from '@/pages/Placeholder';
import { LoginPage } from '@/pages/auth/LoginPage';

/** Route-level code splitting: sign-in and Home ship first; everything else loads on demand. */
const page = <T extends Record<string, unknown>>(load: () => Promise<T>, name: keyof T) =>
  lazy(() => load().then((m) => ({ default: m[name] as React.ComponentType })));
const VerifyPage = lazy(() => import('@/pages/auth/VerifyPage').then((m) => ({ default: m.VerifyPage })));
const ForgotPasswordPage = page(() => import('@/pages/auth/PasswordPages'), 'ForgotPasswordPage');
const ResetPasswordPage = page(() => import('@/pages/auth/PasswordPages'), 'ResetPasswordPage');
const LeadsPage = page(() => import('@/pages/Leads'), 'LeadsPage');
const Customer360Page = page(() => import('@/pages/leads/Customer360Page'), 'Customer360Page');
const PipelinePage = page(() => import('@/pages/PipelinePage'), 'PipelinePage');
const LeadSourcesPage = page(() => import('@/pages/LeadSourcesPage'), 'LeadSourcesPage');
const InboxPage = page(() => import('@/pages/inbox/InboxPage'), 'InboxPage');
const AiCallingPage = page(() => import('@/pages/calling/AiCallingPage'), 'AiCallingPage');
const CallDetailPage = page(() => import('@/pages/calling/CallDetailPage'), 'CallDetailPage');
const AgentSettingsPage = page(() => import('@/pages/calling/AgentSettingsPage'), 'AgentSettingsPage');
const AutomationsPage = page(() => import('@/pages/automations/AutomationsPage'), 'AutomationsPage');
const AutomationStudioPage = page(() => import('@/pages/automations/AutomationStudioPage'), 'AutomationStudioPage');
const FollowUpCyclePage = page(() => import('@/pages/automations/FollowUpCyclePage'), 'FollowUpCyclePage');
const DesignSystemPage = page(() => import('@/pages/DesignSystem'), 'DesignSystemPage');
const AdminOverview = page(() => import('@/pages/admin/AdminOverview'), 'AdminOverview');
const BusinessesPage = page(() => import('@/pages/admin/BusinessesPage'), 'BusinessesPage');
const BusinessDetailPage = page(() => import('@/pages/admin/BusinessDetailPage'), 'BusinessDetailPage');
const UsersPage = page(() => import('@/pages/admin/UsersPage'), 'UsersPage');
const IntegrationsPage = page(() => import('@/pages/admin/IntegrationsPage'), 'IntegrationsPage');
const AuditPage = page(() => import('@/pages/admin/AuditPage'), 'AuditPage');
const SettingsPage = page(() => import('@/pages/admin/SettingsPage'), 'SettingsPage');
const ProjectsPage = page(() => import('@/pages/projects/ProjectsPage'), 'ProjectsPage');
const ProjectDetailPage = page(() => import('@/pages/projects/ProjectDetailPage'), 'ProjectDetailPage');
const ProjectWizardPage = page(() => import('@/pages/projects/ProjectWizardPage'), 'ProjectWizardPage');
const WebsiteStudioPage = page(() => import('@/pages/website/WebsiteStudioPage'), 'WebsiteStudioPage');
const PublicSitePage = page(() => import('@/pages/website/PublicSitePage'), 'PublicSitePage');
const SiteVisitsPage = page(() => import('@/pages/visits/SiteVisitsPage'), 'SiteVisitsPage');
const ReportsPage = page(() => import('@/pages/reports/ReportsPage'), 'ReportsPage');
const TeamPage = page(() => import('@/pages/workspace/TeamPage'), 'TeamPage');
const SystemHealthPage = page(() => import('@/pages/workspace/SystemHealthPage'), 'SystemHealthPage');
const BusinessSettingsPage = page(() => import('@/pages/workspace/BusinessSettingsPage'), 'BusinessSettingsPage');

const S = ({ children }: { children: ReactNode }) => <Suspense fallback={<Skeleton className="h-96" />}>{children}</Suspense>;
const Biz = ({ children }: { children: ReactNode }) => <RequireBusiness><S>{children}</S></RequireBusiness>;
const Admin = ({ children }: { children: ReactNode }) => <RequireRole roles={['super_admin']}><S>{children}</S></RequireRole>;

// Hash routing for static hosting without rewrites (e.g. the shareable preview build).
const Router = import.meta.env.VITE_ROUTER === 'hash' ? HashRouter : BrowserRouter;

export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <Router>
          <Routes>
            <Route path="login" element={<LoginPage />} />
            <Route path="login/verify" element={<S><VerifyPage /></S>} />
            <Route path="login/recovery" element={<S><VerifyPage mode="recovery" /></S>} />
            <Route path="forgot-password" element={<S><ForgotPasswordPage /></S>} />
            <Route path="reset-password" element={<S><ResetPasswordPage /></S>} />
            {/* Public property website: home buyers, no sign-in. */}
            <Route path="site/:projectId" element={<S><PublicSitePage /></S>} />

            <Route element={<RequireAuth><AppShell /></RequireAuth>}>
              <Route path="admin" element={<Admin><AdminOverview /></Admin>} />
              <Route path="admin/businesses" element={<Admin><BusinessesPage /></Admin>} />
              <Route path="admin/businesses/:id" element={<Admin><BusinessDetailPage /></Admin>} />
              <Route path="admin/users" element={<Admin><UsersPage /></Admin>} />
              <Route path="admin/integrations" element={<Admin><IntegrationsPage /></Admin>} />
              <Route path="admin/audit" element={<Admin><AuditPage /></Admin>} />
              <Route path="admin/settings" element={<Admin><SettingsPage /></Admin>} />

              <Route index element={<RequireBusiness><HomePage /></RequireBusiness>} />
              <Route path="leads" element={<Biz><LeadsPage /></Biz>} />
              <Route path="leads/:id" element={<Biz><Customer360Page /></Biz>} />
              <Route path="sources" element={<Biz><LeadSourcesPage /></Biz>} />
              <Route path="projects" element={<Biz><ProjectsPage /></Biz>} />
              <Route path="projects/new" element={<Biz><ProjectWizardPage /></Biz>} />
              <Route path="projects/:id" element={<Biz><ProjectDetailPage /></Biz>} />
              <Route path="projects/:id/website" element={<Biz><WebsiteStudioPage /></Biz>} />
              <Route path="pipeline" element={<Biz><PipelinePage /></Biz>} />
              <Route path="inbox" element={<Biz><InboxPage /></Biz>} />
              <Route path="inbox/:threadId" element={<Biz><InboxPage /></Biz>} />
              <Route path="ai-calling" element={<Biz><AiCallingPage /></Biz>} />
              <Route path="ai-calling/calls/:id" element={<Biz><CallDetailPage /></Biz>} />
              <Route path="ai-calling/agent" element={<Biz><AgentSettingsPage /></Biz>} />
              <Route path="automations" element={<Biz><AutomationsPage /></Biz>} />
              <Route path="automations/:id" element={<Biz><AutomationStudioPage /></Biz>} />
              <Route path="follow-ups" element={<Biz><FollowUpCyclePage /></Biz>} />
              <Route path="site-visits" element={<Biz><SiteVisitsPage /></Biz>} />
              <Route path="reports" element={<Biz><ReportsPage /></Biz>} />
              <Route path="team" element={<Biz><TeamPage /></Biz>} />
              <Route path="system-health" element={<Biz><SystemHealthPage /></Biz>} />
              <Route path="settings" element={<Biz><BusinessSettingsPage /></Biz>} />
              <Route path="design-system" element={<S><DesignSystemPage /></S>} />
              <Route path="*" element={<PlaceholderPage title="This page" sprint="a later sprint" />} />
            </Route>
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </Router>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
