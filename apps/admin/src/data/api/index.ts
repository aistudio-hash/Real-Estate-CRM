import type { Repositories } from '../repositories';
import { createApiClient } from './client';
import { createApiAuthRepository } from './auth';
import { createApiDashboard } from './dashboard';
import { createApiSources } from './sources';
import { createApiFlow, createApiLeadRepository } from './leads';
import { createApiTeam } from './lookups';
import { notConnected } from './notConnected';
import { createApiBilling, createApiClientPackage } from './billing';
import { createApiBrands, createApiFeatures, createApiRequests, createApiWork } from './control';
import { createApiMessaging } from './messaging';
import { createApiAmuwaTeam, createApiPlatform } from './platform';
import { createApiProjects, createApiWorkspace } from './projects';
import { createApiSiteVisits } from './visits';
import { createApiFlats } from './flats';
import { createApiWebsiteDetails } from './websiteDetails';
import { createApiOnboarding } from './onboarding';
import { createApiReports } from './reports';

/**
 * Real-data mode: built from scratch, never by patching the demo set, so no demo record can reach these screens.
 * Connected: sign-in, leads (with notes, tasks, history), projects, the team page, business settings, Home numbers, lead sources, the follow-up cycle (nothing sent), site visits, reports and Super Admin. Everything else is
 * "not connected yet" until its backend plan lands (see data/connected.ts).
 */
export function createApiRepositories(apiUrl: string): Repositories {
  const api = createApiClient(apiUrl);
  const platform = createApiPlatform(api);
  return {
    auth: createApiAuthRepository(createApiClient(apiUrl, undefined, { quietAuth: true })),
    leads: createApiLeadRepository(api),
    projects: createApiProjects(api),
    flats: createApiFlats(api),
    websiteDetails: createApiWebsiteDetails(api),
    team: createApiTeam(api),
    businesses: platform.businesses,
    dashboard: createApiDashboard(api),
    sources: createApiSources(api),
    inbox: notConnected('inbox'),
    calls: notConnected('calling'),
    agent: notConnected('calling'),
    automations: notConnected('automations'),
    flow: createApiFlow(api),
    platform: platform.platform,
    onboarding: createApiOnboarding(api),
    billing: createApiBilling(api),
    clientPackage: createApiClientPackage(api),
    amuwaTeam: createApiAmuwaTeam(api),
    work: createApiWork(api),
    features: createApiFeatures(api),
    requests: createApiRequests(api),
    brands: createApiBrands(api),
    messaging: createApiMessaging(api),
    reports: createApiReports(api),
    workspace: createApiWorkspace(api),
    websites: notConnected('websites'),
    siteVisits: createApiSiteVisits(api),
    publicSite: notConnected('websites'),
  };
}
