import type { Hono } from 'hono';
import type { AppEnv } from './app';
import { leadsController as leads } from './leads/controller';
import { authController as auth } from './auth/controller';
import { lookupsController as lookups } from './lookups/controller';
import { platformController as platform } from './platform/controller';
import { projectsController as projects } from './projects/controller';
import { workspaceController as workspace } from './workspace/controller';
import { dashboardController as dashboard } from './dashboard/controller';
import { captureController as capture } from './capture/controller';
import { visitsController as visits } from './visits/controller';
import { reportsController as reports } from './reports/controller';

/** Every signed-in endpoint, in one table. */
export function registerRoutes(app: Hono<AppEnv>) {
  app.get('/api/v1/me', auth.me);
  app.post('/api/v1/auth/recovery-codes', auth.createRecoveryCodes);
  app.post('/api/v1/auth/recovery-codes/redeem', auth.redeemRecoveryCode);
  app.get('/api/v1/projects', projects.list);
  app.post('/api/v1/projects', projects.create);
  app.get('/api/v1/projects/:id', projects.get);
  app.get('/api/v1/business', workspace.business);
  app.get('/api/v1/dashboard', dashboard.get);
  app.get('/api/v1/sources', capture.list);
  app.post('/api/v1/sources', capture.create);
  app.delete('/api/v1/sources/:id', capture.deactivate);
  app.get('/api/v1/workspace/settings', workspace.settings);
  app.put('/api/v1/workspace/settings', workspace.saveBusinessSettings);
  app.get('/api/v1/workspace/team', workspace.team);
  app.post('/api/v1/workspace/invites', workspace.invite);
  app.put('/api/v1/workspace/team/settings', workspace.saveSettings);
  app.get('/api/v1/workspace/calling-provider', workspace.callingProvider);
  app.put('/api/v1/workspace/calling-provider', workspace.saveCallingProvider);
  app.get('/api/v1/team', lookups.team);

  app.get('/api/v1/platform/businesses', platform.businesses);
  app.post('/api/v1/platform/businesses', platform.createBusiness);
  app.get('/api/v1/platform/businesses/:id', platform.business);
  app.post('/api/v1/platform/businesses/:id/status', platform.setStatus);
  app.get('/api/v1/platform/users', platform.users);
  app.get('/api/v1/platform/audit', platform.audit);
  app.post('/api/v1/acting', platform.startActing);
  app.delete('/api/v1/acting', platform.stopActing);

  app.get('/api/v1/leads', leads.list);
  app.post('/api/v1/leads/assign', leads.assign);
  app.post('/api/v1/leads', leads.create);
  app.get('/api/v1/leads/:id', leads.get);
  app.patch('/api/v1/leads/:id', leads.update);
  app.post('/api/v1/leads/:id/stage', leads.moveStage);
  app.post('/api/v1/leads/:id/claim', leads.claim);
  app.post('/api/v1/leads/:id/phone', leads.revealPhone);
  app.get('/api/v1/leads/:id/timeline', leads.timeline);
  app.post('/api/v1/leads/:id/notes', leads.addNote);
  app.get('/api/v1/leads/:id/tasks', leads.tasks);
  app.post('/api/v1/leads/:id/tasks', leads.addTask);
  app.post('/api/v1/tasks/:id/toggle', leads.toggleTask);
  app.post('/api/v1/flow/run', leads.runFlow);
  app.get('/api/v1/reports', reports.get);
  app.get('/api/v1/site-visits', visits.list);
  app.post('/api/v1/site-visits', visits.schedule);
  app.post('/api/v1/site-visits/:id/status', visits.setStatus);
  app.post('/api/v1/site-visits/:id/outcome', visits.recordOutcome);
  app.post('/api/v1/leads/:id/flow/reopen', leads.reopenFlow);
}
