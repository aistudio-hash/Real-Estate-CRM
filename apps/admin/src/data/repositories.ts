/**
 * Repository interfaces — the only way UI code reaches data.
 * Today: in-memory mock implementations over the demo dataset (with simulated latency).
 * Later: replace `createMockRepositories` with API adapters implementing the same interfaces.
 */
import type {
  AttentionItem, AuditEvent, BusinessDetail, DashboardSummary, Executive, FunnelStage, ID, Integration, Lead,
  LeadSourceStat, LeadTask, PlatformSettings, PlatformStats, Project, ProjectDetail, QualificationStatus, Session, SignInResult,
  TimelineEvent, User, Thread, Message, MessageTemplate, AICall, AICallStats, AgentConfig, Automation, Channel, FlowRunResult,
} from './types';
import {
  agentSchema, automationSchema, replySchema, type AgentInput, type AutomationInput, type ReplyInput,
  businessSchema, leadEditSchema, leadSchema, noteSchema, projectSchema, settingsSchema, signInSchema, taskSchema,
  type BusinessInput, type LeadEditInput, type LeadInput, type ProjectInput, type SettingsInput, type SignInInput,
} from './schemas';
import { STAGES } from './stages';
import * as db from './mock/dataset';
import * as pf from './mock/platform';
import * as act from './mock/activity';
import * as eng from './mock/engagement';
import { seedFlow } from './mock/flow';
import { decideFlow, flowLabel, flowStageOf, startStage } from './flow';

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

/** Stage-by-stage follow-up cycle. Simulated: moving and closing are real in the demo, nothing is sent. */
export interface FlowRepository {
  /** Applies decideFlow to every lead: moves leads whose funnel stage moved on, closes silent ones. */
  run(now?: Date): Promise<FlowRunResult>;
  /** Restarts a closed lead's cycle at its funnel stage. Refused for a lead marked "Not a fit". */
  reopen(id: ID): Promise<Lead>;
}

export interface ThreadQuery { view?: 'all' | 'unread' | 'mine' | 'unassigned'; channel?: Channel | 'all'; search?: string; me?: ID }
/** Simulated messaging: nothing leaves the browser. Outgoing messages are stored with status 'simulated'. */
export interface InboxRepository {
  threads(q?: ThreadQuery): Promise<Thread[]>;
  messages(threadId: ID): Promise<Message[]>;
  /** WhatsApp after the 24-hour window: only approved templates may be sent. */
  send(threadId: ID, input: ReplyInput, author?: string): Promise<Message>;
  markRead(threadId: ID): Promise<Thread>;
  assign(threadId: ID, ownerId: ID | null): Promise<Thread>;
  setStatus(threadId: ID, status: Thread['status']): Promise<Thread>;
  templates(): Promise<MessageTemplate[]>;
}
export interface CallRepository { list(): Promise<AICall[]>; get(id: ID): Promise<AICall | undefined>; stats(): Promise<AICallStats> }
export interface AgentRepository { get(): Promise<AgentConfig>; save(input: AgentInput): Promise<AgentConfig> }
export interface AutomationRepository {
  list(): Promise<Automation[]>;
  get(id: ID): Promise<Automation | undefined>;
  create(): Promise<Automation>;
  save(id: ID, input: AutomationInput): Promise<Automation>;
  /** Refuses to switch on a workflow that would send an unapproved template. */
  setEnabled(id: ID, enabled: boolean): Promise<Automation>;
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
  leads: LeadRepository; projects: ProjectRepository; team: TeamRepository; dashboard: DashboardRepository; sources: SourceRepository;
  inbox: InboxRepository; calls: CallRepository; agent: AgentRepository; automations: AutomationRepository; flow: FlowRepository;
  auth: AuthRepository; businesses: BusinessRepository; platform: PlatformRepository;
}

export class RepositoryError extends Error {
  constructor(message: string, readonly field?: string) { super(message); this.name = 'RepositoryError'; }
}

export function createMockRepositories({ latency = 120 }: { latency?: number } = {}): Repositories {
  const delay = <T,>(value: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), latency));
  const fail = (msg: string, field?: string) => new Promise<never>((_, j) => setTimeout(() => j(new RepositoryError(msg, field)), latency));
  const leads = structuredClone(db.leads);
  const loadedAt = new Date();
  for (const l of leads) l.flow = seedFlow(l, loadedAt);
  const timeline = act.seedTimeline(leads);
  const tasks = structuredClone(act.seedTasks);
  const threads = structuredClone(eng.threads);
  const messages = structuredClone(eng.messages);
  let agent = structuredClone(eng.agentConfig);
  const automations = structuredClone(eng.automations);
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
          flow: startStage('awareness', new Date()),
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

    inbox: {
      threads: (q = {}) => {
        const s = q.search?.trim().toLowerCase();
        const name = (t: Thread) => leads.find((l) => l.id === t.leadId)?.customerName.toLowerCase() ?? '';
        return delay(threads.filter((t) =>
          (!q.view || q.view === 'all' || (q.view === 'unread' && t.unread > 0) || (q.view === 'mine' && t.assigneeId === q.me) || (q.view === 'unassigned' && !t.assigneeId)) &&
          (!q.channel || q.channel === 'all' || t.channel === q.channel) &&
          (!s || name(t).includes(s) || t.preview.toLowerCase().includes(s))).sort((a, b) => b.lastAt.localeCompare(a.lastAt)));
      },
      messages: (id) => delay(messages.filter((x) => x.threadId === id).sort((a, b) => a.at.localeCompare(b.at))),
      send: (id, raw, author = 'Kavya Rao') => {
        const t = threads.find((x) => x.id === id);
        if (!t) return fail('Conversation not found');
        const parsed = replySchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, 'body');
        const tpl = parsed.data.templateId ? eng.templates.find((x) => x.id === parsed.data.templateId) : undefined;
        if (parsed.data.templateId && !tpl) return fail('That template no longer exists', 'body');
        if (tpl && !tpl.approved) return fail(`“${tpl.name}” is waiting for WhatsApp approval and can’t be sent yet.`, 'body');
        const windowClosed = t.channel === 'whatsapp' && (!t.windowEndsAt || t.windowEndsAt < new Date().toISOString());
        if (windowClosed && !tpl) return fail('The 24-hour WhatsApp window has closed. Send an approved template to restart the conversation.', 'body');
        const msg: Message = { id: 'm' + ++seq, threadId: id, at: new Date().toISOString(), direction: 'out', author, body: parsed.data.body || tpl!.body, status: 'simulated', template: tpl?.name };
        messages.push(msg);
        Object.assign(t, { lastAt: msg.at, preview: msg.body, status: 'waiting', unread: 0 });
        return delay(msg);
      },
      markRead: (id) => { const t = threads.find((x) => x.id === id); if (!t) return fail('Conversation not found'); t.unread = 0; return delay(t); },
      assign: (id, ownerId) => { const t = threads.find((x) => x.id === id); if (!t) return fail('Conversation not found'); t.assigneeId = ownerId; return delay(t); },
      setStatus: (id, status) => { const t = threads.find((x) => x.id === id); if (!t) return fail('Conversation not found'); t.status = status; return delay(t); },
      templates: () => delay(eng.templates),
    },
    calls: {
      list: () => delay(eng.aiCalls),
      get: (id) => delay(eng.aiCalls.find((c) => c.id === id)),
      stats: () => delay(eng.aiCallStats),
    },
    agent: {
      get: () => delay(agent),
      save: (raw) => {
        const parsed = agentSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, parsed.error.issues[0].path.join('.'));
        agent = parsed.data; log('Kavya Rao', 'Updated AI agent', agent.name); return delay(agent);
      },
    },
    flow: {
      run: (now = new Date()) => {
        const result: FlowRunResult = { moved: [], closed: [] };
        for (const l of leads) {
          if (!l.flow) continue;
          const d = decideFlow({ stage: l.stage, qualification: l.qualification, flow: l.flow }, now);
          if (!d) continue;
          if (d.kind === 'move') { l.flow = startStage(d.to, now); result.moved.push({ id: l.id, name: l.customerName, to: d.to, reason: d.reason }); }
          else { Object.assign(l.flow, { closedAt: now.toISOString(), closedReason: d.reason }); result.closed.push({ id: l.id, name: l.customerName, reason: d.reason }); }
          const title = d.kind === 'move' ? `Follow-ups: moved to ${flowLabel(d.to)} · ${d.reason}` : `Follow-ups: closed · ${d.reason}`;
          timeline.unshift({ id: 't' + ++seq, leadId: l.id, at: now.toISOString(), kind: 'edit', actor: 'Follow-up cycle', title, meta: { simulated: true } });
        }
        return delay(result);
      },
      reopen: (id) => {
        const l = leads.find((x) => x.id === id);
        if (!l) return fail('Lead not found');
        if (l.qualification === 'not_qualified') return fail(`${l.customerName} is marked “Not a fit”. Requalify first.`);
        if (!l.flow?.closedAt) return fail('This lead’s follow-ups are still running.');
        l.flow = startStage(flowStageOf(l.stage), new Date());
        timeline.unshift({ id: 't' + ++seq, leadId: id, at: new Date().toISOString(), kind: 'edit', actor: 'Kavya Rao', title: `Follow-ups reopened · ${flowLabel(l.flow.stage)} Day 1 next`, meta: { simulated: true } });
        return delay(l);
      },
    },
    automations: {
      list: () => delay(automations),
      get: (id) => delay(automations.find((a) => a.id === id)),
      create: () => {
        const a: Automation = { id: 'a' + ++seq, name: 'Untitled automation', description: '', enabled: false, trigger: 'lead_created', steps: [{ id: 's1', kind: 'wait', hours: 1 }], stats: { enrolled: 0, active: 0, completed: 0, exitedPct: 0 }, updatedAt: new Date().toISOString().slice(0, 10) };
        automations.push(a); return delay(a);
      },
      save: (id, raw) => {
        const a = automations.find((x) => x.id === id);
        if (!a) return fail('Automation not found');
        const parsed = automationSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, parsed.error.issues[0].path.join('.'));
        Object.assign(a, parsed.data, { triggerStage: parsed.data.trigger === 'stage_changed' ? parsed.data.triggerStage : undefined, updatedAt: new Date().toISOString().slice(0, 10) });
        log('Kavya Rao', 'Saved automation', a.name); return delay(a);
      },
      setEnabled: (id, enabled) => {
        const a = automations.find((x) => x.id === id);
        if (!a) return fail('Automation not found');
        if (enabled) {
          const bad = a.steps.find((s) => s.kind === 'whatsapp' && !eng.templates.find((t) => t.id === s.templateId)?.approved);
          if (bad) return fail('A WhatsApp step uses a template that isn’t approved yet. Pick an approved template first.');
        }
        a.enabled = enabled; log('Kavya Rao', enabled ? 'Turned on automation' : 'Paused automation', a.name); return delay(a);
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

function toRequirements(i: { propertyType?: string; budgetMinLakh?: number | '' | undefined; budgetMaxLakh?: number | '' | undefined; notes?: string }) {
  const lakh = (v: number | '' | undefined) => (typeof v === 'number' ? Math.round(v * 1e5) : undefined);
  return { propertyType: i.propertyType || undefined, budgetMin: lakh(i.budgetMinLakh), budgetMax: lakh(i.budgetMaxLakh), notes: i.notes || undefined };
}

export const repositories: Repositories = createMockRepositories();
