/**
 * TanStack Query hooks over the repository layer. Pages use these, never repositories directly,
 * so caching, loading/error states and invalidation behave like a real API client.
 */
import { keepPreviousData, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { repositories as repo } from './repositories';
import type { BusinessInput, LeadEditInput, LeadInput, ProjectInput, SettingsInput } from './schemas';
import type { FunnelStage, ID, Lead } from './types';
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

/* ---------- Sprint 4: leads workspace ---------- */
export const useLead = (id: ID) => useQuery({ queryKey: ['leads', 'detail', id], queryFn: () => repo.leads.get(id) });
export const useLeadTimeline = (id: ID) => useQuery({ queryKey: ['leads', 'timeline', id], queryFn: () => repo.leads.timeline(id) });
export const useLeadTasks = (id: ID) => useQuery({ queryKey: ['leads', 'tasks', id], queryFn: () => repo.leads.tasks(id) });
export const useTeam = () => useQuery({ queryKey: ['team'], queryFn: repo.team.list, staleTime: Infinity });
export const useSources = () => useQuery({ queryKey: ['sources'], queryFn: repo.sources.list });

const invalidateLeads = (qc: QueryClient) => { qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: qk.dashboard }); };

/**
 * Optimistic stage move: every cached lead list and the lead detail update at once,
 * and roll back if the repository refuses (e.g. a "Not a fit" lead moving forward).
 */
export function useMoveLead(on: { success?: (l: Lead) => void; error?: (e: Error) => void } = {}) {
  const qc = useQueryClient();
  // Callbacks live on the mutation, not on mutate(): the card that started the move usually
  // unmounts (it jumps to another column), and per-call callbacks would then never run.
  return useMutation({
    onSuccess: (l) => on.success?.(l),
    mutationFn: (v: { id: ID; to: FunnelStage }) => repo.leads.moveStage(v.id, v.to),
    onMutate: async ({ id, to }) => {
      await qc.cancelQueries({ queryKey: ['leads'] });
      const lists = qc.getQueriesData<Lead[]>({ queryKey: ['leads'] }).filter(([, d]) => Array.isArray(d));
      const detail = qc.getQueryData<Lead>(['leads', 'detail', id]);
      for (const [key, data] of lists) qc.setQueryData<Lead[]>(key, data!.map((l) => (l.id === id ? { ...l, stage: to } : l)));
      if (detail) qc.setQueryData<Lead>(['leads', 'detail', id], { ...detail, stage: to });
      return { lists, detail };
    },
    onError: (e, { id }, ctx) => {
      ctx?.lists.forEach(([key, data]) => qc.setQueryData(key, data));
      if (ctx?.detail) qc.setQueryData(['leads', 'detail', id], ctx.detail);
      on.error?.(e);
    },
    onSettled: () => invalidateLeads(qc),
  });
}
export function useAssignLeads() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { ids: ID[]; ownerId: ID | null }) => repo.leads.assign(v.ids, v.ownerId), onSuccess: () => invalidateLeads(qc) });
}
export function useCreateLead() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { input: LeadInput; allowDuplicate?: boolean }) => repo.leads.create(v.input, { allowDuplicate: v.allowDuplicate }), onSuccess: () => invalidateLeads(qc) });
}
export function useUpdateLead() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; input: LeadEditInput }) => repo.leads.update(v.id, v.input), onSuccess: () => invalidateLeads(qc) });
}
export function useAddNote() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; body: string }) => repo.leads.addNote(v.id, v.body), onSuccess: (_e, v) => qc.invalidateQueries({ queryKey: ['leads', 'timeline', v.id] }) });
}
export function useAddTask() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; title: string; due: string }) => repo.leads.addTask(v.id, v), onSuccess: (_t, v) => qc.invalidateQueries({ queryKey: ['leads', 'tasks', v.id] }) });
}
export function useToggleTask() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { taskId: ID; leadId: ID }) => repo.leads.toggleTask(v.taskId), onSuccess: (_t, v) => qc.invalidateQueries({ queryKey: ['leads', 'tasks', v.leadId] }) });
}
