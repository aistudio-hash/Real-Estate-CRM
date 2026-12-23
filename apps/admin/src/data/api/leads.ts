import type { FlowRunResult, Lead, LeadTask, TimelineEvent } from '../types';
import { RepositoryError, type FlowRepository, type LeadRepository, type InboxLine, type LiveAiCall, type Notice } from '../repositories';
import { formatWhen } from '@/lib/format';
import { query, type ApiFetch } from './client';

/** The API sends times as ISO; the screens show them the way the timeline does. */
const show = (l: Lead): Lead => ({ ...l, lastActivity: formatWhen(l.lastActivity) });

export function createApiLeadRepository(api: ApiFetch): LeadRepository {
  return {
    list: async (q = {}) => (await api<Lead[]>(`/leads${query({ search: q.search, qualification: q.qualification, stage: q.stage, projectId: q.projectId, ownerId: q.ownerId })}`)).map(show),
    get: async (id) => {
      try { return show(await api<Lead>(`/leads/${id}`)); } catch (e) { if (e instanceof RepositoryError && e.code === 'NOT_FOUND') return undefined; throw e; }
    },
    create: async (input, opts = {}) => show(await api<Lead>(`/leads${opts.allowDuplicate ? '?allowDuplicate=1' : ''}`, { method: 'POST', body: input })),
    update: async (id, input) => show(await api<Lead>(`/leads/${id}`, { method: 'PATCH', body: input })),
    // The acting person comes from the sign-in token, never from the browser: the actor arguments are ignored.
    moveStage: async (id, to) => show(await api<Lead>(`/leads/${id}/stage`, { method: 'POST', body: { to } })),
    setQualification: async (id, input) => show(await api<Lead>(`/leads/${id}/qualification`, { method: 'POST', body: input })),
    assign: async (ids, ownerId) => (await api<Lead[]>('/leads/assign', { method: 'POST', body: { ids, ownerId } })).map(show),
    claim: async (id) => show(await api<Lead>(`/leads/${id}/claim`, { method: 'POST' })),
    timeline: (id) => api<TimelineEvent[]>(`/leads/${id}/timeline`),
    addNote: (id, body) => api<TimelineEvent>(`/leads/${id}/notes`, { method: 'POST', body: { body } }),
    tasks: (id) => api<LeadTask[]>(`/leads/${id}/tasks`),
    addTask: (id, input) => api<LeadTask>(`/leads/${id}/tasks`, { method: 'POST', body: input }),
    toggleTask: (taskId) => api<LeadTask>(`/tasks/${taskId}/toggle`, { method: 'POST' }),
    revealPhone: async (id) => (await api<{ phone: string }>(`/leads/${id}/phone`, { method: 'POST' })).phone,
    remove: async (id) => { await api(`/leads/${id}`, { method: 'DELETE' }); },
    recentAiCalls: () => api<LiveAiCall[]>('/ai-calls'),
    notifications: () => api<Notice[]>('/notifications'),
    inbox: () => api<InboxLine[]>('/inbox'),
    callLive: async (id) => ['placing', 'placed'].includes((await api<{ status: string }[]>(`/leads/${id}/ai-calls`))[0]?.status ?? ''),
  };
}

/** The follow-up cycle on real data: the rules and the sending run in the database every minute; the check runs them now. */
export function createApiFlow(api: ApiFetch): FlowRepository {
  return {
    run: () => api<FlowRunResult>('/flow/run', { method: 'POST' }),
    reopen: async (id) => show(await api<Lead>(`/leads/${id}/flow/reopen`, { method: 'POST' })),
    speed: () => api<{ demoSpeed: boolean }>('/flow/speed'),
    setSpeed: (demoSpeed) => api<{ demoSpeed: boolean }>('/flow/speed', { method: 'PUT', body: { demoSpeed } }),
  };
}
