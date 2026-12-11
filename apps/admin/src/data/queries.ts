/**
 * TanStack Query hooks over the repository layer. Pages use these, never repositories directly,
 * so caching, loading/error states and invalidation behave like a real API client.
 */
import { keepPreviousData, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repositories as repo } from './repositories';
import type { BusinessInput, ProjectInput, SettingsInput } from './schemas';
import type { ID } from './types';
import type { LeadQuery } from './repositories';

export const createQueryClient = () => new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
});

export const qk = {
  dashboard: ['dashboard'] as const,
  leads: (q: LeadQuery = {}) => ['leads', q] as const,
  businesses: ['businesses'] as const,
  business: (id: ID) => ['businesses', id] as const,
  stats: ['platform', 'stats'] as const,
  users: (businessId?: ID) => ['platform', 'users', businessId ?? 'all'] as const,
  audit: ['platform', 'audit'] as const,
  integrations: ['platform', 'integrations'] as const,
  settings: ['platform', 'settings'] as const,
  projects: (businessId?: ID) => ['projects', businessId ?? 'all'] as const,
  project: (id: ID) => ['projects', 'detail', id] as const,
};

export const useDashboard = () => useQuery({ queryKey: qk.dashboard, queryFn: () => Promise.all([repo.dashboard.summary(), repo.dashboard.attention()]) });
export const useLeads = (q: LeadQuery = {}) => useQuery({ queryKey: qk.leads(q), queryFn: () => repo.leads.list(q), placeholderData: keepPreviousData });

export const useBusinesses = () => useQuery({ queryKey: qk.businesses, queryFn: repo.businesses.list });
export const useBusiness = (id: ID) => useQuery({ queryKey: qk.business(id), queryFn: () => repo.businesses.get(id) });
export const usePlatformStats = () => useQuery({ queryKey: qk.stats, queryFn: repo.platform.stats });
export const useUsers = (businessId?: ID) => useQuery({ queryKey: qk.users(businessId), queryFn: () => repo.platform.users(businessId) });
export const useAudit = () => useQuery({ queryKey: qk.audit, queryFn: repo.platform.audit });
export const useIntegrations = () => useQuery({ queryKey: qk.integrations, queryFn: repo.platform.integrations });
export const useSettings = () => useQuery({ queryKey: qk.settings, queryFn: repo.platform.settings });
export const useProjects = (businessId?: ID) => useQuery({ queryKey: qk.projects(businessId), queryFn: () => repo.projects.listDetailed(businessId) });
export const useProject = (id: ID) => useQuery({ queryKey: qk.project(id), queryFn: () => repo.projects.getDetailed(id) });

export function useCreateBusiness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BusinessInput) => repo.businesses.create(input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: qk.businesses }); qc.invalidateQueries({ queryKey: ['platform'] }); },
  });
}
export function useSetBusinessStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: ID; status: 'active' | 'suspended'; reason?: string }) => repo.businesses.setStatus(v.id, v.status, v.reason),
    onSuccess: (b) => { qc.setQueryData(qk.business(b.id), b); qc.invalidateQueries({ queryKey: qk.businesses }); qc.invalidateQueries({ queryKey: ['platform'] }); },
  });
}
export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SettingsInput) => repo.platform.saveSettings(input),
    onSuccess: (s) => { qc.setQueryData(qk.settings, s); qc.invalidateQueries({ queryKey: qk.audit }); },
  });
}
export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { input: ProjectInput; businessId: ID }) => repo.projects.create(v.input, v.businessId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['projects'] }); qc.invalidateQueries({ queryKey: qk.audit }); },
  });
}
