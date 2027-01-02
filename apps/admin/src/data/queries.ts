/**
 * TanStack Query hooks over the repository layer. Pages use these, never repositories directly,
 * so caching, loading/error states and invalidation behave like a real API client.
 */
import type { ProjectUpdate, WorkTask } from '@fms/shared/work';
import type { BrandInput, Feature, FeatureRuleInput } from '@fms/shared/control';
import { keepPreviousData, QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { repositories as repo } from './repositories';
import { isConnected } from './connected';
import { seesClient, useSession } from '@/store/session';
import type { RechargeRequestInput } from '@fms/shared/billing';
import type { AgentInput, AutomationInput, ReplyInput, BusinessInput, LeadEditInput, LeadInput, ProjectInput, QualificationInput, SettingsInput } from './schemas';
import type { ResaleInput, ResaleStatus } from './schemas';
import type { EnquiryInput, VisitInput, VisitOutcomeInput, WebsiteInput } from './schemas';
import type { FunnelStage, ID, Lead, Thread } from './types';
import type { ReportRange, WebsiteTone } from './types';
import type { AdminInviteInput, BusinessSettingsInput, InviteInput, TeamSettingsInput } from './schemas';
import type { WebsiteRequestUpdate } from '@fms/shared/website-details';
import type { CallingConnectionInput, CallingProvider, LeadQuery, ThreadQuery } from './repositories';
import type { AmuwaTeamRepository, BillingRepository, WorkRepository } from './repositories';
import type { ImportRow } from './importFile';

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
/** `fresh`: load again every time the screen opens (the Leads screen), instead of reusing a list loaded in the last 30 s. */
export const useLeads = (q: LeadQuery = {}, fresh = false) =>
  useQuery({ queryKey: qk.leads(q), queryFn: () => repo.leads.list(q), placeholderData: keepPreviousData, refetchOnMount: fresh ? 'always' : true });
/** Reload the lead lists on screen (not the bell, inbox, AI calls or a lead's detail, which share the 'leads' prefix). */
export const reloadLeadLists = (qc: QueryClient) =>
  qc.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'leads' && typeof query.queryKey[1] === 'object' });

/** A record that does not exist is an answer, not a failed load; the query library treats `undefined` as an error. */
const orNull = <T>(record: Promise<T | undefined>) => record.then((r) => r ?? null);

/** The clients this person may see: everyone's for Amuwa, except for its project people, who get their own. */
export const useBusinesses = () => {
  const session = useSession((s) => s.session);
  return useQuery({ queryKey: qk.businesses, queryFn: repo.businesses.list, select: useCallback((list: Awaited<ReturnType<typeof repo.businesses.list>>) => list.filter((b) => seesClient({ session }, b.id)), [session]) });
};
export const useBusiness = (id: ID) => useQuery({ queryKey: qk.business(id), queryFn: () => orNull(repo.businesses.get(id)) });
export const usePlatformStats = () => useQuery({ queryKey: qk.stats, queryFn: repo.platform.stats });
export const useUsers = (businessId?: ID, enabled = true) => useQuery({ queryKey: qk.users(businessId), queryFn: () => repo.platform.users(businessId), enabled });
export const useAudit = (enabled = true) => useQuery({ queryKey: qk.audit, queryFn: repo.platform.audit, enabled });
export const useOpenInvites = (businessId: ID) => useQuery({ queryKey: ['platform', 'invites', businessId], queryFn: () => repo.platform.invites(businessId) });
export const useWebsiteRequests = () => useQuery({ queryKey: ['platform', 'website-requests'], queryFn: repo.platform.websiteRequests });
function usePlatformChange<V>(mutationFn: (v: V) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => { for (const k of ['platform', 'projects']) qc.invalidateQueries({ queryKey: [k] }); } });
}
export const useInviteAdmin = () => usePlatformChange((v: { businessId: ID; input: AdminInviteInput }) => repo.platform.inviteAdmin(v.businessId, v.input));
export const useSetWebsiteRequest = () => usePlatformChange((v: { id: ID; input: WebsiteRequestUpdate }) => repo.platform.setWebsiteRequest(v.id, v.input));
export const useIntegrations = () => useQuery({ queryKey: qk.integrations, queryFn: repo.platform.integrations });
export const useSettings = () => useQuery({ queryKey: qk.settings, queryFn: repo.platform.settings });
export const useProjects = (businessId?: ID, enabled = true) => useQuery({ queryKey: qk.projects(businessId), queryFn: () => repo.projects.listDetailed(businessId), enabled });
export const useProject = (id: ID) => useQuery({ queryKey: qk.project(id), queryFn: () => orNull(repo.projects.getDetailed(id)) });

/** Flats of one project; loaded again every minute, so a colleague's hold or booking shows up. */
export const useFlats = (projectId: ID) => useQuery({ queryKey: ['projects', 'flats', projectId], queryFn: () => repo.flats.list(projectId), refetchInterval: 60_000 });
export const useWebsiteDetails = (projectId: ID, enabled = true) => useQuery({ enabled, queryKey: ['projects', 'website-details', projectId], queryFn: () => repo.websiteDetails.get(projectId), staleTime: 30 * 60_000 });
/** Also the project itself: its facts may be what changed. */
export function useWebsiteDetailsChange<V>(fn: (r: typeof repo.websiteDetails, v: V) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: V) => fn(repo.websiteDetails, v), onSettled: () => qc.invalidateQueries({ queryKey: ['projects'] }) });
}
/** Any change to flats. Also refreshed when refused: then somebody else was usually faster. */
export function useFlatChange<V, R>(fn: (flats: typeof repo.flats, v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn(repo.flats, v),
    onSettled: () => { for (const key of ['projects', 'leads', 'dashboard', 'reports']) void qc.invalidateQueries({ queryKey: [key] }); },
  });
}

export const useOnboardingForms = () => useQuery({ queryKey: ['onboarding'], queryFn: repo.onboarding.list, refetchInterval: 60_000 });
/** The links work for an hour, so an open page fetches new ones before that. */
export const useOnboardingFiles = (id: ID) => useQuery({ queryKey: ['onboarding', 'files', id], queryFn: () => repo.onboarding.files(id), staleTime: 0, refetchInterval: 45 * 60_000 });
/** Approve or remove a form. Also refreshed when refused: then the client or a colleague changed it first. */
export function useOnboardingChange<V, R>(fn: (onboarding: typeof repo.onboarding, v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn(repo.onboarding, v),
    onSettled: () => { for (const key of ['onboarding', 'businesses', 'platform', 'work', 'amuwa-team']) void qc.invalidateQueries({ queryKey: [key] }); },
  });
}

export function useCreateBusiness() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BusinessInput) => repo.businesses.create(input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['billing'] }); qc.invalidateQueries({ queryKey: qk.businesses }); qc.invalidateQueries({ queryKey: ['platform'] }); },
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
export function useAddUser(businessId: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: InviteInput) => repo.platform.addUser(businessId, input),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['platform'] }); void qc.invalidateQueries({ queryKey: qk.businesses }); },
  });
}
// ── Billing and Amuwa's own team ──
export const useAccounts = () => useQuery({ queryKey: ['billing', 'accounts'], queryFn: repo.billing.accounts, enabled: isConnected('billing') });
export const useBillEntries = (businessId: ID) => useQuery({ queryKey: ['billing', 'entries', businessId], queryFn: () => repo.billing.entries(businessId) });
export function useBillingChange<V>(fn: (b: BillingRepository, v: V) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: V) => fn(repo.billing, v),
    onSettled: () => { for (const key of ['billing', 'businesses', 'platform']) void qc.invalidateQueries({ queryKey: [key] }); },
  });
}
export const useRechargeRequests = () => useQuery({ queryKey: ['billing', 'requests'], queryFn: repo.billing.requests, enabled: isConnected('billing') });
/** The client's own package; nothing is asked for while no business is open. */
export const useClientPackage = (businessId?: ID) => useQuery({ queryKey: ['billing', 'mine', businessId], queryFn: () => repo.clientPackage.get(businessId!), enabled: !!businessId && isConnected('billing') });
export function useAskRecharge(businessId: ID) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: RechargeRequestInput) => repo.clientPackage.ask(businessId, v), onSuccess: () => qc.invalidateQueries({ queryKey: ['billing'] }) });
}
export const useAmuwaTeam = () => useQuery({ queryKey: ['amuwa-team'], queryFn: repo.amuwaTeam.list });
export function useAmuwaTeamChange<V>(fn: (t: AmuwaTeamRepository, v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: V) => fn(repo.amuwaTeam, v), onSettled: () => { void qc.invalidateQueries({ queryKey: ['amuwa-team'] }); void qc.invalidateQueries({ queryKey: ['work', 'people'] }); void qc.invalidateQueries({ queryKey: qk.audit }); } });
}
/** Project people get their own clients' tasks and news, and Amuwa's own tasks. */
function useMine<T extends { businessId: ID | null }>() {
  const session = useSession((s) => s.session);
  return useCallback((list: T[]) => list.filter((x) => !x.businessId || seesClient({ session }, x.businessId)), [session]);
}
/** Whom a task can be given to: people with a task board. */
export const useWorkPeople = () => useQuery({ queryKey: ['work', 'people'], queryFn: repo.work.people });
export const useWorkTasks = () => useQuery({ queryKey: ['work', 'tasks'], queryFn: repo.work.tasks, select: useMine<WorkTask>() });
export const useProjectUpdates = () => useQuery({ queryKey: ['work', 'updates'], queryFn: repo.work.updates, select: useMine<ProjectUpdate>() });
export function useWorkChange<V>(fn: (w: WorkRepository, v: V) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: V) => fn(repo.work, v), onSettled: () => { for (const key of [['work'], ['requests'], qk.audit]) void qc.invalidateQueries({ queryKey: key }); } });
}
// ── Feature switches, client requests, client branding ──
export const useFeatures = () => useQuery({ queryKey: ['features'], queryFn: repo.features.list, enabled: isConnected('features') });
export function useSetFeature() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { feature: Feature; input: FeatureRuleInput }) => repo.features.set(v.feature, v.input), onSettled: () => { for (const key of [['features'], qk.audit]) void qc.invalidateQueries({ queryKey: key }); } });
}
export const useAllRequests = () => useQuery({ queryKey: ['requests', 'all'], queryFn: repo.requests.all });
export const useMyRequests = (businessId?: ID) => useQuery({ queryKey: ['requests', 'mine', businessId], queryFn: () => repo.requests.mine(businessId!), enabled: !!businessId });
/** Asked again while a test is on its way, and for two minutes more: WhatsApp reports later that it arrived. */
export const useMessaging = (businessId: ID) => useQuery({ queryKey: ['messaging', businessId], queryFn: () => repo.messaging.get(businessId), refetchInterval: (q) => {
  const t = q.state.data?.tests, late = (at: string) => Date.now() - Date.parse(at) > 120_000;
  return t && (t.email?.status === 'sending' || t.whatsapp?.status === 'sending' || (t.whatsapp?.status === 'accepted' && !late(t.whatsapp.at))) ? 3000 : false;
} });
export function useMessagingChange<V, T>(businessId: ID, fn: (r: typeof repo.messaging, v: V) => Promise<T>) {
  const qc = useQueryClient();
  // gcTime 0: what was typed here is a key, so it does not stay in memory. The box closes once the new state is on the screen.
  return useMutation({ gcTime: 0, mutationFn: (v: V) => fn(repo.messaging, v), onSettled: () => { void qc.invalidateQueries({ queryKey: qk.audit }); return qc.invalidateQueries({ queryKey: ['messaging', businessId] }); } });
}
export function useRequestChange<V>(fn: (r: typeof repo.requests, v: V) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: V) => fn(repo.requests, v), onSettled: () => { for (const key of [['requests'], ['work'], ['billing'], qk.audit]) void qc.invalidateQueries({ queryKey: key }); } });
}
export const useBrand = (businessId?: ID | null) => useQuery({ queryKey: ['brands', businessId], queryFn: () => repo.brands.get(businessId!), enabled: !!businessId && isConnected('brands'), staleTime: 6e5 });
export const useBrandByLink = (link: string | null) => useQuery({ queryKey: ['brands', 'link', link], queryFn: () => repo.brands.byLink(link!), enabled: !!link && isConnected('brands') });
export function useSaveBrand(businessId: ID) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: BrandInput) => repo.brands.save(businessId, v), onSuccess: () => { for (const key of [['brands'], qk.audit]) void qc.invalidateQueries({ queryKey: key }); } });
}
export function useCreateProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { input: ProjectInput; businessId: ID }) => repo.projects.create(v.input, v.businessId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['projects'] }); qc.invalidateQueries({ queryKey: qk.audit }); },
  });
}

/** Resale properties: adding (no id) or changing one. */
export function useSaveResale(businessId: ID, id?: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ResaleInput) => (id ? repo.projects.updateResale(id, input) : repo.projects.createResale(input, businessId)),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['projects'] }); qc.invalidateQueries({ queryKey: qk.audit }); },
  });
}
export function useSetResaleStatus(id: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: ResaleStatus) => repo.projects.setResaleStatus(id, status),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['projects'] }); qc.invalidateQueries({ queryKey: qk.audit }); },
  });
}

export function useSetProjectWebsite(id: ID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (url: string) => repo.projects.setWebsite!(id, url),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['projects'] }); },
  });
}

/** The Google Drive link of a project. */
export const useProjectMedia = (id: ID) => useQuery({ queryKey: ['projects', 'media', id], queryFn: () => repo.projects.media(id) });
export function useSetMediaLink() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; url: string }) => repo.projects.setMediaLink(v.id, v.url), onSuccess: (_d, v) => qc.invalidateQueries({ queryKey: ['projects', 'media', v.id] }) });
}

/* ---------- Sprint 4: leads workspace ---------- */
export const useLead = (id: ID, refetchInterval: number | false = false) => useQuery({ queryKey: ['leads', 'detail', id], queryFn: () => orNull(repo.leads.get(id)), refetchInterval });
/** Real data: whether an AI call to the lead is on. Checks every 3 s during a call and every 10 s otherwise, so a new call shows up;
 *  when the call ends, everything about the lead is reloaded (its outcome, stage and history line). */
/** Real data: the business's newest AI calls, checked every 5 s so a call shows up and finishes on screen. */
export const useRecentAiCalls = () => useQuery({ queryKey: ['leads', 'ai-calls'], queryFn: () => repo.leads.recentAiCalls!(), enabled: !!repo.leads.recentAiCalls, refetchInterval: 5000 });
/** `scope`: who looks, and at which client. Another person on the same computer never gets the last one's list. */
export const useNotifications = (scope: string) => useQuery({ queryKey: ['leads', 'notifications', scope], queryFn: () => { const s = useSession.getState(); return repo.leads.notifications!({ session: s.session, businessId: s.session?.role === 'super_admin' ? s.activeBusinessId : s.session?.businessId ?? null }); }, enabled: !!repo.leads.notifications, refetchInterval: 15000, refetchOnWindowFocus: true });
export const useInbox = () => useQuery({ queryKey: ['leads', 'inbox'], queryFn: () => repo.leads.inbox!(), enabled: !!repo.leads.inbox, refetchInterval: 10000 });
export function useCallLive(id: ID) {
  const qc = useQueryClient();
  const live = useQuery({ queryKey: ['leads', 'call-live', id], queryFn: () => repo.leads.callLive!(id), enabled: !!repo.leads.callLive,
    refetchInterval: (q) => (q.state.data ? 3000 : 10000) }).data ?? false;
  const was = useRef(live);
  useEffect(() => { if (was.current && !live) void qc.invalidateQueries({ queryKey: ['leads'] }); was.current = live; }, [live, qc]);
  return live;
}
export const useLeadTimeline = (id: ID) => useQuery({ queryKey: ['leads', 'timeline', id], queryFn: () => repo.leads.timeline(id) });
export const useLeadTasks = (id: ID) => useQuery({ queryKey: ['leads', 'tasks', id], queryFn: () => repo.leads.tasks(id) });
export const useTeam = () => useQuery({ queryKey: ['team'], queryFn: repo.team.list, staleTime: Infinity });
export const useSources = () => useQuery({ queryKey: ['sources'], queryFn: repo.sources.list });
export function useDisconnectSource() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: ID) => repo.sources.disconnect!(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['sources'] }) });
}
export function useConnectSource() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { name: string; projectId?: ID }) => repo.sources.connect!(v), onSuccess: () => qc.invalidateQueries({ queryKey: ['sources'] }) });
}

export function useImportLeads() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { sourceId: ID; rows: ImportRow[] }) => repo.sources.importRows!(v.sourceId, v.rows),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sources'] }); invalidateLeads(qc); } });
}
// Crocodial (real data, business admin): refreshes every minute while a sync round is running.
export const useCrocodial = () => useQuery({ queryKey: ['crocodial'], queryFn: () => repo.sources.crocodial!(), enabled: !!repo.sources.crocodial,
  refetchInterval: (q) => (q.state.data?.syncing ? 60_000 : false) });
function useCrocodialAction<V>(fn: (v: V) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { qc.invalidateQueries({ queryKey: ['crocodial'] }); qc.invalidateQueries({ queryKey: ['sources'] }); } });
}
export const useConnectCrocodial = () => useCrocodialAction((token: string) => repo.sources.connectCrocodial!(token));
export const useDisconnectCrocodial = () => useCrocodialAction(() => repo.sources.disconnectCrocodial!());
export const useMatchCrocodialStaff = () =>
  useCrocodialAction((v: { employeeId: number; profileId: ID | null }) => repo.sources.matchCrocodialStaff!(v.employeeId, v.profileId));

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
export function useSetQualification() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; input: QualificationInput }) => repo.leads.setQualification(v.id, v.input), onSettled: () => invalidateLeads(qc) });
}
export function useAssignLeads() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { ids: ID[]; ownerId: ID | null }) => repo.leads.assign(v.ids, v.ownerId), onSuccess: () => invalidateLeads(qc) });
}
/** Taking a lead nobody has. Reloads after a refusal too: a colleague was faster, so the lead is gone from this person's screens. */
export function useClaimLead() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: ID) => repo.leads.claim!(id), onSettled: () => invalidateLeads(qc) });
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
  return useMutation({ mutationFn: (v: { taskId: ID; leadId: ID }) => repo.leads.toggleTask(v.taskId), onSuccess: (_t, v) => Promise.all([qc.invalidateQueries({ queryKey: ['leads', 'tasks', v.leadId] }), qc.invalidateQueries({ queryKey: qk.dashboard })]) });
}

/* ---------- Sprint 5: inbox, AI calling, automation ---------- */
export const useThreads = (q: ThreadQuery = {}) => useQuery({ queryKey: ['inbox', 'threads', q], queryFn: () => repo.inbox.threads(q), placeholderData: keepPreviousData });
export const useMessages = (threadId?: ID) => useQuery({ queryKey: ['inbox', 'messages', threadId], queryFn: () => repo.inbox.messages(threadId!), enabled: !!threadId });
export const useTemplates = () => useQuery({ queryKey: ['inbox', 'templates'], queryFn: repo.inbox.templates, staleTime: Infinity });
export function useSendReply() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { threadId: ID; input: ReplyInput }) => repo.inbox.send(v.threadId, v.input), onSuccess: () => qc.invalidateQueries({ queryKey: ['inbox'] }) });
}
export function useThreadAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { threadId: ID } & ({ action: 'read' } | { action: 'assign'; ownerId: ID | null } | { action: 'status'; status: Thread['status'] })) =>
      v.action === 'read' ? repo.inbox.markRead(v.threadId) : v.action === 'assign' ? repo.inbox.assign(v.threadId, v.ownerId) : repo.inbox.setStatus(v.threadId, v.status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inbox', 'threads'] }),
  });
}

export const useCalls = () => useQuery({ queryKey: ['calls'], queryFn: repo.calls.list });
export const useCall = (id?: ID) => useQuery({ queryKey: ['calls', id], queryFn: () => orNull(repo.calls.get(id!)), enabled: !!id });
export const useCallStats = () => useQuery({ queryKey: ['calls', 'stats'], queryFn: repo.calls.stats });
export const useAgent = () => useQuery({ queryKey: ['agent'], queryFn: repo.agent.get });
export function useSaveAgent() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: AgentInput) => repo.agent.save(input), onSuccess: (a) => qc.setQueryData(['agent'], a) });
}

export const useAutomations = () => useQuery({ queryKey: ['automations'], queryFn: repo.automations.list });
export const useAutomation = (id: ID) => useQuery({ queryKey: ['automations', id], queryFn: () => orNull(repo.automations.get(id)) });
export function useCreateAutomation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => repo.automations.create(), onSuccess: () => qc.invalidateQueries({ queryKey: ['automations'] }) });
}
export function useSaveAutomation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; input: AutomationInput }) => repo.automations.save(v.id, v.input), onSuccess: () => qc.invalidateQueries({ queryKey: ['automations'] }) });
}
export function useToggleAutomation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; enabled: boolean }) => repo.automations.setEnabled(v.id, v.enabled), onSuccess: () => qc.invalidateQueries({ queryKey: ['automations'] }) });
}

// ── Stage-by-stage follow-up cycle ──
export function useRunFlow() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => repo.flow.run(), onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }) });
}
export function useRemoveLead() {
  const qc = useQueryClient();
  // Only the lists: asking for the removed lead again would put "Lead not found" on screen before the page can move on.
  return useMutation({ mutationFn: (id: ID) => repo.leads.remove!(id), onSuccess: () => { void reloadLeadLists(qc); } });
}

/** Removes several leads one after another; stops at the first the server refuses (the ones before it stay removed). */
export function useRemoveLeads() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: ID[]) => { for (const id of ids) await repo.leads.remove!(id); return ids.length; },
    onSettled: () => qc.invalidateQueries({ queryKey: ['leads'] }),
  });
}

export const useFlowSpeed = (enabled: boolean) => useQuery({ queryKey: ['flow-speed'], queryFn: () => repo.flow.speed!(), enabled: enabled && !!repo.flow.speed });
export function useSetFlowSpeed() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (on: boolean) => repo.flow.setSpeed!(on), onSuccess: (r) => qc.setQueryData(['flow-speed'], r) });
}
export function useReopenFlow() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: ID) => repo.flow.reopen(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['leads'] }) });
}

// ── Sprint 7: website studio, public site, site visits ──
export const useWebsite = (projectId: ID) => useQuery({ queryKey: ['websites', projectId], queryFn: () => repo.websites.get(projectId) });
function useWebsiteMutation<V>(fn: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { qc.invalidateQueries({ queryKey: ['websites'] }); qc.invalidateQueries({ queryKey: ['projects'] }); } });
}
export const useGenerateWebsite = () => useWebsiteMutation((v: { projectId: ID; tone: WebsiteTone }) => repo.websites.generate(v.projectId, v.tone));
export const useSaveWebsite = () => useWebsiteMutation((v: { projectId: ID; input: WebsiteInput }) => repo.websites.save(v.projectId, v.input));
export const usePublishWebsite = () => useWebsiteMutation((projectId: ID) => repo.websites.publish(projectId));

export const useSiteVisits = () => useQuery({ queryKey: ['siteVisits'], queryFn: repo.siteVisits.list });
const invalidateVisits = (qc: QueryClient) => { qc.invalidateQueries({ queryKey: ['siteVisits'] }); invalidateLeads(qc); };
export function useScheduleVisit() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: VisitInput) => repo.siteVisits.schedule(input), onSuccess: () => invalidateVisits(qc) });
}
export function useVisitStatus() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; status: 'confirmed' | 'no_show' | 'cancelled' }) => repo.siteVisits.setStatus(v.id, v.status), onSuccess: () => invalidateVisits(qc) });
}
export function useVisitOutcome() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { id: ID; input: VisitOutcomeInput }) => repo.siteVisits.recordOutcome(v.id, v.input), onSuccess: () => invalidateVisits(qc) });
}
export function useEnquire() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: { projectId: ID; input: EnquiryInput }) => repo.publicSite.enquire(v.projectId, v.input), onSuccess: () => { invalidateVisits(qc); qc.invalidateQueries({ queryKey: ['websites'] }); } });
}

// ── Sprint 8: analytics, team, system health, business settings ──
export const useCallReport = (days: 1 | 7 | 30) =>
  useQuery({ queryKey: ['reports', 'calls', days], queryFn: () => repo.reports.calls!(days), enabled: !!repo.reports.calls, placeholderData: keepPreviousData });
export const usePerformance = (days: 1 | 7 | 30) =>
  useQuery({ queryKey: ['reports', 'performance', days], queryFn: () => repo.reports.performance!(days), enabled: !!repo.reports.performance, placeholderData: keepPreviousData });
export const useReport = (range: ReportRange) => useQuery({ queryKey: ['reports', range], queryFn: () => repo.reports.get(range), placeholderData: keepPreviousData });
export const useTeamOverview = () => useQuery({ queryKey: ['workspace', 'team'], queryFn: repo.workspace.team });
export const useSystemHealth = () => useQuery({ queryKey: ['workspace', 'health'], queryFn: repo.workspace.health });
export const useBusinessSettings = () => useQuery({ queryKey: ['workspace', 'settings'], queryFn: repo.workspace.settings });
export function useSaveTeamSettings() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: TeamSettingsInput) => repo.workspace.saveTeamSettings(input), onSuccess: () => qc.invalidateQueries({ queryKey: ['workspace', 'team'] }) });
}
export function useInvite() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: InviteInput) => repo.workspace.invite(input), onSuccess: () => qc.invalidateQueries({ queryKey: ['workspace', 'team'] }) });
}
function useTeamChange<V, T>(mutationFn: (v: V) => Promise<T>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => { for (const k of ['workspace', 'leads', 'tasks']) qc.invalidateQueries({ queryKey: [k] }); } });
}
export const useCancelInvite = () => useTeamChange((id: ID) => repo.workspace.cancelInvite(id));
export const useSetMemberActive = () => useTeamChange((v: { id: ID; active: boolean; leadsTo: ID }) => repo.workspace.setMemberActive(v.id, v.active, v.leadsTo));
export const useCustomerMessages = (enabled: boolean) => useQuery({ enabled, queryKey: ['workspace', 'customer-messages'], queryFn: repo.workspace.customerMessages });
export const useSetRealMessages = () => useTeamChange((on: boolean) => repo.workspace.setRealMessages(on));
export const useCallingProvider = () => useQuery({ queryKey: ['workspace', 'calling-provider'], queryFn: repo.workspace.callingProvider });
export function useSaveCallingProvider() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (p: CallingProvider) => repo.workspace.saveCallingProvider(p), onSuccess: (p) => {
    qc.setQueryData(['workspace', 'calling-provider'], p);
    qc.invalidateQueries({ queryKey: ['workspace', 'calling-connection'] });  // another provider drops the saved account
  } });
}
/* AI calling step 2: the provider account (key in Vault, never returned) and the number to call from. */
export const useCallingConnection = () => useQuery({ queryKey: ['workspace', 'calling-connection'], queryFn: repo.workspace.callingConnection });
export function useConnectCalling() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: CallingConnectionInput) => repo.workspace.connectCalling(input), onSuccess: () => qc.invalidateQueries({ queryKey: ['workspace', 'calling-connection'] }) });
}
export function useDisconnectCalling() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => repo.workspace.disconnectCalling(), onSuccess: () => qc.invalidateQueries({ queryKey: ['workspace', 'calling-connection'] }) });
}
export function useSaveBusinessSettings() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (input: BusinessSettingsInput) => repo.workspace.saveSettings(input), onSuccess: (s) => qc.setQueryData(['workspace', 'settings'], s) });
}
