import type { AmuwaRequest, Brand, ClientRequest, FeatureRule } from '@fms/shared/control';
import type { TeamMember } from '@fms/shared/billing';
import type { ProjectUpdate, WorkTask } from '@fms/shared/work';
import type { BrandRepository, FeatureRepository, RequestRepository, WorkRepository } from '../repositories';
import type { ApiFetch } from './client';

/** Amuwa's tasks, client requests, feature switches and client looks on real data. Every rule is checked by the database. */
export const createApiWork = (api: ApiFetch): WorkRepository => ({
  people: () => api<TeamMember[]>('/platform/work/people'),
  tasks: () => api<WorkTask[]>('/platform/tasks'),
  saveTask: async (body, id) => { await api(id ? `/platform/tasks/${id}` : '/platform/tasks', { method: id ? 'PUT' : 'POST', body }); },
  setStatus: async (id, status) => { await api(`/platform/tasks/${id}/status`, { method: 'PUT', body: { status } }); },
  addNote: async (id, text) => { await api(`/platform/tasks/${id}/notes`, { method: 'POST', body: { text } }); },
  updates: () => api<ProjectUpdate[]>('/platform/project-updates'),
  postUpdate: async (body) => { await api('/platform/project-updates', { method: 'POST', body }); },
});
export const createApiRequests = (api: ApiFetch): RequestRepository => ({
  all: () => api<AmuwaRequest[]>('/platform/requests'),
  reply: async (id, body) => { await api(`/platform/requests/${id}/answer`, { method: 'POST', body }); },
  mine: (businessId) => api<ClientRequest[]>(`/workspace/requests?businessId=${businessId}`),
  ask: async (_businessId, body) => { await api('/workspace/requests', { method: 'POST', body }); },
  decide: async (_businessId, id, yes) => { await api(`/workspace/requests/${id}/decision`, { method: 'POST', body: { yes } }); },
});
export const createApiFeatures = (api: ApiFetch): FeatureRepository => ({
  list: () => api<FeatureRule[]>('/features'),
  set: async (feature, body) => { await api(`/platform/features/${feature}`, { method: 'PUT', body }); },
});
export const createApiBrands = (api: ApiFetch): BrandRepository => ({
  get: (businessId) => api<Brand | null>(`/brand?businessId=${businessId}`),
  byLink: (link) => api<Brand | null>(`/brand/${encodeURIComponent(link)}`),
  save: async (businessId, body) => { await api(`/platform/businesses/${businessId}/brand`, { method: 'PUT', body }); },
});
