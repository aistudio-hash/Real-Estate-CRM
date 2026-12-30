import { RepositoryError, type CallingConnection, type CallingProvider, type ProjectRepository, type WorkspaceRepository } from '../repositories';
import type { BusinessSettings, CustomerMessages, ID, ProjectDetail, ProjectMedia, ServiceHealth, SystemHealth, TeamOverview, TeamSettings, User } from '../types';
import { formatWhen } from '@/lib/format';
import type { ApiFetch } from './client';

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
    createResale: (input) => api<ProjectDetail>('/projects/resale', { method: 'POST', body: input }),
    updateResale: (id, input) => api<ProjectDetail>(`/projects/${encodeURIComponent(id)}/resale`, { method: 'PUT', body: input }),
    setResaleStatus: (id, status) => api<ProjectDetail>(`/projects/${encodeURIComponent(id)}/resale/status`, { method: 'PUT', body: { status } }),
    media: (id) => api<ProjectMedia>(`/projects/${encodeURIComponent(id)}/media`),
    setMediaLink: async (id, url) => { await api(`/projects/${encodeURIComponent(id)}/media-link`, { method: 'PUT', body: { url } }); },
    setWebsite: async (id, url) => { await api(`/projects/${encodeURIComponent(id)}/website`, { method: 'PUT', body: { url } }); },
  };
}

type Sending = Pick<CustomerMessages, 'mode' | 'testNumbers'>;

/** The team page (plan 4), invites (queued; a background job sends them), business settings (plan 5), AI calling setup and system health. */
export function createApiWorkspace(api: ApiFetch): WorkspaceRepository {
  return {
    team: async () => {
      const t = await api<Omit<TeamOverview, 'members'> & { members: (Omit<User, 'lastActive'> & { lastActive: string | null })[] }>('/workspace/team');
      return { ...t, members: t.members.map((m) => ({ ...m, lastActive: m.lastActive ? formatWhen(m.lastActive) : 'never' })) };
    },
    invite: async (input) => ({ ...(await api<Omit<User, 'lastActive'>>('/workspace/invites', { method: 'POST', body: input })), lastActive: 'never' }),
    cancelInvite: async (id) => { await api(`/workspace/invites/${id}`, { method: 'DELETE' }); },
    setMemberActive: (id, active, leadsTo) => api(`/workspace/team/${id}/active`, { method: 'PUT', body: { active, leadsTo } }),
    customerMessages: async () => {
      type From = { whatsapp: { phoneNumberId: string | null } | null; email: { from: string } | null };
      const [s, m] = await Promise.all([api<Sending>('/workspace/sending'), api<From>('/workspace/messaging')]);
      return { ...s, whatsapp: m.whatsapp && (m.whatsapp.phoneNumberId ?? 'through your automation'), email: m.email?.from ?? null };
    },
    setRealMessages: async (on) => {
      const { testNumbers } = await api<Sending>('/workspace/sending');  // kept for the next test
      await api('/workspace/sending', { method: 'PUT', body: { mode: on ? 'live' : 'simulated', testNumbers } });
    },
    saveTeamSettings: (input) => api<TeamSettings>('/workspace/team/settings', { method: 'PUT', body: input }),
    settings: () => api<BusinessSettings>('/workspace/settings'),
    saveSettings: (input) => api<BusinessSettings>('/workspace/settings', { method: 'PUT', body: input }),
    callingProvider: async () => (await api<{ provider: CallingProvider }>('/workspace/calling-provider')).provider,
    saveCallingProvider: async (provider) => (await api<{ provider: CallingProvider }>('/workspace/calling-provider', { method: 'PUT', body: { provider } })).provider,
    callingConnection: () => api<CallingConnection | null>('/workspace/calling-connection'),
    connectCalling: async (input) => { await api('/workspace/calling-connection', { method: 'PUT', body: input }); },
    disconnectCalling: async () => { await api('/workspace/calling-connection', { method: 'DELETE' }); },
    health: async () => {
      type Raw = Omit<SystemHealth, 'services' | 'incidents'> & { services: (Omit<ServiceHealth, 'detail' | 'lastCheck'> & { note: string; at: string | null })[]; incidents: (Omit<SystemHealth['incidents'][number], 'at'> & { at: string })[] };
      const h = await api<Raw>('/workspace/health');
      return {
        ...h,
        services: h.services.map(({ note, at, ...s }) => ({ ...s, detail: at && /^(Last|Synced)/.test(note) ? `${note} ${formatWhen(at)}` : note, lastCheck: 'just now' })),
        incidents: h.incidents.map((i) => ({ ...i, at: formatWhen(i.at) })),
      };
    },
  };
}
