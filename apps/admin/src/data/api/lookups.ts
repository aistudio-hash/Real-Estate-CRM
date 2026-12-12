import type { TeamRepository } from '../repositories';
import type { Executive, ID, Role } from '../types';
import type { ApiFetch } from './client';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** The people a lead can be assigned to, for the lead form, filters and lead pages (plan 2). */
export function createApiTeam(api: ApiFetch): TeamRepository {
  return {
    list: async () => (await api<{ id: ID; name: string; role: Role; status: string }[]>('/team'))
      .filter((p) => p.status === 'active' && p.role !== 'super_admin')
      .map((p): Executive => ({ id: p.id, name: p.name, initials: initials(p.name), role: p.role as Executive['role'] })),
  };
}
