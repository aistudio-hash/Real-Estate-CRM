import type { Repositories } from '../repositories';
import { createApiClient } from './client';
import { createApiAuthRepository } from './auth';
import { createApiLeadRepository } from './leads';
import { createApiLookups } from './lookups';
import { notConnected } from './notConnected';
import { createApiPlatform } from './platform';

/**
 * Real-data mode: built from scratch, never by patching the demo set, so no demo record can reach these screens.
 * Connected: sign-in, leads (with notes, tasks, history) and the project/team names they need. Everything else is
 * "not connected yet" until its backend plan lands (see data/connected.ts).
 */
export function createApiRepositories(apiUrl: string): Repositories {
  const api = createApiClient(apiUrl);
  const lookups = createApiLookups(api);
  const platform = createApiPlatform(api);
  return {
    auth: createApiAuthRepository(createApiClient(apiUrl, undefined, { quietAuth: true })),
    leads: createApiLeadRepository(api),
    projects: lookups.projects,
    team: lookups.team,
    businesses: platform.businesses,
    dashboard: notConnected('dashboard'),
    sources: notConnected('sources'),
    inbox: notConnected('inbox'),
    calls: notConnected('calling'),
    agent: notConnected('calling'),
    automations: notConnected('automations'),
    flow: notConnected('automations'),
    platform: platform.platform,
    reports: notConnected('reports'),
    workspace: notConnected('team'),
    websites: notConnected('websites'),
    siteVisits: notConnected('siteVisits'),
    publicSite: notConnected('websites'),
  };
}
