import type { ProjectRepository, TeamRepository } from '../repositories';
import type { Executive, ID, ProjectDetail, Role } from '../types';
import type { ApiFetch } from './client';
import { notConnected } from './notConnected';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/**
 * The read-only lists the lead form, filters and lead pages need (plan 2): project names and the team.
 * Only names are real here; project details and management arrive with plan 4, so those calls stay "not connected".
 */
export function createApiLookups(api: ApiFetch): { projects: ProjectRepository; team: TeamRepository } {
  const list = async () => (await api<{ id: ID; name: string; locality: string; city: string }[]>('/projects')).map((p): ProjectDetail => ({
    id: p.id, businessId: '', name: p.name, locality: p.locality, city: p.city,
    // Not known yet (plan 4); empty rather than invented.
    configurations: [], carpetSqft: [0, 0], startingPrice: 0, possession: '', websiteStatus: 'draft',
    status: 'active' as ProjectDetail['status'], reraId: '', developerNote: '', amenities: [], towers: [], unitTypes: [], leads: 0, siteVisits: 0, bookings: 0, hue: 160,
  }));
  return {
    projects: notConnected<ProjectRepository>('projects', { list, listDetailed: () => list(), get: async (id) => (await list()).find((p) => p.id === id), getDetailed: async (id) => (await list()).find((p) => p.id === id) }),
    team: {
      list: async () => (await api<{ id: ID; name: string; role: Role; status: string }[]>('/team'))
        .filter((p) => p.status === 'active' && p.role !== 'super_admin')
        .map((p): Executive => ({ id: p.id, name: p.name, initials: initials(p.name), role: p.role as Executive['role'] })),
    },
  };
}
