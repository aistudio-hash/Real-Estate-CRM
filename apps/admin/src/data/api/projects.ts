import { RepositoryError, type CallingProvider, type ProjectRepository, type WorkspaceRepository } from '../repositories';
import type { BusinessSettings, ID, ProjectDetail, TeamOverview, TeamSettings, User } from '../types';
import { formatWhen } from '@/lib/format';
import type { ApiFetch } from './client';
import { notConnected } from './notConnected';

/** Projects with their unit types (plan 4). Row level security keeps them to the signed-in business. */
export function createApiProjects(api: ApiFetch): ProjectRepository {
  const listDetailed = () => api<ProjectDetail[]>('/projects?detail=1');
  const getDetailed = async (id: ID) => {
    try { return await api<ProjectDetail>(`/projects/${encodeURIComponent(id)}`); }
    catch (e) { if (e instanceof RepositoryError && e.code === 'NOT_FOUND') return undefined; throw e; }
  };
  return {
    list: listDetailed, listDetailed, get: getDetailed, getDetailed,
    create: (input) => api<ProjectDetail>('/projects', { method: 'POST', body: input }),
  };
}

/** The team page (plan 4), invites (queued; a background job sends them) and business settings (plan 5). System health is not connected yet. */
export function createApiWorkspace(api: ApiFetch): WorkspaceRepository {
  return notConnected<WorkspaceRepository>('health', {
    team: async () => {
      const t = await api<Omit<TeamOverview, 'members'> & { members: (Omit<User, 'lastActive'> & { lastActive: string | null })[] }>('/workspace/team');
      return { ...t, members: t.members.map((m) => ({ ...m, lastActive: m.lastActive ? formatWhen(m.lastActive) : 'never' })) };
    },
    invite: async (input) => ({ ...(await api<Omit<User, 'lastActive'>>('/workspace/invites', { method: 'POST', body: input })), lastActive: 'never' }),
    saveTeamSettings: (input) => api<TeamSettings>('/workspace/team/settings', { method: 'PUT', body: input }),
    settings: () => api<BusinessSettings>('/workspace/settings'),
    saveSettings: (input) => api<BusinessSettings>('/workspace/settings', { method: 'PUT', body: input }),
    callingProvider: async () => (await api<{ provider: CallingProvider }>('/workspace/calling-provider')).provider,
    saveCallingProvider: async (provider) => (await api<{ provider: CallingProvider }>('/workspace/calling-provider', { method: 'PUT', body: { provider } })).provider,
  });
}
