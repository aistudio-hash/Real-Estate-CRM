/**
 * Repository interfaces — the only way UI code reaches data.
 * Today: in-memory mock implementations over the demo dataset (with simulated latency).
 * Later: replace `createMockRepositories` with API adapters implementing the same interfaces.
 */
import type {
  AttentionItem, AuditEvent, BusinessDetail, DashboardSummary, Executive, FunnelStage, ID, Integration, Lead,
  LeadSourceStat, LeadTask, OnboardingForm, PlatformSettings, PlatformStats, Project, ProjectDetail, QualificationStatus, Session, SignInResult, MfaEnrollment,
  TimelineEvent, User, Thread, Message, MessageTemplate, AICall, AICallStats, AgentConfig, Automation, Channel, FlowRunResult,
  ProjectWebsite, SiteVisit, VisitStatus, WebsiteTone,
  BusinessSettings, ReportData, ReportRange, SystemHealth, TeamOverview, TeamSettings,
  Flat, FlatDocument,
  CustomerMessages, OpenInvite, ProjectMedia,
} from './types';
import {
  agentSchema, automationSchema, replySchema, type AgentInput, type AutomationInput, type ReplyInput,
  businessSchema, leadEditSchema, leadSchema, noteSchema, projectSchema, qualificationSchema, settingsSchema, signInSchema, taskSchema,
  type BusinessInput, type LeadEditInput, type LeadInput, type ProjectInput, type QualificationInput, type SettingsInput, type SignInInput,
} from './schemas';
import { markTitle, STAGES } from './stages';
import * as db from './mock/dataset';
import * as pf from './mock/platform';
import { seedOnboarding } from './mock/onboarding';
import { businessFrom, fileEnding, setupTasks, type OnboardingAnswers, type OnboardingFile } from '@fms/shared/onboarding';
import * as act from './mock/activity';
import * as eng from './mock/engagement';
import { seedFlow } from './mock/flow';
import { performanceDemo } from './mock/performance';
import { decideFlow, flowLabel, flowStageOf, startStage } from './flow';
import * as web from './mock/website';
import { draftCopy, ALL_SECTIONS } from './website';
import { enquirySchema, visitOutcomeSchema, visitSchema, websiteSchema, type EnquiryInput, type VisitInput, type VisitOutcomeInput, type WebsiteInput } from './schemas';
import { formatINR, todayIST } from '@/lib/format';
import { toRequirements } from '@fms/shared/leads';
import { maskPhone, phoneSearch, toE164 } from '@fms/shared/phone';
import { createApiRepositories } from './api';
import { env } from '@/lib/env';
import * as ws from './mock/workspace';
import { createMockFlats } from './mock/flats';
import { createMockWebsiteDetails } from './mock/websiteDetails';
import { websiteRequestUpdateSchema, type FileKind, type PlatformWebsiteRequest, type ProjectChange, type ProjectFileNote, type ProjectWebsiteInfo, type WebsiteDetails, type WebsiteRequestUpdate } from '@fms/shared/website-details';
import { createMockAmuwaTeam, createMockBilling } from './mock/billing';
import { createMockWork } from './mock/work';
import { createMockBrands, createMockFeatures, createMockRequests } from './mock/control';
import { alertText } from '@fms/shared/alerts';
import { createMockMessaging } from './mock/messaging';
import type { Channel as AccountChannel, ClientMessaging, ConnectionTestInput, EmailConnectInput, TestContactsInput, WhatsappConnectInput } from '@fms/shared/messaging';
import type { AmuwaRequest, Brand, BrandInput, ClientRequest, Feature, FeatureRule, FeatureRuleInput, RequestInput, RequestReplyInput } from '@fms/shared/control';
import type { ProjectUpdate, ProjectUpdateInput, TaskStatus, WorkTask, WorkTaskInput } from '@fms/shared/work';
import type { BillEntry, ChargeInput, ClientAccount, ClientPackage, PaymentInput, PlanInput, RechargeRequest, RechargeRequestInput, RenewInput, TeamMember, TeamMemberInput } from '@fms/shared/billing';
import { RepositoryError } from './errors';
import { LOCKED_TEXT } from './locked';
export { RepositoryError, NotConnectedError } from './errors';
import type { ImportRow } from './importFile';
import { mediaLinkSchema, resaleSchema, type ResaleInput, type ResaleStatus } from './schemas';
import type { FlatBookingInput, FlatPaymentInput, FlatRow } from './schemas';
import { adminInviteSchema, businessSettingsSchema, inviteSchema, teamSettingsSchema, type AdminInviteInput, type BusinessSettingsInput, type InviteInput, type TeamSettingsInput } from './schemas';

const STAGE_ORDER = STAGES.map((s) => s.id);
const stageLabel = (s: FunnelStage) => STAGES.find((x) => x.id === s)!.label;

export interface LeadQuery { search?: string; qualification?: QualificationStatus | 'all'; stage?: FunnelStage; projectId?: ID; ownerId?: ID | 'unassigned' }

export interface LeadRepository {
  list(query?: LeadQuery): Promise<Lead[]>;
  get(id: ID): Promise<Lead | undefined>;
  /** Validates with leadSchema; rejects with field 'phone' when the number matches an existing lead. Pass allowDuplicate to save anyway. */
  create(input: LeadInput, opts?: { allowDuplicate?: boolean }): Promise<Lead>;
  update(id: ID, input: LeadEditInput): Promise<Lead>;
  /** A lead marked "Not a fit" cannot move past Qualifying until it is requalified. */
  moveStage(id: ID, to: FunnelStage, actor?: string): Promise<Lead>;
  /** Marks a lead Qualified or Not a fit (with the reason), or takes the mark back. */
  setQualification(id: ID, input: QualificationInput): Promise<Lead>;
  assign(ids: ID[], ownerId: ID | null, actor?: string): Promise<Lead[]>;
  timeline(id: ID): Promise<TimelineEvent[]>;
  addNote(id: ID, body: string, actor?: string): Promise<TimelineEvent>;
  tasks(id: ID): Promise<LeadTask[]>;
  addTask(id: ID, input: { title: string; due: string }): Promise<LeadTask>;
  toggleTask(taskId: ID): Promise<LeadTask>;
  /** Real-data mode only: the full number, for people allowed to see it (the server checks and records each look). */
  revealPhone?(id: ID): Promise<string>;
  /** Real-data mode only: a salesperson takes a lead nobody has; the first one wins. */
  claim?(id: ID): Promise<Lead>;
  /** Real-data mode only: removes the lead and its history (owner, manager or admin; the server checks and audits). */
  remove?(id: ID): Promise<void>;
  /** Real-data mode only: whether an AI call to this lead is going on right now. */
  callLive?(id: ID): Promise<boolean>;
  /** Real-data mode only: the business's newest AI calls (up to 50). */
  recentAiCalls?(): Promise<LiveAiCall[]>;
  /** Real data only: what the bell shows. */
  /** The demo has to be told who looks; real data knows. */
  notifications?(viewer?: { session: Session | null; businessId: ID | null }): Promise<Notice[]>;
  /** Real data only: WhatsApp and e-mail lines across leads, newest first. */
  inbox?(): Promise<InboxLine[]>;
}
/** `link`: about a request or a recharge, not a lead. */
export interface Notice { id: ID; leadId: ID | null; customerName: string; kind: string; title: string; at: string; link?: string }
export interface InboxLine { id: ID; leadId: ID; customerName: string; channel: 'whatsapp' | 'email'; title: string; body: string | null; at: string; inbound: boolean }
export interface LiveAiCall { id: ID; leadId: ID; customerName: string; status: 'simulated' | 'waiting' | 'placing' | 'placed' | 'completed' | 'no_result' | 'failed';
  createdAt: string; outcome: 'interested' | 'call_back' | 'not_interested' | 'unknown' | null; summary: string | null; durationSec: number | null }
export interface ConnectedSource { id: ID; name: string; secret: string; address: string }
export interface SourceRepository {
  list(): Promise<LeadSourceStat[]>;
  /** Real data only: creates a source's private address; the secret is returned this once and never again. */
  connect?(input: { name: string; projectId?: ID }): Promise<ConnectedSource>;
  /** Real data only: turns a source off; its secret stops working at once. */
  disconnect?(id: ID): Promise<void>;
  /** Real data only (business admin): the Crocodial calling app connection; the token itself is never returned. */
  /** Real data only (admin or manager): rows read from a CSV/Excel file become leads of a connected source. */
  importRows?(sourceId: ID, rows: ImportRow[]): Promise<ImportResult>;
  crocodial?(): Promise<CrocodialStatus>;
  connectCrocodial?(token: string): Promise<void>;
  disconnectCrocodial?(): Promise<void>;
  matchCrocodialStaff?(employeeId: number, profileId: ID | null): Promise<void>;
}
export interface ImportResult { created: number; duplicate: number; invalid: number; invalidRows: number[] }
export interface CrocodialStatus {
  connected: boolean; connectedAt: string | null; lastSyncedAt: string | null; lastError: string | null; syncing: boolean;
  staff: { employeeId: number; name: string; email: string | null; profileId: ID | null }[];
}

/** Stage-by-stage follow-up cycle. Simulated: moving and closing are real in the demo, nothing is sent. */
export interface FlowRepository {
  /** Applies decideFlow to every lead: moves leads whose funnel stage moved on, closes silent ones. */
  run(now?: Date): Promise<FlowRunResult>;
  /** Restarts a closed lead's cycle at its funnel stage. Refused for a lead marked "Not a fit". */
  reopen(id: ID): Promise<Lead>;
  /** Real data only: demo speed (one cycle day = one minute). */
  speed?(): Promise<{ demoSpeed: boolean }>;
  setSpeed?(demoSpeed: boolean): Promise<{ demoSpeed: boolean }>;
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
  // Resale properties: one home, plot or shop sold by its current owner.
  createResale(input: ResaleInput, businessId: ID): Promise<ProjectDetail>;
  updateResale(id: ID, input: ResaleInput): Promise<ProjectDetail>;
  setResaleStatus(id: ID, status: ResaleStatus): Promise<ProjectDetail>;
  /** A Google Drive folder with more photos and videos, next to the uploaded files (websiteDetails). An empty link removes it. */
  media(id: ID): Promise<ProjectMedia>;
  setMediaLink(id: ID, url: string): Promise<void>;
  /** Real data only: the project's website link; empty removes it. */
  setWebsite?(id: ID, url: string): Promise<void>;
}
export interface TeamRepository { list(): Promise<Executive[]> }
export interface DashboardRepository { summary(): Promise<DashboardSummary>; attention(): Promise<AttentionItem[]> }

/** Simulated authentication. Never use in production: no hashing, no server, no tokens. */
export interface AuthRepository {
  signIn(input: SignInInput): Promise<SignInResult>;
  verifyMfa(challengeId: string, code: string): Promise<Session>;
  /** Demo: signs in. Real: removes the lost authenticator and asks for a new one (never signs in by itself). */
  useRecoveryCode(challengeId: string, code: string): Promise<SignInResult>;
  requestPasswordReset(email: string): Promise<void>;
  /** `mfaCode`: real-data mode asks people with an authenticator to confirm with it. */
  resetPassword(token: string, password: string, mfaCode?: string): Promise<void>;
  /** Ends the session where it lives (real: on Supabase's side and in the cookies). */
  signOut(): Promise<void>;
  /** The signed-in person after a page load or in a new tab, or null when there is no usable session. */
  restore(): Promise<Session | null>;
  startEnrollment(): Promise<MfaEnrollment>;
  /** Confirms the authenticator with its first code; returns the session and ten recovery codes to show once. */
  confirmEnrollment(factorId: string, code: string): Promise<{ session: Session; recoveryCodes: string[] }>;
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
  /** Invites of one business that have not gone out, and inviting its admin (again). */
  invites(businessId: ID): Promise<OpenInvite[]>;
  inviteAdmin(businessId: ID, input: AdminInviteInput): Promise<void>;
  /** What the businesses ask of the website team: new pages and changes. */
  websiteRequests(): Promise<PlatformWebsiteRequest[]>;
  setWebsiteRequest(id: ID, input: WebsiteRequestUpdate): Promise<void>;
  integrations(): Promise<Integration[]>;
  settings(): Promise<PlatformSettings>;
  saveSettings(input: SettingsInput): Promise<PlatformSettings>;
  /** Adds a person to a client's team, up to that client's user limit. */
  addUser(businessId: ID, input: InviteInput): Promise<User>;
}

// ── Billing: what each client owes Amuwa, and Amuwa's own team (rules in @fms/shared/billing) ──
export interface BillingRepository {
  /** One line per client with a package: its limits, what is used and what is due. */
  accounts(): Promise<ClientAccount[]>;
  /** A client's charges and payments, newest first. */
  entries(businessId: ID): Promise<BillEntry[]>;
  savePlan(businessId: ID, input: PlanInput): Promise<void>;
  /** A recharge is ready to use at once. `requestId`: it answers what the client asked for. */
  addCharge(businessId: ID, input: ChargeInput, requestId?: ID): Promise<void>;
  /** What clients asked for, newest first. */
  requests(): Promise<RechargeRequest[]>;
  decline(requestId: ID, reason: string): Promise<void>;
  /** Starts the next period (or the first one): the counts begin again and the fee is billed. It does not restore stopped access. */
  renew(businessId: ID, input: RenewInput): Promise<void>;
  addPayment(businessId: ID, input: PaymentInput): Promise<void>;
  changeDue(entryId: ID, due: string): Promise<void>;
  /** Takes back a mistake; the entry stays visible with the reason. */
  cancel(entryId: ID, reason: string): Promise<void>;
}
/** Amuwa's own tasks and project updates (rules in @fms/shared/work). Clients never see these. */
export interface WorkRepository {
  /** Whom a task can be given to. Not the team page's list: project people read this one too, without addresses. */
  people(): Promise<TeamMember[]>;
  tasks(): Promise<WorkTask[]>;
  /** Adds a task, or changes the one with this id. */
  saveTask(input: WorkTaskInput, id?: ID): Promise<void>;
  setStatus(id: ID, status: TaskStatus): Promise<void>;
  addNote(id: ID, text: string): Promise<void>;
  /** Newest first. */
  updates(): Promise<ProjectUpdate[]>;
  postUpdate(input: ProjectUpdateInput): Promise<void>;
}
/** Which client has which feature (rules in @fms/shared/control). */
export interface FeatureRepository { list(): Promise<FeatureRule[]>; set(feature: Feature, input: FeatureRuleInput): Promise<void> }
/** What clients ask for. `all` and `reply` are Amuwa's side; the rest is the client's own and never shows a task. */
export interface RequestRepository {
  all(): Promise<AmuwaRequest[]>;
  /** Accepting makes a task. A price waits for the client's yes first. */
  reply(id: ID, input: RequestReplyInput): Promise<void>;
  mine(businessId: ID): Promise<ClientRequest[]>;
  ask(businessId: ID, input: RequestInput): Promise<void>;
  /** The client's answer to the price. A yes makes the task and puts the price on the bill. */
  decide(businessId: ID, id: ID, yes: boolean): Promise<void>;
}
export interface BrandRepository {
  get(businessId: ID): Promise<Brand | null>;
  /** For the sign-in page, before anyone is known. */
  byLink(link: string): Promise<Brand | null>;
  save(businessId: ID, input: BrandInput): Promise<void>;
}
/** A client's own package: what is left, until when, and asking for more. */
export interface ClientPackageRepository {
  /** Null: Amuwa has not started a package for this client. */
  get(businessId: ID): Promise<ClientPackage | null>;
  ask(businessId: ID, input: RechargeRequestInput): Promise<void>;
}
export interface AmuwaTeamRepository {
  list(): Promise<TeamMember[]>;
  add(input: TeamMemberInput): Promise<TeamMember>;
  update(id: ID, change: Partial<Pick<TeamMember, 'access' | 'clientIds'>> & { status?: 'active' | 'disabled' }): Promise<TeamMember>;
}

/** The client onboarding form at /client-onboarding (open, save, upload: no sign-in) and the Super Admin's view of every form. */
export interface OnboardingRepository {
  open(code: string): Promise<{ result: 'ok'; sent: boolean; answers: OnboardingAnswers } | { result: 'closed' } | { result: 'unknown' }>;
  /** Without a code this starts a new form. Refused with code CLOSED once approved, NOT_FOUND once removed. */
  save(input: { code?: string; answers: OnboardingAnswers; send?: boolean }): Promise<{ code: string; sent: boolean }>;
  upload(code: string, file: File): Promise<OnboardingFile>;
  list(): Promise<OnboardingForm[]>;
  /** Links to the files of one form, by file id. */
  files(id: ID): Promise<Record<string, string>>;
  /** `leadId`: who sets up this client. They get the client and its set-up tasks. */
  approve(id: ID, plan: BusinessInput['plan'], leadId?: ID): Promise<{ businessId: ID }>;
  remove(id: ID): Promise<void>;
}

// ── Flats: availability, holds and bookings of a builder project ──
export interface FlatRepository {
  list(projectId: ID): Promise<Flat[]>;
  /** Adds new flats and updates the ones already there; all rows or none. */
  importList(projectId: ID, rows: FlatRow[]): Promise<{ added: number; updated: number }>;
  remove(flatId: ID): Promise<void>;
  hold(flatId: ID, leadId: ID): Promise<void>;
  release(flatId: ID): Promise<void>;
  /** Moves the lead to Booked. Refused when the flat was sold or held for someone else in the meantime. */
  book(flatId: ID, input: FlatBookingInput): Promise<void>;
  cancel(bookingId: ID, reason: string): Promise<void>;
  recordPayment(bookingId: ID, input: FlatPaymentInput): Promise<void>;
  removePayment(paymentId: ID): Promise<void>;
  setDocument(bookingId: ID, document: FlatDocument, received: boolean): Promise<void>;
  /** `all`: the building reached this stage, so every live booking of the project gets the date. */
  setDue(instalmentId: ID, dueOn: string, all: boolean): Promise<void>;
}

// ── What a project's website needs: details, photos and papers. Nothing is published or sent from here ──
export interface WebsiteDetailsRepository {
  get(projectId: ID): Promise<ProjectWebsiteInfo>;
  save(projectId: ID, details: WebsiteDetails): Promise<void>;
  addFile(projectId: ID, kind: FileKind, file: File): Promise<void>;
  setFile(fileId: ID, note: ProjectFileNote): Promise<void>;
  removeFile(fileId: ID): Promise<void>;
  /** Asks the website team for the page; once per project, when nothing is missing. */
  send(projectId: ID): Promise<void>;
  /** Corrects the project. After `send`, the website team gets what changed as a request. */
  change(projectId: ID, input: ProjectChange): Promise<void>;
}

// ── Sprint 7: website studio, public site, site visits (simulated) ──
export interface WebsiteRepository {
  get(projectId: ID): Promise<ProjectWebsite | null>;
  /** Simulated AI draft: copy from the project record, every section on, status draft. */
  generate(projectId: ID, tone: WebsiteTone): Promise<ProjectWebsite>;
  save(projectId: ID, input: WebsiteInput): Promise<ProjectWebsite>;
  publish(projectId: ID): Promise<ProjectWebsite>;
}
export interface SiteVisitRepository {
  list(): Promise<SiteVisit[]>;
  /** Refused for a lead marked "Not a fit" or one that already has a visit coming up; moves the lead to Site visit. */
  schedule(input: VisitInput, bookedVia?: SiteVisit['bookedVia']): Promise<SiteVisit>;
  setStatus(id: ID, status: Extract<VisitStatus, 'confirmed' | 'no_show' | 'cancelled'>): Promise<SiteVisit>;
  recordOutcome(id: ID, input: VisitOutcomeInput): Promise<SiteVisit>;
}
/** The public property site: an enquiry becomes a lead (source "3D website") and, if asked, a site visit. */
export interface PublicSiteRepository { enquire(projectId: ID, input: EnquiryInput): Promise<{ lead: Lead; visit?: SiteVisit }> }

// ── Sprint 8: analytics, team, system health, business settings ──
export interface ReportRepository {
  get(range: ReportRange): Promise<ReportData>;
  /** Real data only: staff calls from Crocodial for today, 7 or 30 days (empty until Crocodial is connected). */
  calls?(days: 1 | 7 | 30): Promise<StaffCallRow[]>;
  /** Performance page: per person, how they worked their leads, and the leads clearly neglected. */
  performance?(days: 1 | 7 | 30): Promise<PerformanceReport>;
}
export interface StaffCallRow {
  employeeId: number; name: string; matched: boolean; calls: number; connected: number; talkSeconds: number; leadsCalled: number; notCalled: number | null;
}
// ── Performance page (docs/designs/sales_performance.md) ──
export interface PerformanceRow {
  profileId: ID; name: string; role: Executive['role'];
  newLeads: number; openLeads: number; followedUp: number; connected: number; attempts: number; notes: number;
  movedForward: number; visits: number; aiVisits: number; bookings: number;
}
export interface UnmatchedStaffRow { employeeId: number; name: string; calls: number; connected: number }
export interface AttentionLead {
  leadId: ID; customerName: string; ownerId: ID; ownerName: string; stage: FunnelStage; daysUntouched: number;
  reason: 'new_not_contacted' | 'untouched';
}
export interface PerformanceReport { rows: PerformanceRow[]; unmatched: UnmatchedStaffRow[]; attention: AttentionLead[] }
/** The signed-in business's own workspace. Simulated: invites send no e-mail, health checks reach no service. */
export interface WorkspaceRepository {
  team(): Promise<TeamOverview>;
  saveTeamSettings(input: TeamSettingsInput): Promise<TeamSettings>;
  invite(input: InviteInput): Promise<User>;
  cancelInvite(id: ID): Promise<void>;
  /** Turns a person off (their leads go to `leadsTo`; empty = nobody yet) or on again. Answers how many leads moved. */
  setMemberActive(id: ID, active: boolean, leadsTo: ID): Promise<{ moved: number }>;
  customerMessages(): Promise<CustomerMessages>;
  /** On: real messages to new leads (Super Admin only). Off: nothing goes out. */
  setRealMessages(on: boolean): Promise<void>;
  health(): Promise<SystemHealth>;
  settings(): Promise<BusinessSettings>;
  saveSettings(input: BusinessSettingsInput): Promise<BusinessSettings>;
  /** AI calling step 1: the voice agent provider picked for phase 5 ('' = none yet). */
  callingProvider(): Promise<CallingProvider>;
  saveCallingProvider(provider: CallingProvider): Promise<CallingProvider>;
  /** AI calling step 2: the saved account for the picked provider (null = not connected). The key itself is never returned. */
  callingConnection(): Promise<CallingConnection | null>;
  connectCalling(input: CallingConnectionInput): Promise<void>;
  disconnectCalling(): Promise<void>;
}
/** 'bolna', 'retell' or 'vapi' for the providers with a card; any other provider is saved by its name ('' = none yet). */
export type CallingProvider = string;
export interface CallingConnection { phone: string; keyHint: string; apiUrl: string; connectedAt: string }
export interface CallingConnectionInput { key: string; phone: string; apiUrl: string }

/** A client's WhatsApp and e-mail accounts, for Amuwa. `replyPath`: the address for replies, answered once when it is made. */
export interface MessagingRepository {
  get(businessId: ID): Promise<ClientMessaging>;
  connectWhatsapp(businessId: ID, input: WhatsappConnectInput): Promise<{ replyPath: string | null }>;
  newReplyAddress(businessId: ID): Promise<{ replyPath: string }>;
  connectEmail(businessId: ID, input: EmailConnectInput): Promise<void>;
  disconnect(businessId: ID, channel: AccountChannel): Promise<void>;
  saveTestContacts(businessId: ID, input: TestContactsInput): Promise<void>;
  sendTest(businessId: ID, input: ConnectionTestInput): Promise<void>;
}

export interface Repositories {
  flats: FlatRepository; websiteDetails: WebsiteDetailsRepository; reports: ReportRepository; workspace: WorkspaceRepository;
  websites: WebsiteRepository; siteVisits: SiteVisitRepository; publicSite: PublicSiteRepository;
  leads: LeadRepository; projects: ProjectRepository; team: TeamRepository; dashboard: DashboardRepository; sources: SourceRepository;
  inbox: InboxRepository; calls: CallRepository; agent: AgentRepository; automations: AutomationRepository; flow: FlowRepository;
  auth: AuthRepository; businesses: BusinessRepository; platform: PlatformRepository;
  onboarding: OnboardingRepository;
  billing: BillingRepository; clientPackage: ClientPackageRepository; amuwaTeam: AmuwaTeamRepository; work: WorkRepository;
  features: FeatureRepository; requests: RequestRepository; brands: BrandRepository; messaging: MessagingRepository;
}


const DEMO_TODAY = new Date('2026-12-11T18:00:00+05:30');

const TITLE_TAKEN = 'You already have a property with this title. Change it a little';
/** What the resale form holds, in the shape of a project with one home. */
const resaleFields = (i: ResaleInput, available: boolean) => ({
  kind: 'resale' as const, name: i.name, locality: i.locality, city: i.city, pincode: i.pincode, possession: '', reraId: '', developerNote: '', amenities: [], towers: [],
  configurations: [i.configuration], carpetSqft: [i.areaSqft, i.areaSqft] as [number, number], startingPrice: Math.round(i.priceLakh * 1e5),
  unitTypes: [{ id: 'home', configuration: i.configuration, carpetSqft: i.areaSqft, price: Math.round(i.priceLakh * 1e5), total: 1, available: available ? 1 : 0 }],
  resale: { building: i.building, floor: i.floor, condition: i.condition, owner: { name: i.ownerName, phone: toE164(i.ownerPhone) ?? i.ownerPhone, note: i.ownerNote } },
});

export function createMockRepositories({ latency = 120 }: { latency?: number } = {}): Repositories {
  const delay = <T,>(value: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), latency));
  const fail = (msg: string, field?: string) => new Promise<never>((_, j) => setTimeout(() => j(new RepositoryError(msg, field)), latency));
  const leads = structuredClone(db.leads);
  const loadedAt = new Date();
  for (const l of leads) l.flow = seedFlow(l, loadedAt);
  let forms = seedOnboarding();
  const timeline = act.seedTimeline(leads);
  const tasks = structuredClone(act.seedTasks);
  const threads = structuredClone(eng.threads);
  const messages = structuredClone(eng.messages);
  let agent = structuredClone(eng.agentConfig);
  const automations = structuredClone(eng.automations);
  const businesses = structuredClone(pf.businessDetails);
  const projectsDetailed = structuredClone(pf.projectDetails).map((p) => ({ ...p }));
  const titleTaken = (name: string, except?: ID) => projectsDetailed.some((p) => p.id !== except && p.name.toLowerCase() === name.toLowerCase());
  const audit = [...pf.auditEvents];
  let settings = { ...pf.platformSettings };
  // The pending person is named in the challenge itself, so a page that reloads between the password and the code does not lose it.
  const pending = (challengeId: string) => people.find((u) => `ch-${u.id}` === challengeId);
  const usedRecovery = new Set<string>();
  const mediaLinks: Record<ID, string> = {};
  let seq = 100;
  const log = (actor: string, action: string, target: string, severity: AuditEvent['severity'] = 'info') =>
    audit.unshift({ id: 'ev' + ++seq, at: 'Just now', actor, action, target, severity });
  const people = structuredClone(pf.users);
  const ownLog = (action: string, target: string, severity?: AuditEvent['severity']) => log('Platform Owner', action, target, severity);
  const billing = createMockBilling({ businesses, delay, fail, log: ownLog, usersOf: (b) => (b.id === 'b1' ? members.filter((m) => m.status !== 'disabled').length : b.users) });
  const amuwaTeam = createMockAmuwaTeam({ businesses, delay, fail, log: ownLog });
  const work = createMockWork({ businesses, delay, fail, log: ownLog, canTake: amuwaTeam.canTake, people: amuwaTeam.repository.list });
  const messaging = createMockMessaging({ businesses, delay, fail, log: ownLog, live: () => realMessages });
  const requests = createMockRequests({ businesses, delay, fail, log: ownLog, canTake: amuwaTeam.canTake, addTask: work.add, taskStatus: work.statusOf, assigneeOf: work.assigneeOf, addCharge: billing.repository.addCharge });
  const websites = structuredClone(web.websites);
  const visits = web.seedVisits(loadedAt);
  const members = pf.users.filter((u) => u.businessId === 'b1').map((u) => ({ ...u }));
  let teamSettings = { ...ws.teamSettings };
  let bizSettings = { ...ws.businessSettings };
  let callingProvider: CallingProvider = '';
  let callingConnection: CallingConnection | null = null;
  let realMessages = false; // demo: only the switch moves, nothing is ever sent
  const invites = new Map<ID, OpenInvite[]>();
  const websiteDetails = createMockWebsiteDetails(delay, fail, projectsDetailed);
  const alertsFor = (s?: Session | null): Notice[] => {
    const access = s?.role === 'super_admin' ? s.access ?? 'full' : null, member = s ? amuwaTeam.member(s.email)?.id : undefined, own = s?.role === 'business_admin' ? s.businessId : null;
    return [...requests.alerts(access, member, own), ...billing.alerts(access, own)].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)
      .map((a) => { const t = alertText(a); return { id: a.id, leadId: null, customerName: t.from, kind: a.what, title: t.text, at: a.at, link: t.link }; });
  };
  const toSession = (u: User): Session => ({ userId: u.id, name: u.name, email: u.email, role: u.role, businessId: u.businessId, issuedAt: new Date().toISOString(), simulated: true,
    ...(u.role === 'super_admin' && (({ access = 'full', clientIds = [] }: Partial<TeamMember> = {}) => ({ access, clientIds: [...clientIds] }))(amuwaTeam.member(u.email))) });

  const r: Repositories = {
    reports: {
      get: (range) => delay(ws.report(range)),
      // shortcut: counted at the demo history's fixed "today" (11 Dec 2026, see mock/activity.ts) with the seed visits, so
      // edits made in the demo don't show here; build from live demo state if the demo's dates ever move.
      performance: (days) => delay(performanceDemo({ days, now: DEMO_TODAY, leads, timeline, visits: web.seedVisits(DEMO_TODAY), people: db.executives })),
    },

    workspace: {
      team: () => {
        const openLeads: Record<ID, number> = {};
        for (const l of leads) if (l.ownerId && l.stage !== 'booking' && !l.flow?.closedAt) openLeads[l.ownerId] = (openLeads[l.ownerId] ?? 0) + 1;
        return delay({ members, settings: teamSettings, openLeads, places: billing.limitOf('b1') });
      },
      saveTeamSettings: (raw) => {
        const parsed = teamSettingsSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        teamSettings = parsed.data; log('Kavya Rao', 'Changed lead assignment', parsed.data.rule.replace('_', ' '));
        return delay(teamSettings);
      },
      invite: (raw) => {
        const parsed = inviteSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        const i = parsed.data;
        if (members.some((m) => m.email.toLowerCase() === i.email.toLowerCase())) return fail('This person is already on the team', 'email');
        const u: User = { id: 'u' + ++seq, name: i.name, email: i.email, role: i.role, businessId: 'b1', status: 'invited', mfaEnabled: false, lastActive: '—' };
        if (members.filter((m) => m.status !== 'disabled').length >= billing.limitOf('b1')) return fail(`All ${billing.limitOf('b1')} places are in use. Turn someone off first, or ask Amuwa for more`, 'email');
        members.push(u); log('Kavya Rao', 'Invited team member', i.email);
        return delay(u);
      },
      cancelInvite: (id) => {
        const at = members.findIndex((m) => m.id === id && m.status.startsWith('invite'));
        if (at < 0) return fail('This invite has gone out already');
        members.splice(at, 1);
        return delay(undefined);
      },
      setMemberActive: (id, active, leadsTo) => {
        const m = members.find((x) => x.id === id), to = members.find((x) => x.id === leadsTo);
        if (!m) return fail('Person not found');
        if (active && members.filter((x) => x.status !== 'disabled').length >= billing.limitOf('b1')) return fail(`All ${billing.limitOf('b1')} places are in use. Turn someone off first, or ask Amuwa for more`);
        // The demo's lead owners are a separate list, matched by name.
        const owner = (u?: User) => db.executives.find((e) => e.name === u?.name)?.id, mine = active ? [] : leads.filter((l) => l.ownerId && l.ownerId === owner(m));
        for (const l of mine) l.ownerId = owner(to) ?? null;
        m.status = active ? 'active' : 'disabled';
        log('Kavya Rao', active ? 'Turned on team member' : 'Turned off team member', m.name, 'warning');
        return delay({ moved: mine.length });
      },
      customerMessages: async () => { const m = await messaging.get('b1'); return { mode: m.mode, testNumbers: m.testNumbers, whatsapp: m.whatsapp?.phoneNumberId ?? null, email: m.email?.from ?? null }; },
      setRealMessages: (on) => { realMessages = on; return delay(undefined); },
      health: () => delay(ws.systemHealth),
      settings: () => delay(bizSettings),
      saveSettings: (raw) => {
        const parsed = businessSettingsSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        bizSettings = parsed.data; log('Kavya Rao', 'Updated business settings', bizSettings.displayName);
        return delay(bizSettings);
      },
      callingProvider: () => delay(callingProvider),
      saveCallingProvider: (p) => { if (p !== callingProvider) callingConnection = null; callingProvider = p; return delay(p); },
      callingConnection: () => delay(callingConnection),
      connectCalling: (i) => {
        const phone = i.phone.replace(/[\s()-]/g, '');
        if (!callingProvider) return fail('Pick a provider first');
        if (i.key.trim().length < 8 || /\s/.test(i.key.trim())) return fail('Paste the API key from your provider’s dashboard', 'key');
        if (!/^\+[1-9]\d{7,14}$/.test(phone)) return fail('Enter the number with its country code, like +919876543210', 'phone');
        if (i.apiUrl && !/^https:\/\/\S{4,}$/.test(i.apiUrl)) return fail('The API address must start with https://', 'apiUrl');
        callingConnection = { phone, keyHint: i.key.trim().slice(-4), apiUrl: i.apiUrl, connectedAt: new Date().toISOString() };
        log('Kavya Rao', 'Connected the AI calling account', callingProvider, 'warning');
        return delay(undefined);
      },
      disconnectCalling: () => { callingConnection = null; return delay(undefined); },
    },

    websites: {
      get: (projectId) => delay(websites.find((w) => w.projectId === projectId) ?? null),
      generate: (projectId, tone) => {
        const p = projectsDetailed.find((x) => x.id === projectId);
        if (!p) return fail('Project not found');
        const prev = websites.find((w) => w.projectId === projectId);
        const w: ProjectWebsite = { projectId, status: prev?.status === 'published' ? 'published' : 'draft', tone, ...draftCopy(p, tone), sections: [...ALL_SECTIONS], languages: prev?.languages ?? ['English', 'Hindi'], updatedAt: new Date().toISOString(), visits30d: prev?.visits30d ?? 0, enquiries30d: prev?.enquiries30d ?? 0 };
        websites.splice(0, websites.length, ...websites.filter((x) => x.projectId !== projectId), w);
        if (p.websiteStatus !== 'published') p.websiteStatus = 'draft';
        return delay(w);
      },
      save: (projectId, raw) => {
        const w = websites.find((x) => x.projectId === projectId);
        if (!w) return fail('Generate a draft first');
        const parsed = websiteSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        Object.assign(w, parsed.data, { updatedAt: new Date().toISOString() });
        return delay(w);
      },
      publish: (projectId) => {
        const w = websites.find((x) => x.projectId === projectId);
        const p = projectsDetailed.find((x) => x.id === projectId);
        if (!w || !p) return fail('Generate a draft first');
        w.status = 'published'; p.websiteStatus = 'published'; w.updatedAt = new Date().toISOString();
        log('Kavya Rao', 'Published website', p.name);
        return delay(w);
      },
    },

    siteVisits: {
      list: () => delay(visits),
      schedule: async (raw, bookedVia = 'Executive') => {
        const parsed = visitSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        const i = parsed.data;
        const l = leads.find((x) => x.id === i.leadId);
        if (!l) return fail('Lead not found', 'leadId');
        if (l.qualification === 'not_qualified') return fail(`${l.customerName} is marked “Not a fit”. Requalify before booking a visit.`, 'leadId');
        if (i.date < todayIST()) return fail('Pick today or a later date', 'date');
        const open = visits.find((v) => v.leadId === i.leadId && (v.status === 'scheduled' || v.status === 'confirmed') && v.at >= new Date().toISOString());
        if (open) return fail(`${l.customerName} already has a visit booked. Change that one instead.`, 'leadId');
        const at = new Date(`${i.date}T${i.time}:00+05:30`).toISOString();
        // Same rule as the database: at most 2 open visits per project in one clock hour (India time).
        const istHour = (iso: string) => new Date(Date.parse(iso) + 5.5 * 36e5).toISOString().slice(0, 13);
        if (visits.filter((v) => v.projectId === i.projectId && (v.status === 'scheduled' || v.status === 'confirmed') && istHour(v.at) === istHour(at)).length >= 2)
          return fail('That hour already has 2 visits. Pick another time.', 'time');
        const place = projectsDetailed.find((p) => p.id === i.projectId);
        if (place?.kind === 'resale' && place.status !== 'selling') return fail('This property is sold or on hold. Pick another one.', 'projectId');
        // Same rule as the database: one person is not at two projects within the hour, unless the team says so.
        const host = i.ownerId || l.ownerId;
        const clash = host ? visits.find((v) => v.ownerId === host && v.projectId !== i.projectId && (v.status === 'scheduled' || v.status === 'confirmed') && Math.abs(Date.parse(v.at) - Date.parse(at)) < 36e5) : undefined;
        if (clash && !i.anyway) return Promise.reject(new RepositoryError(`${db.executives.find((e) => e.id === host)?.name ?? 'This person'} already has a visit at ${projectsDetailed.find((p) => p.id === clash.projectId)?.name ?? 'another project'} then`, undefined, 'HOST_BUSY'));
        const v: SiteVisit = { id: 'v' + ++seq, leadId: l.id, projectId: i.projectId, at, ownerId: i.ownerId || l.ownerId, status: 'scheduled', bookedVia };
        visits.push(v);
        timeline.unshift({ id: 't' + ++seq, leadId: l.id, at: new Date().toISOString(), kind: 'site_visit', actor: bookedVia === '3D website' ? l.customerName : 'Kavya Rao', title: `Site visit booked for ${i.date} at ${i.time}`, meta: { simulated: true } });
        if (STAGE_ORDER.indexOf(l.stage) < STAGE_ORDER.indexOf('site_visit')) await r.leads.moveStage(l.id, 'site_visit');
        return delay(v);
      },
      setStatus: (id, status) => {
        const v = visits.find((x) => x.id === id);
        if (!v) return fail('Visit not found');
        if (v.status === 'completed' || v.status === 'cancelled') return fail('This visit is already closed');
        v.status = status;
        timeline.unshift({ id: 't' + ++seq, leadId: v.leadId, at: new Date().toISOString(), kind: 'site_visit', actor: 'Kavya Rao', title: { confirmed: 'Site visit confirmed', no_show: 'Did not come for the site visit', cancelled: 'Site visit cancelled' }[status] });
        return delay(v);
      },
      recordOutcome: (id, raw) => {
        const v = visits.find((x) => x.id === id);
        if (!v) return fail('Visit not found');
        if (v.status === 'cancelled') return fail('This visit was cancelled');
        const parsed = visitOutcomeSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        v.status = 'completed'; v.outcome = parsed.data;
        const l = leads.find((x) => x.id === v.leadId);
        if (l) { l.nextStep = parsed.data.nextStep; l.lastActivity = 'Visited · just now'; }
        timeline.unshift({ id: 't' + ++seq, leadId: v.leadId, at: new Date().toISOString(), kind: 'site_visit', actor: 'Kavya Rao', title: `Visited: ${parsed.data.interest} interest`, body: parsed.data.note, meta: { outcome: parsed.data.nextStep } });
        return delay(v);
      },
    },

    publicSite: {
      enquire: async (projectId, raw) => {
        const parsed = enquirySchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        const i = parsed.data;
        const p = projectsDetailed.find((x) => x.id === projectId);
        if (!p) return fail('Project not found');
        const unit = p.unitTypes.find((u) => u.configuration === i.configuration);
        // A repeat enquiry is still worth a lead record; the team merges duplicates from Customer 360°.
        const lead = await r.leads.create({ customerName: i.name, phone: i.phone, email: '', language: 'English', projectId, source: '3D website', ownerId: '', propertyType: i.configuration, budgetMinLakh: '', budgetMaxLakh: '', notes: unit ? `Enquired from the website · ${i.configuration} from ${formatINR(unit.price)}` : 'Enquired from the website' }, { allowDuplicate: true });
        const own = leads.find((x) => x.id === lead.id)!;
        own.lastActivity = 'Website enquiry · just now';
        const created = timeline.find((t) => t.leadId === lead.id && t.kind === 'created');
        if (created) Object.assign(created, { actor: i.name, title: `Enquiry from the ${p.name} website` });
        const visit = i.wantsVisit && i.visitDate && i.visitTime ? await r.siteVisits.schedule({ leadId: lead.id, projectId, date: i.visitDate, time: i.visitTime }, '3D website') : undefined;
        const w = websites.find((x) => x.projectId === projectId);
        if (w) w.enquiries30d += 1;
        return { lead, visit };
      },
    },

    leads: {
      list: (q = {}) => {
        const s = q.search?.trim().toLowerCase();
        const phone = phoneSearch(s ?? '');
        return delay(leads.filter((l) =>
          (!s || (phone ? ('whole' in phone ? phone.whole.includes(l.phoneMasked) : l.phoneMasked.includes(phone.part)) : l.customerName.toLowerCase().includes(s))) &&
          (!q.qualification || q.qualification === 'all' || l.qualification === q.qualification) &&
          (!q.stage || l.stage === q.stage) && (!q.projectId || l.projectId === q.projectId) &&
          (!q.ownerId || (q.ownerId === 'unassigned' ? l.ownerId === null : l.ownerId === q.ownerId))));
      },
      get: (id) => delay(leads.find((l) => l.id === id)),
      create: (raw, opts = {}) => {
        const parsed = leadSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        const i = parsed.data;
        const masked = maskPhone(toE164(i.phone) ?? i.phone);
        const dup = leads.find((l) => l.phoneMasked === masked);
        if (dup && !opts.allowDuplicate) return fail(`This number may belong to ${dup.customerName}.`, 'phone');
        const lead: Lead = {
          id: 'L' + ++seq, customerName: i.customerName, phoneMasked: masked, email: i.email || undefined,
          language: i.language || null, projectId: i.projectId, source: i.source, stage: 'acquisition', qualification: 'new',
          automation: 'not_enrolled', communication: 'none', ownerId: i.ownerId || null, score: 40,
          requirements: toRequirements(i), lastActivity: 'Added manually · just now', nextStep: 'First contact', createdAt: todayIST(),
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
        Object.assign(l, { customerName: i.customerName, email: i.email || undefined, language: i.language || null, projectId: i.projectId, source: i.source, ownerId: i.ownerId || null, requirements: { ...l.requirements, ...toRequirements(i) } });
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
      setQualification: (id, raw) => {
        const parsed = qualificationSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0]));
        const { value } = parsed.data;
        const l = leads.find((x) => x.id === id);
        if (!l) return fail('Lead not found');
        if (l.qualification === value) return delay(l);
        const reason = (value === 'not_qualified' && parsed.data.reason) || undefined;
        l.qualification = value; l.lastActivity = `${markTitle(value)} · just now`;
        if (reason) l.requirements.closeReason = reason; else delete l.requirements.closeReason;
        timeline.unshift({ id: 't' + ++seq, leadId: id, at: new Date().toISOString(), kind: 'edit', actor: 'Kavya Rao', title: markTitle(value), body: reason });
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
      // What the bell shows, newest first: requests and recharges, and in the sample client's workspace also new leads, AI calls, visits and what customers wrote.
      notifications: (v) => delay([...alertsFor(v?.session), ...(v && v.businessId !== 'b1' ? [] : timeline.filter((e) => ['created', 'ai_call', 'site_visit'].includes(e.kind) || (e.kind === 'whatsapp' && e.actor !== 'Automation'))
        .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12)
        .flatMap((e) => { const l = leads.find((x) => x.id === e.leadId); return l ? [{ id: e.id, leadId: l.id, customerName: l.customerName, kind: e.kind, title: e.title, at: e.at }] : []; }))].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))),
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
          id: 'p' + ++seq, businessId, name: input.name, locality: input.locality, city: input.city, pincode: input.pincode,
          configurations: [...new Set(units.map((u) => u.configuration))], carpetSqft: [Math.min(...units.map((u) => u.carpetSqft)), Math.max(...units.map((u) => u.carpetSqft))],
          startingPrice: Math.min(...units.map((u) => u.price)), possession: input.possession, websiteStatus: 'draft',
          status: input.status, reraId: input.reraId, developerNote: '', amenities: [], towers: [], unitTypes: units,
          leads: 0, siteVisits: 0, bookings: 0, hue: (seq * 47) % 360,
        };
        projectsDetailed.unshift(p); log('Kavya Rao', 'Created project', p.name);
        return delay(p);
      },
      createResale: (raw, businessId) => {
        const parsed = resaleSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        if (titleTaken(parsed.data.name)) return fail(TITLE_TAKEN, 'name');
        const p: ProjectDetail = { id: 'p' + ++seq, businessId, ...resaleFields(parsed.data, true), websiteStatus: 'draft', status: 'selling', leads: 0, siteVisits: 0, bookings: 0, hue: (seq * 47) % 360 };
        projectsDetailed.unshift(p); log('Kavya Rao', 'Added resale property', p.name);
        return delay(p);
      },
      updateResale: (id, raw) => {
        const p = projectsDetailed.find((x) => x.id === id && x.kind === 'resale');
        if (!p) return fail('Property not found');
        const parsed = resaleSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        if (titleTaken(parsed.data.name, id)) return fail(TITLE_TAKEN, 'name');
        Object.assign(p, resaleFields(parsed.data, p.status !== 'sold_out')); log('Kavya Rao', 'Changed resale property', p.name);
        return delay(p);
      },
      setResaleStatus: (id, status) => {
        const p = projectsDetailed.find((x) => x.id === id && x.kind === 'resale');
        if (!p) return fail('Property not found');
        p.status = status; p.unitTypes = p.unitTypes.map((u) => ({ ...u, available: status === 'sold_out' ? 0 : 1 }));
        log('Kavya Rao', status === 'sold_out' ? 'Marked resale property as sold' : status === 'paused' ? 'Put resale property on hold' : 'Put resale property up for sale', p.name);
        return delay(p);
      },
      media: (id) => delay({ link: mediaLinks[id] || null }),
      setMediaLink: (id, url) => {
        const parsed = mediaLinkSchema.safeParse(url);
        if (!parsed.success) return fail(parsed.error.issues[0].message, 'url');
        mediaLinks[id] = parsed.data; return delay(undefined);
      },
    },
    websiteDetails,
    flats: createMockFlats({
      leads, projects: projectsDetailed, delay, fail, now: loadedAt, nextId: () => String(++seq),
      moveStage: (id, to) => r.leads.moveStage(id, to),
      addLine: (leadId, title) => { timeline.unshift({ id: 't' + ++seq, leadId, at: new Date().toISOString(), kind: 'edit', actor: 'Kavya Rao', title }); },
    }),
    team: { list: () => delay(db.executives) },
    dashboard: { summary: () => delay(db.dashboardSummary), attention: () => delay(db.attention.map((a) => ({ ...a, customerName: leads.find((l) => l.id === a.leadId)?.customerName }))) },

    auth: {
      signIn: (raw) => {
        const parsed = signInSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message);
        const u = people.find((x) => x.email.toLowerCase() === parsed.data.email.toLowerCase());
        if (!u || parsed.data.password !== pf.DEMO_PASSWORD) return fail('That email and password don’t match. Check both and try again.');
        if (u.status === 'disabled' || (u.role === 'super_admin' && amuwaTeam.member(u.email)?.status === 'disabled')) return fail('This account has been disabled. Contact your administrator.');
        const biz = businesses.find((b) => b.id === u.businessId);
        if (biz?.status === 'suspended') return fail(LOCKED_TEXT);
        if (u.mfaEnabled) {
          const challengeId = `ch-${u.id}`;
          const [name, domain] = u.email.split('@');
          return delay({ kind: 'mfa_required' as const, challengeId, maskedEmail: `${name[0]}•••@${domain}` });
        }
        log(u.name, 'Signed in', 'Platform'); return delay({ kind: 'signed_in' as const, session: toSession(u) });
      },
      verifyMfa: (challengeId, code) => {
        const u = pending(challengeId);
        if (!u) return fail('This sign-in has expired. Start again.');
        if (code !== pf.DEMO_MFA_CODE) return fail('That code isn’t right. Codes change every 30 seconds.', 'code');
        log(u.name, 'Signed in (MFA)', 'Platform'); return delay(toSession(u));
      },
      useRecoveryCode: (challengeId, raw) => {
        const u = pending(challengeId); const code = raw.trim().toUpperCase();
        if (!u) return fail('This sign-in has expired. Start again.');
        if (!pf.DEMO_RECOVERY_CODES.includes(code)) return fail('That recovery code isn’t valid.', 'code');
        if (usedRecovery.has(code)) return fail('That recovery code has already been used.', 'code');
        usedRecovery.add(code); log(u.name, 'Signed in with recovery code', 'Platform', 'warning');
        return delay({ kind: 'signed_in' as const, session: toSession(u) });
      },
      // Always resolves, whether or not the account exists — avoids revealing which emails are registered.
      requestPasswordReset: () => delay(undefined),
      resetPassword: (token) => (token ? delay(undefined) : fail('This reset link is invalid or has expired.')),
      // The demo session lives only in the browser, and every demo account already has its authenticator.
      signOut: () => delay(undefined),
      restore: () => delay(null),
      startEnrollment: () => fail('Every demo account already has two-step verification.'),
      confirmEnrollment: () => fail('Every demo account already has two-step verification.'),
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
          status: 'active', createdAt: todayIST(), users: 1, projects: 0, leadsThisMonth: 0, aiMinutesThisMonth: 0,
          health: 'attention', healthNote: 'Owner invited — waiting for first sign-in', languages: i.languages,
        };
        businesses.unshift(b); invites.set(b.id, [{ id: 'iv' + ++seq, name: i.ownerName, email: i.ownerEmail, status: 'waiting', error: '' }]); log('Platform Owner', 'Created business', b.name);
        people.push({ id: 'u' + ++seq, name: i.ownerName, email: i.ownerEmail, role: 'business_admin', businessId: b.id, status: 'invited', mfaEnabled: false, lastActive: '—' });
        return delay(b);
      },
      setStatus: (id, status, reason) => {
        const b = businesses.find((x) => x.id === id);
        if (!b) return fail('Business not found');
        b.status = status;
        if (status === 'active') { b.leadsThisMonth += b.leadsWaiting ?? 0; b.leadsWaiting = 0; }
        b.health = status === 'suspended' ? 'blocked' : 'healthy';
        b.healthNote = status === 'suspended' ? `Stopped by Amuwa${reason ? ': ' + reason : ''}` : undefined;
        log('Platform Owner', status === 'suspended' ? 'Stopped access' : 'Restored access', b.name, status === 'suspended' ? 'critical' : 'info');
        return delay(b);
      },
    },

    platform: {
      stats: () => delay({ ...pf.platformStats, activeBusinesses: businesses.filter((b) => b.status === 'active').length, suspendedBusinesses: businesses.filter((b) => b.status === 'suspended').length }),
      users: (businessId) => delay(people.filter((u) => !businessId || u.businessId === businessId)),
      audit: () => delay(audit),
      invites: (businessId) => delay(invites.get(businessId) ?? []),
      inviteAdmin: (businessId, raw) => {
        const parsed = adminInviteSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        invites.set(businessId, [{ id: 'iv' + ++seq, ...parsed.data, status: 'waiting', error: '' }, ...(invites.get(businessId) ?? [])]);
        return delay(undefined);
      },
      websiteRequests: () => delay(websiteDetails.allRequests((id) => businesses.find((b) => b.id === id)?.name ?? '')),
      setWebsiteRequest: (id, raw) => {
        const parsed = websiteRequestUpdateSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message);
        const wrong = websiteDetails.setRequest(id, parsed.data.status, parsed.data.url);
        return wrong ? fail(wrong, 'url') : delay(undefined);
      },
      integrations: () => delay(pf.integrations),
      settings: () => delay(settings),
      saveSettings: (raw) => {
        const parsed = settingsSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message);
        settings = parsed.data; log('Platform Owner', 'Updated platform settings', 'Platform'); return delay(settings);
      },
      addUser: (businessId, raw) => {
        const parsed = inviteSchema.safeParse(raw);
        if (!parsed.success) return fail(parsed.error.issues[0].message, String(parsed.error.issues[0].path[0] ?? ''));
        const b = businesses.find((x) => x.id === businessId);
        if (!b) return fail('Business not found');
        const limit = billing.limitOf(b.id), i = parsed.data;
        if (b.users >= limit) return fail(`${b.name} already has all ${limit} users of its plan. Raise the user limit under Billing first.`);
        if (people.some((u) => u.email.toLowerCase() === i.email.toLowerCase())) return fail('Someone with this email already has an account', 'email');
        const u: User = { id: 'u' + ++seq, name: i.name, email: i.email, role: i.role, businessId, status: 'invited', mfaEnabled: false, lastActive: '—' };
        people.push(u); b.users += 1; ownLog(`Added ${i.name} to the team`, b.name);
        return delay(u);
      },
    },

    // Demo: the forms live in this browser tab only, and a chosen file is remembered by its name.
    onboarding: {
      open: (code) => {
        const f = forms.find((x) => x.code === code);
        return delay(!f ? { result: 'unknown' as const } : f.approved ? { result: 'closed' as const } : { result: 'ok' as const, sent: !!f.sentAt, answers: f.answers });
      },
      save: ({ code, answers, send }) => {
        const now = new Date().toISOString();
        let f = forms.find((x) => x.code === code);
        if (code && !f) return Promise.reject(new RepositoryError('We can’t find this form any more', undefined, 'NOT_FOUND'));
        if (f?.approved) return Promise.reject(new RepositoryError('Your details are already approved.', undefined, 'CLOSED'));
        if (!f) { f = { id: 'of' + ++seq, code: (++seq).toString(16).padStart(32, '0'), answers, sentAt: null, businessId: null, approved: false, updatedAt: now }; forms.unshift(f); }
        Object.assign(f, { answers: structuredClone(answers), updatedAt: now, sentAt: send ? now : f.sentAt });
        return delay({ code: f.code, sent: !!f.sentAt });
      },
      upload: (_code, file) => delay({ f: `${String(++seq).padStart(36, '0')}.${fileEnding(file.name)}`, n: file.name.slice(-200) }),
      list: () => delay(forms),
      files: () => delay({}),
      approve: async (id, plan, leadId) => {
        const f = forms.find((x) => x.id === id);
        if (!f?.sentAt) return fail('The client has not sent the form yet');
        const i = businessFrom(f.answers);
        const b = await r.businesses.create({ name: i.name, city: i.city, legalName: i.legalName, plan, ownerName: i.ownerName, ownerEmail: i.ownerEmail, ownerPhone: String(f.answers.v['biz.omob'] ?? ''), languages: i.languages as BusinessInput['languages'] });
        f.approved = true; f.businessId = b.id;
        if (leadId) amuwaTeam.giveClient(leadId, b.id);
        const assigneeId = leadId && amuwaTeam.canTake(leadId, b.id) ? leadId : null;
        for (const t of setupTasks(f.answers)) work.add({ title: t.title, details: t.details, businessId: b.id, assigneeId, status: 'todo', priority: t.urgent ? 'high' : 'normal', due: todayIST(new Date(Date.now() + t.day * 864e5)) });
        return { businessId: b.id };
      },
      remove: (id) => { forms = forms.filter((x) => x.id !== id); return delay(undefined); },
    },
    billing: billing.repository,
    clientPackage: billing.mine,
    amuwaTeam: amuwaTeam.repository,
    work: work.repository,
    features: createMockFeatures({ businesses, delay, fail, log: ownLog }),
    requests: requests.repository,
    brands: createMockBrands({ businesses, delay, fail, log: ownLog }),
    messaging,
  };
  return r;
}

// Demo (default) or real data (NEXT_PUBLIC_DATA=api): two separate sets, never mixed (see data/api/index.ts).
export const repositories: Repositories = env.data === 'api' ? createApiRepositories(env.apiUrl) : createMockRepositories();
