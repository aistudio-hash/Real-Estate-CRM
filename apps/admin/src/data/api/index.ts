import type { BusinessRepository, Repositories } from '../repositories';
import { createApiClient } from './client';
import { createApiAuthRepository } from './auth';
import { createApiLeadRepository } from './leads';
import { createApiLookups } from './lookups';
import { notConnected } from './notConnected';

/**
 * Real-data mode: built from scratch, never by patching the demo set, so no demo record can reach these screens.
 * Connected: sign-in, leads (with notes, tasks, history) and the project/team names they need. Everything else is
 * "not connected yet" until its backend plan lands (see data/connected.ts).
 */
export function createApiRepositories(apiUrl: string): Repositories {
  const api = createApiClient(apiUrl);
  const lookups = createApiLookups(api);
  return {
    auth: createApiAuthRepository(createApiClient(apiUrl, undefined, { quietAuth: true })),
    leads: createApiLeadRepository(api),
    projects: lookups.projects,
    team: lookups.team,
    // The shell asks for the business list to show names; until plan 3 there is none to show.
    businesses: notConnected<BusinessRepository>('platform', { list: async () => [], get: async () => undefined }),
    dashboard: notConnected('dashboard'),
    sources: notConnected('sources'),
    inbox: notConnected('inbox'),
    calls: notConnected('calling'),
    agent: notConnected('calling'),
    automations: notConnected('automations'),
    flow: notConnected('automations'),
    platform: notConnected('platform'),
    reports: notConnected('reports'),
    workspace: notConnected('team'),
    websites: notConnected('websites'),
    siteVisits: notConnected('siteVisits'),
    publicSite: notConnected('websites'),
  };
}
