/**
 * Repository interfaces — the only way UI code reaches data.
 * Today: in-memory mock implementations over the demo dataset (with simulated latency).
 * Later: replace `createMockRepositories` with API adapters implementing the same interfaces.
 */
import type {
  AttentionItem, AuditEvent, BusinessDetail, DashboardSummary, Executive, FunnelStage, ID, Integration, Lead,
  PlatformSettings, PlatformStats, Project, ProjectDetail, QualificationStatus, Session, SignInResult, User,
} from './types';
import { businessSchema, projectSchema, settingsSchema, signInSchema, type BusinessInput, type ProjectInput, type SettingsInput, type SignInInput } from './schemas';
import * as db from './mock/dataset';
import * as pf from './mock/platform';

export interface LeadQuery { search?: string; qualification?: QualificationStatus | 'all'; stage?: FunnelStage; projectId?: ID }

export interface LeadRepository {
  list(query?: LeadQuery): Promise<Lead[]>;
  get(id: ID): Promise<Lead | undefined>;
  create(input: Omit<Lead, 'id' | 'createdAt'>): Promise<Lead>;
  update(id: ID, patch: Partial<Lead>): Promise<Lead>;
}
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
  leads: LeadRepository; projects: ProjectRepository; team: TeamRepository; dashboard: DashboardRepository;
  auth: AuthRepository; businesses: BusinessRepository; platform: PlatformRepository;
}

export class RepositoryError extends Error {
  constructor(message: string, readonly field?: string) { super(message); this.name = 'RepositoryError'; }
}

export function createMockRepositories({ latency = 120 }: { latency?: number } = {}): Repositories {
  const delay = <T,>(value: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), latency));
  const fail = (msg: string, field?: string) => new Promise<never>((_, j) => setTimeout(() => j(new RepositoryError(msg, field)), latency));
  const leads = [...db.leads];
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
          (!q.stage || l.stage === q.stage) && (!q.projectId || l.projectId === q.projectId)));
      },
      get: (id) => delay(leads.find((l) => l.id === id)),
      create: (input) => { const lead: Lead = { ...input, id: 'L' + ++seq, createdAt: new Date().toISOString().slice(0, 10) }; leads.unshift(lead); return delay(lead); },
      update: (id, patch) => {
        const i = leads.findIndex((l) => l.id === id);
        if (i < 0) return fail('Lead not found');
        leads[i] = { ...leads[i], ...patch }; return delay(leads[i]);
      },
    },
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

export const repositories: Repositories = createMockRepositories();
