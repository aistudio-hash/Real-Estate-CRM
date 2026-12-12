/**
 * Repository interfaces — the only way UI code reaches data.
 * Today: in-memory mock implementations over the demo dataset (with simulated latency).
 * Later: replace `createMockRepositories` with API adapters implementing the same interfaces.
 */
import type {
  AttentionItem, AuditEvent, BusinessDetail, DashboardSummary, Executive, FunnelStage, ID, Integration, Lead,
  LeadSourceStat, LeadTask, PlatformSettings, PlatformStats, Project, ProjectDetail, QualificationStatus, Session, SignInResult,
  TimelineEvent, User,
} from './types';
import {
  businessSchema, leadEditSchema, leadSchema, noteSchema, projectSchema, settingsSchema, signInSchema, taskSchema,
  type BusinessInput, type LeadEditInput, type LeadInput, type ProjectInput, type SettingsInput, type SignInInput,
} from './schemas';
import { STAGES } from './stages';
import * as db from './mock/dataset';
import * as pf from './mock/platform';
import * as act from './mock/activity';

const STAGE_ORDER = STAGES.map((s) => s.id);
const stageLabel = (s: FunnelStage) => STAGES.find((x) => x.id === s)!.label;
/** Digits we can compare against a masked number: first two after +91 and the last four. */
const phoneKey = (v: string) => { const d = v.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, ''); return d.slice(0, 2) + d.slice(-4); };
const maskedKey = (masked: string) => { const d = masked.replace(/^\+91\s*/, '').replace(/[^\d]/g, ''); return d.slice(0, 2) + d.slice(-4); };

export interface LeadQuery { search?: string; qualification?: QualificationStatus | 'all'; stage?: FunnelStage; projectId?: ID; ownerId?: ID | 'unassigned' }

export interface LeadRepository {
  list(query?: LeadQuery): Promise<Lead[]>;
  get(id: ID): Promise<Lead | undefined>;
  /** Validates with leadSchema; rejects with field 'phone' when the number matches an existing lead. Pass allowDuplicate to save anyway. */
  create(input: LeadInput, opts?: { allowDuplicate?: boolean }): Promise<Lead>;
  update(id: ID, input: LeadEditInput): Promise<Lead>;
  /** A lead marked "Not a fit" cannot move past Qualifying until it is requalified. */
  moveStage(id: ID, to: FunnelStage, actor?: string): Promise<Lead>;
  assign(ids: ID[], ownerId: ID | null, actor?: string): Promise<Lead[]>;
  timeline(id: ID): Promise<TimelineEvent[]>;
  addNote(id: ID, body: string, actor?: string): Promise<TimelineEvent>;
  tasks(id: ID): Promise<LeadTask[]>;
  addTask(id: ID, input: { title: string; due: string }): Promise<LeadTask>;
  toggleTask(taskId: ID): Promise<LeadTask>;
}
export interface SourceRepository { list(): Promise<LeadSourceStat[]> }
export interface ProjectRepository {
  list(): Promise<Project[]>;
  get(id: ID): Promise<Project | undefined>;
  listDetailed(businessId?: ID): Promise<ProjectDetail[]>;
  getDetailed(id: ID): Promise<ProjectDetail | undefined>;
  create(input: ProjectInput, businessId: ID): Promise<ProjectDetail>;
}
export interface TeamRepository { list(): Promise<Executive[]> }
export interface DashboardRepository { summary(): Promise<DashboardSummary>; attention(): Promise<AttentionItem[]> }

/** Simulated authentication. Never use in production: no hashing, no server, no tokens. */
export interface AuthRepository {
  signIn(input: SignInInput): Promise<SignInResult>;
  verifyMfa(challengeId: string, code: string): Promise<Session>;
  useRecoveryCode(challengeId: string, code: string): Promise<Session>;
  requestPasswordReset(email: string): Promise<void>;
  resetPassword(token: string, password: string): Promise<void>;
}
export interface BusinessRepository {
  list(): Promise<BusinessDetail[]>;
  get(id: ID): Promise<BusinessDetail | undefined>;
  create(input: BusinessInput): Promise<BusinessDetail>;
  setStatus(id: ID, status: 'active' | 'suspended', reason?: string): Promise<BusinessDetail>;
}
export interface PlatformRepository {
  stats(): Promise<PlatformStats>;
  users(businessId?: ID): Promise<User[]>;
  audit(): Promise<AuditEvent[]>;
  integrations(): Promise<Integration[]>;
  settings(): Promise<PlatformSettings>;
  saveSettings(input: SettingsInput): Promise<PlatformSettings>;
}

export interface Repositories {
  leads: LeadRepository; projects: ProjectRepository; team: TeamRepository; dashboard: DashboardRepository; sources: SourceRepository;
  auth: AuthRepository; businesses: BusinessRepository; platform: PlatformRepository;
}

export class RepositoryError extends Error {
  constructor(message: string, readonly field?: string) { super(message); this.name = 'RepositoryError'; }
}

export function createMockRepositories({ latency = 120 }: { latency?: number } = {}): Repositories {
  const delay = <T,>(value: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), latency));
  const fail = (msg: string, field?: string) => new Promise<never>((_, j) => setTimeout(() => j(new RepositoryError(msg, field)), latency));
  const leads = structuredClone(db.leads);
  const timeline = act.seedTimeline(leads);
  const tasks = structuredClone(act.seedTasks);
  const businesses = structuredClone(pf.businessDetails);
  const projectsDetailed = structuredClone(pf.projectDetails).map((p) => ({ ...p }));
  const audit = [...pf.auditEvents];
  let settings = { ...pf.platformSettings };
  const challenges = new Map<string, User>();
  const usedRecovery = new Set<string>();
  let seq = 100;
  const log = (actor: string, action: string, target: string, severity: AuditEvent['severity'] = 'info') =>
    audit.unshift({ id: 'ev' + ++seq, at: 'Just now', actor, action, target, severity });
  const toSession = (u: User): Session => ({ userId: u.id, name: u.name, email: u.email, role: u.role, businessId: u.businessId, issuedAt: new Date().toISOString(), simulated: true });

  return {
    leads: {
      list: (q = {}) => {
        const s = q.search?.trim().toLowerCase();
        return delay(leads.filter((l) =>
          (!s || l.customerName.toLowerCase().includes(s) || l.phoneMasked.includes(s)) &&
          (!q.qualification || q.qualification === 'all' || l.qualification === q.qualification) &&
          (!q.stage || l.stage === q.stage) && (!q.projectId || l.projectId === q.projectId) &&
          (!q.ownerId || (q.ownerId === 'unassigned' ? l.ownerId === null : l.ownerId === q.ownerId))));
      },
      get: (id) => delay(leads.find((l) => l.id === id)),
      create: (raw, opts = {}) => {
        const parsed = leadSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        const i = parsed.data;
        const dup = leads.find((l) => maskedKey(l.phoneMasked) === phoneKey(i.phone));
        if (dup && !opts.allowDuplicate) return fail(`This number may belong to ${dup.customerName} (${dup.id}).`, 'phone');
        const d = i.phone.replace(/\D/g, '').slice(-10);
        const lead: Lead = {
          id: 'L' + ++seq, customerName: i.customerName, phoneMasked: `+91 ${d.slice(0, 2)}•• ••${d.slice(-4)}`, email: i.email || undefined,
          language: i.language, projectId: i.projectId, source: i.source, stage: 'acquisition', qualification: 'new',
          automation: 'not_enrolled', communication: 'none', ownerId: i.ownerId || null, score: 40,
          requirements: toRequirements(i), lastActivity: 'Added manually · just now', nextStep: 'First contact', createdAt: new Date().toISOString().slice(0, 10),
        };
        leads.unshift(lead);
        timeline.unshift({ id: 't' + ++seq, leadId: lead.id, at: new Date().toISOString(), kind: 'created', actor: 'Kavya Rao', title: `Added manually · ${i.source}` });
        return delay(lead);
      },
      update: (id, raw) => {
        const l = leads.find((x) => x.id === id);
        if (!l) return fail('Lead not found');
        const parsed = leadEditSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        const i = parsed.data;
        Object.assign(l, { customerName: i.customerName, email: i.email || undefined, language: i.language, projectId: i.projectId, source: i.source, ownerId: i.ownerId || null, requirements: { ...l.requirements, ...toRequirements(i) } });
        // A person saving the form confirms what the AI only heard.
        if (l.requirementsState) for (const k of ['propertyType', 'budgetMin', 'budgetMax'] as const) if (l.requirements[k] !== undefined) l.requirementsState[k] = 'confirmed';
        timeline.unshift({ id: 't' + ++seq, leadId: id, at: new Date().toISOString(), kind: 'edit', actor: 'Kavya Rao', title: 'Details updated' });
        return delay(l);
      },
      moveStage: (id, to, actor = 'Kavya Rao') => {
        const l = leads.find((x) => x.id === id);
        if (!l) return fail('Lead not found');
        if (l.stage === to) return delay(l);
        if (l.qualification === 'not_qualified' && STAGE_ORDER.indexOf(to) > STAGE_ORDER.indexOf('qualification'))
          return fail(`${l.customerName} is marked “Not a fit”. Requalify before moving past Qualifying.`);
        const from = l.stage; l.stage = to; l.lastActivity = `Moved to ${stageLabel(to)} · just now`;
        timeline.unshift({ id: 't' + ++seq, leadId: id, at: new Date().toISOString(), kind: 'stage', actor, title: `Moved to ${stageLabel(to)}`, meta: { from, to } });
        return delay(l);
      },
      assign: (ids, ownerId, actor = 'Kavya Rao') => {
        const owner = ownerId ? db.executives.find((e) => e.id === ownerId) : null;
        if (ownerId && !owner) return fail('That team member doesn’t exist');
        const changed = leads.filter((l) => ids.includes(l.id));
        if (!changed.length) return fail('Pick at least one lead');
        for (const l of changed) {
          l.ownerId = ownerId;
          timeline.unshift({ id: 't' + ++seq, leadId: l.id, at: new Date().toISOString(), kind: 'assignment', actor, title: owner ? `Assigned to ${owner.name}` : 'Unassigned' });
        }
        return delay(changed);
      },
      timeline: (id) => delay(timeline.filter((e) => e.leadId === id).sort((a, b) => b.at.localeCompare(a.at))),
      addNote: (id, body, actor = 'Kavya Rao') => {
        const parsed = noteSchema.safeParse({ body });
        if (!parsed.success) return fail(parsed.error.issues[0].message, 'body');
        if (!leads.some((l) => l.id === id)) return fail('Lead not found');
        const ev: TimelineEvent = { id: 't' + ++seq, leadId: id, at: new Date().toISOString(), kind: 'note', actor, title: 'Note', body: parsed.data.body };
        timeline.unshift(ev); return delay(ev);
      },
      tasks: (id) => delay(tasks.filter((t) => t.leadId === id).sort((a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due))),
      addTask: (id, raw) => {
        const parsed = taskSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0]));
        const lead = leads.find((l) => l.id === id);
        if (!lead) return fail('Lead not found');
        const t: LeadTask = { id: 'k' + ++seq, leadId: id, title: parsed.data.title, due: parsed.data.due, done: false, ownerId: lead.ownerId };
        tasks.push(t); return delay(t);
      },
      toggleTask: (taskId) => {
        const t = tasks.find((x) => x.id === taskId);
        if (!t) return fail('Task not found');
        t.done = !t.done; return delay(t);
      },
    },
    sources: { list: () => delay(act.leadSources) },
    projects: {
      list: () => delay(projectsDetailed as Project[]),
      get: (id) => delay(projectsDetailed.find((p) => p.id === id) as Project | undefined),
      listDetailed: (businessId) => delay(projectsDetailed.filter((p) => !businessId || p.businessId === businessId)),
      getDetailed: (id) => delay(projectsDetailed.find((p) => p.id === id)),
      create: (raw, businessId) => {
        const parsed = projectSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message);
        const input = parsed.data;
        if (projectsDetailed.some((p) => p.name.toLowerCase() === input.name.toLowerCase())) return fail('A project with this name already exists', 'name');
        const units = input.unitTypes.map((u, i) => ({ id: `ut${++seq}-${i}`, configuration: u.configuration, carpetSqft: u.carpetSqft, price: Math.round(u.priceLakh * 1e5), total: u.total, available: u.total }));
        const p: ProjectDetail = {
          id: 'p' + ++seq, businessId, name: input.name, locality: input.locality, city: input.city,
          configurations: [...new Set(units.map((u) => u.configuration))], carpetSqft: [Math.min(...units.map((u) => u.carpetSqft)), Math.max(...units.map((u) => u.carpetSqft))],
          startingPrice: Math.min(...units.map((u) => u.price)), possession: input.possession, websiteStatus: 'draft',
          status: input.status, reraId: input.reraId, developerNote: '', amenities: [], towers: [], unitTypes: units,
          leads: 0, siteVisits: 0, bookings: 0, hue: (seq * 47) % 360,
        };
        projectsDetailed.unshift(p); log('Kavya Rao', 'Created project', p.name);
        return delay(p);
      },
    },
    team: { list: () => delay(db.executives) },
    dashboard: { summary: () => delay(db.dashboardSummary), attention: () => delay(db.attention) },

    auth: {
      signIn: (raw) => {
        const parsed = signInSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message);
        const u = pf.users.find((x) => x.email.toLowerCase() === parsed.data.email.toLowerCase());
        if (!u || parsed.data.password !== pf.DEMO_PASSWORD) return fail('That email and password don’t match. Check both and try again.');
        if (u.status === 'disabled') return fail('This account has been disabled. Contact your administrator.');
        const biz = businesses.find((b) => b.id === u.businessId);
        if (biz?.status === 'suspended') return fail(`${biz.name} is suspended. Contact the platform owner.`);
        if (u.mfaEnabled) {
          const challengeId = 'ch' + ++seq; challenges.set(challengeId, u);
          const [name, domain] = u.email.split('@');
          return delay({ kind: 'mfa_required' as const, challengeId, maskedEmail: `${name[0]}•••@${domain}` });
        }
        log(u.name, 'Signed in', 'Platform'); return delay({ kind: 'signed_in' as const, session: toSession(u) });
      },
      verifyMfa: (challengeId, code) => {
        const u = challenges.get(challengeId);
        if (!u) return fail('This sign-in has expired. Start again.');
        if (code !== pf.DEMO_MFA_CODE) return fail('That code isn’t right. Codes change every 30 seconds.', 'code');
        challenges.delete(challengeId); log(u.name, 'Signed in (MFA)', 'Platform'); return delay(toSession(u));
      },
      useRecoveryCode: (challengeId, raw) => {
        const u = challenges.get(challengeId); const code = raw.trim().toUpperCase();
        if (!u) return fail('This sign-in has expired. Start again.');
        if (!pf.DEMO_RECOVERY_CODES.includes(code)) return fail('That recovery code isn’t valid.', 'code');
        if (usedRecovery.has(code)) return fail('That recovery code has already been used.', 'code');
        usedRecovery.add(code); challenges.delete(challengeId); log(u.name, 'Signed in with recovery code', 'Platform', 'warning');
        return delay(toSession(u));
      },
      // Always resolves, whether or not the account exists — avoids revealing which emails are registered.
      requestPasswordReset: () => delay(undefined),
      resetPassword: (token) => (token ? delay(undefined) : fail('This reset link is invalid or has expired.')),
    },

    businesses: {
      list: () => delay(businesses),
      get: (id) => delay(businesses.find((b) => b.id === id)),
      create: (raw) => {
        const parsed = businessSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message);
        const i = parsed.data;
        if (businesses.some((b) => b.name.toLowerCase() === i.name.toLowerCase())) return fail('A business with this name already exists', 'name');
        const b: BusinessDetail = {
          id: 'b' + ++seq, name: i.name, legalName: i.legalName, city: i.city, plan: i.plan, ownerName: i.ownerName, ownerEmail: i.ownerEmail,
          status: 'active', createdAt: new Date().toISOString().slice(0, 10), users: 1, projects: 0, leadsThisMonth: 0, aiMinutesThisMonth: 0,
          health: 'attention', healthNote: 'Owner invited — waiting for first sign-in', languages: i.languages,
        };
        businesses.unshift(b); log('Platform Owner', 'Created business', b.name);
        return delay(b);
      },
      setStatus: (id, status, reason) => {
        const b = businesses.find((x) => x.id === id);
        if (!b) return fail('Business not found');
        b.status = status;
        b.health = status === 'suspended' ? 'blocked' : 'healthy';
        b.healthNote = status === 'suspended' ? `Suspended by Super Admin${reason ? ': ' + reason : ''}` : undefined;
        log('Platform Owner', status === 'suspended' ? 'Suspended business' : 'Reactivated business', b.name, status === 'suspended' ? 'critical' : 'info');
        return delay(b);
      },
    },

    platform: {
      stats: () => delay({ ...pf.platformStats, activeBusinesses: businesses.filter((b) => b.status === 'active').length, suspendedBusinesses: businesses.filter((b) => b.status === 'suspended').length }),
      users: (businessId) => delay(pf.users.filter((u) => !businessId || u.businessId === businessId)),
      audit: () => delay(audit),
      integrations: () => delay(pf.integrations),
      settings: () => delay(settings),
      saveSettings: (raw) => {
        const parsed = settingsSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message);
        settings = parsed.data; log('Platform Owner', 'Updated platform settings', 'Platform'); return delay(settings);
      },
    },
  };
}

function toRequirements(i: { propertyType?: string; budgetMinLakh?: number | '' | undefined; budgetMaxLakh?: number | '' | undefined; notes?: string }) {
  const lakh = (v: number | '' | undefined) => (typeof v === 'number' ? Math.round(v * 1e5) : undefined);
  return { propertyType: i.propertyType || undefined, budgetMin: lakh(i.budgetMinLakh), budgetMax: lakh(i.budgetMaxLakh), notes: i.notes || undefined };
}

export const repositories: Repositories = createMockRepositories();
