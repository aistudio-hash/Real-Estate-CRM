/**
 * Data contracts shared by every screen. Mock repositories implement these today;
 * real API adapters will implement the same interfaces later (see repositories.ts).
 */
export type ID = string;

export type FunnelStage =
  | 'acquisition' | 'awareness' | 'qualification' | 'sales_conversation'
  | 'site_visit' | 'negotiation' | 'booking';

export type QualificationStatus = 'new' | 'in_progress' | 'qualified' | 'not_qualified';
export type AutomationStatus = 'not_enrolled' | 'running' | 'paused' | 'failed' | 'completed' | 'exited';
export type CommunicationStatus = 'none' | 'unread' | 'awaiting_reply' | 'callback_requested' | 'opted_out';
export type Language = 'Hindi' | 'English' | 'Marathi' | 'Gujarati';
export type LeadSource = '3D website' | 'Meta Ads' | '99acres' | 'Google Ads' | 'MagicBricks' | 'Housing.com' | 'Website chat' | 'Walk-in' | 'Reference' | 'WhatsApp' | 'Crocodial';

export interface Business { id: ID; name: string; city: string; status: 'active' | 'suspended'; }

export interface Project {
  id: ID; businessId: ID; name: string; locality: string; city: string;
  configurations: string[]; carpetSqft: [number, number]; startingPrice: number; // INR
  possession: string; websiteStatus: 'published' | 'draft' | 'generating';
  /** Real data only: the project's live website, set by a business admin or by the page builder. */
  websiteUrl?: string | null;
}

export interface Executive { id: ID; name: string; initials: string; role: 'business_admin' | 'sales_manager' | 'sales_executive'; }

export interface Requirements {
  propertyType?: string; budgetMin?: number; budgetMax?: number; location?: string;
  purpose?: string; timeline?: string; financing?: string; siteVisit?: string; callback?: string; notes?: string;
  /** Why the lead is Not a fit. */
  closeReason?: string;
}

export interface Lead {
  id: ID; customerName: string; phoneMasked: string; language: Language | null;
  /** Full number, only when the signed-in person owns the lead (real API only). */
  phone?: string;
  projectId: ID; source: LeadSource; stage: FunnelStage; qualification: QualificationStatus;
  automation: AutomationStatus; communication: CommunicationStatus;
  ownerId: ID | null; score: number; requirements: Requirements;
  lastActivity: string; nextStep: string; nextStepOverdue?: boolean; createdAt: string;
  email?: string;
  /** How sure we are of each captured requirement; a present value without an entry counts as confirmed. */
  requirementsState?: Partial<Record<keyof Requirements, 'provisional' | 'confirmed'>>;
  /** Where the lead is in the stage-by-stage follow-up cycle (rules in data/flow.ts). */
  flow?: LeadFlow;
}

export interface AttentionItem {
  id: ID; leadId: ID; urgency: 'overdue' | 'today' | 'new'; reason: string; action: string; due?: string;
  customerName?: string;
  /** Real data: a task (ticking it marks the task done) or a new lead with no owner. */
  kind?: 'task' | 'lead';
}

export interface DashboardSummary {
  /** null: nothing last month to compare with. */
  newLeadsDeltaPct: number | null;
  newLeads: number; qualified: number; bookings: number; conversionPct: number;
  stageCounts: Record<FunnelStage, number>;
  /** null in real-data mode until site visits, booking prices and AI calling are connected. */
  siteVisits: number | null; siteVisitsThisSaturday: number | null; bookingValue: number | null;
  aiCalls: { placed: number; qualifiedPct: number; qualifiedDeltaPts: number; liveNow: number } | null;
}

/* ---------- Sprint 3: platform, auth, projects ---------- */
export type Role = 'super_admin' | 'business_admin' | 'sales_manager' | 'sales_executive';

export interface User {
  id: ID; name: string; email: string; role: Role; businessId: ID | null;
  /** invite_waiting: not sent yet; invited: sent, not signed in yet; invite_failed: given up on. */
  status: 'active' | 'invite_waiting' | 'invited' | 'invite_failed' | 'disabled'; mfaEnabled: boolean; lastActive: string;
}

export interface Session { userId: ID; name: string; email: string; role: Role; businessId: ID | null; issuedAt: string; simulated: boolean;
  /** Amuwa's own people: what they may do, and for "projects" which clients. Left out: everything. */
  access?: 'full' | 'billing' | 'projects'; clientIds?: ID[] }

export type SignInResult =
  | { kind: 'mfa_required'; challengeId: string; maskedEmail: string }
  /** Two-step verification is required for this role but no authenticator is set up yet (real sign-in only). */
  | { kind: 'enroll_mfa'; maskedEmail: string }
  | { kind: 'signed_in'; session: Session };

export interface MfaEnrollment { factorId: string; /** SVG data URL to scan */ qr: string; /** the same secret, for typing in */ secret: string }

export interface BusinessDetail extends Business {
  legalName: string; ownerName: string; ownerEmail: string; plan: 'Standard' | 'Growth' | 'Enterprise';
  createdAt: string; users: number; projects: number; leadsThisMonth: number; aiMinutesThisMonth: number;
  health: 'healthy' | 'attention' | 'blocked'; healthNote?: string; languages: Language[];
  /** New leads saved since access was stopped. */
  leadsWaiting?: number;
}

export interface PlatformStats {
  activeBusinesses: number; suspendedBusinesses: number; users: number; leadsThisMonth: number; leadsDeltaPct: number;
  aiMinutes: number; aiMinutesQuota: number; uptimePct: number;
  leadsTrend: { month: string; leads: number; qualified: number }[];
}

export interface AuditEvent { id: ID; at: string; actor: string; action: string; target: string; severity: 'info' | 'warning' | 'critical' }

export interface Integration {
  id: ID; name: string; category: 'Messaging' | 'Telephony' | 'Lead source' | 'Payments' | 'AI';
  status: 'simulated' | 'not_configured'; keyHint?: string; lastSync?: string; description: string;
}

export interface PlatformSettings {
  platformName: string; supportEmail: string; defaultLanguage: Language; dataRetentionDays: number;
  enforceMfa: boolean; allowWhatsApp: boolean; sessionTimeoutMinutes: number;
}

export type ProjectStatus = 'pre_launch' | 'selling' | 'sold_out' | 'paused';
export interface Tower { id: ID; name: string; floors: number; unitsPerFloor: number }
export interface UnitType { id: ID; configuration: string; carpetSqft: number; price: number; total: number; available: number }
/** A resale property's own facts. `owner` is only there for people who may see it (admins and managers). */
export interface ResaleFacts {
  building: string; floor: string; condition: 'vacant' | 'owner' | 'rented';
  owner?: { name: string; phone: string; note: string };
}
export interface ProjectDetail extends Project {
  /** Missing means a builder's project. A resale property is one home sold by its current owner. */
  kind?: 'builder' | 'resale'; resale?: ResaleFacts; pincode?: string;
  status: ProjectStatus; reraId: string; developerNote: string; amenities: string[];
  towers: Tower[]; unitTypes: UnitType[]; leads: number; siteVisits: number; bookings: number; hue: number;
}

/** A Google Drive folder with more photos and videos of a project, next to the uploaded files. */
export interface ProjectMedia { link: string | null }

/* ---------- Flats: availability, holds and bookings ---------- */
export type FlatStatus = 'free' | 'hold' | 'sold';
export type FlatDocument = 'identity' | 'booking_form' | 'agreement' | 'loan_letter';
/** `dueOn` is null for a building stage that is not reached yet. */
export interface FlatInstalment { id: ID; label: string; amount: number; dueOn: string | null }
export interface FlatPayment { id: ID; amount: number; receivedOn: string; note: string }
export interface FlatBooking {
  id: ID; leadId: ID; customerName: string; soldBy: string | null; bookedOn: string; price: number; documents: FlatDocument[]; mayEdit: boolean;
  instalments: FlatInstalment[]; payments: FlatPayment[];
}
/** `leadId` and `customerName` are null when the customer is a colleague's. */
export interface FlatHold { by: string | null; until: string; leadId: ID | null; customerName: string | null; mayRelease: boolean }
/** A sold flat without `booking` is a colleague's sale, or was sold before the FMS. */
export interface Flat {
  id: ID; tower: string; unitNo: string; floor: number; configuration: string; carpetSqft: number; price: number; facing: string; status: FlatStatus;
  hold?: FlatHold; booking?: FlatBooking;
}

/* ---------- Sprint 4: Customer 360°, pipeline, sources ---------- */
export type TimelineKind = 'created' | 'stage' | 'ai_call' | 'call' | 'whatsapp' | 'email' | 'note' | 'assignment' | 'site_visit' | 'edit';
export interface TimelineEvent {
  id: ID; leadId: ID; at: string; kind: TimelineKind; actor: string; title: string; body?: string;
  meta?: { from?: FunnelStage; to?: FunnelStage; durationSec?: number; language?: Language; outcome?: string; simulated?: boolean; extracted?: string[]; recordingUrl?: string };
}
export interface LeadTask { id: ID; leadId: ID; title: string; due: string; done: boolean; ownerId: ID | null }
export type SourceChannel = 'Portal' | 'Ads' | 'Website' | 'WhatsApp' | 'Offline' | 'Referral';
export interface LeadSourceStat {
  id: ID; name: LeadSource; channel: SourceChannel; status: 'simulated' | 'manual' | 'connected';
  leads30d: number; qualifiedPct: number; costPerLead?: number; lastLead: string;
}

/* ---------- Sprint 5: inbox, AI calling, automation (all simulated) ---------- */
export type Channel = 'whatsapp' | 'sms' | 'email' | 'web_chat';
export type MessageStatus = 'simulated' | 'delivered' | 'read' | 'failed';
export interface Message {
  id: ID; threadId: ID; at: string; direction: 'in' | 'out'; author: string; body: string;
  /** English rendering for messages written in another language/script. */
  translation?: string; status?: MessageStatus; template?: string; automated?: boolean;
}
export interface Thread {
  id: ID; leadId: ID; channel: Channel; unread: number; lastAt: string; preview: string;
  assigneeId: ID | null; status: 'open' | 'waiting' | 'closed';
  /** WhatsApp only: when the 24-hour customer-care window closes (templates only after that). */
  windowEndsAt?: string;
}
export interface MessageTemplate { id: ID; name: string; language: Language; channel: Channel; body: string; approved: boolean }

export interface TranscriptLine { at: number; speaker: 'ai' | 'customer'; text: string; translation?: string }
export interface AICall {
  id: ID; leadId: ID; status: 'live' | 'completed' | 'no_answer' | 'failed'; startedAt: string; durationSec: number;
  language: Language; agentName: string; outcome?: string; summary?: string;
  transcript: TranscriptLine[];
  extracted: { label: string; value?: string; at: number; confirmedAt?: number }[];
  sentiment?: 'positive' | 'neutral' | 'negative';
}
export interface AICallStats { placedToday: number; connectedPct: number; qualifiedPct: number; avgDurationSec: number; minutesThisMonth: number; minutesLimit: number }

export interface AgentConfig {
  name: string; voice: 'Saanvi · warm' | 'Arjun · calm' | 'Meera · bright';
  languages: Language[]; defaultLanguage: Language;
  greeting: string; questions: { id: ID; text: string; field: string; required: boolean }[];
  handoff: { onRequest: boolean; onNegative: boolean; budgetAboveLakh?: number | '' };
  hours: { start: string; end: string; days: ('Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun')[] };
  maxAttempts: number; respectDnd: boolean; recordCalls: boolean; disclosure: string;
}

export type AutomationTrigger = 'lead_created' | 'stage_changed' | 'no_reply' | 'site_visit_booked';
export type AutomationStep =
  | { id: ID; kind: 'wait'; hours: number }
  | { id: ID; kind: 'whatsapp'; templateId: ID }
  | { id: ID; kind: 'ai_call'; goal: string }
  | { id: ID; kind: 'assign'; ownerId: ID | 'round_robin' }
  | { id: ID; kind: 'condition'; field: 'replied' | 'qualified' | 'budget_known'; ifFalse: 'continue' | 'stop' }
  | { id: ID; kind: 'move_stage'; stage: FunnelStage };
export interface Automation {
  id: ID; name: string; description: string; enabled: boolean; trigger: AutomationTrigger; triggerStage?: FunnelStage;
  steps: AutomationStep[]; stats: { enrolled: number; active: number; completed: number; exitedPct: number }; updatedAt: string;
}

// ── Stage-by-stage follow-up cycle (Sprint 6) ──
export interface LeadFlow {
  stage: 'awareness' | 'conversation' | 'conversion';
  /** When this stage's Day 1 goes (or went) out; Day N is N − 1 days later. ISO time. */
  startedAt: string;
  lastReplyAt?: string;
  /** Real data: when the team last worked on the lead. Until replies are recorded (phase 3), work in a stage means it is not silent. */
  lastWorkedAt?: string;
  closedAt?: string;
  closedReason?: string;
}
export interface FlowRunResult { moved: { id: ID; name: string; to: LeadFlow['stage']; reason: string }[]; closed: { id: ID; name: string; reason: string }[] }

// ── Sprint 7: AI website studio, public property site, site visits (all simulated) ──
export type WebsiteSection = 'hero' | 'configurations' | 'tour3d' | 'amenities' | 'location' | 'assistant' | 'enquiry';
export type WebsiteTone = 'Premium' | 'Family' | 'Investor';
export interface ProjectWebsite {
  projectId: ID; status: Project['websiteStatus']; tone: WebsiteTone; headline: string; tagline: string;
  sections: WebsiteSection[]; languages: Language[]; updatedAt: string; visits30d: number; enquiries30d: number;
}
export type VisitStatus = 'scheduled' | 'confirmed' | 'completed' | 'no_show' | 'cancelled';
export type VisitInterest = 'hot' | 'warm' | 'cold';
export interface SiteVisit {
  /** Real data: missing when the lead is a colleague's, whose customers this person may not see. */
  customerName?: string;
  id: ID; leadId: ID; projectId: ID; at: string; ownerId: ID | null; status: VisitStatus;
  bookedVia: 'Executive' | 'AI call' | '3D website' | 'WhatsApp';
  outcome?: { interest: VisitInterest; note: string; nextStep: string };
}
/** `askTeam`: only the sales team can answer this one. */
export interface AssistantReply { text: string; suggestVisit?: boolean; askTeam?: boolean }

// ── Sprint 8: analytics, team, system health, business settings ──
export type ReportRange = '30d' | '90d' | '12m';
export interface ReportData {
  range: ReportRange; funnel: Record<FunnelStage, number>;
  /** null on real data until bookings carry a price. */
  bookingValue: number | null;
  trend: { label: string; leads: number; bookings: number }[];
  sources: { name: LeadSource; leads: number; qualifiedPct: number; bookings: number; spend?: number }[];
  team: { ownerId: ID; name: string; leads: number; visits: number; bookings: number;
    /** null on real data until messages are recorded (phase 3). */
    firstReplyMins: number | null }[];
}
export type AssignmentRule = 'round_robin' | 'by_project' | 'manual';
export interface TeamSettings { rule: AssignmentRule; maxOpenLeads: number }
/** places: how many people the business may have, open invites included. */
export interface TeamOverview { members: User[]; settings: TeamSettings; openLeads: Record<ID, number>; places: number }
/** An invite that has not gone out yet, as the Super Admin sees it. */
export interface OpenInvite { id: ID; name: string; email: string; status: 'waiting' | 'failed'; error: string }
/** live: real messages to new leads; test: only to the business's test numbers; simulated: nothing goes out. whatsapp and email: who it is sent from, null = not connected. */
export interface CustomerMessages { mode: 'simulated' | 'test' | 'live'; testNumbers: string[]; whatsapp: string | null; email: string | null }
export interface ServiceHealth {
  id: ID; name: string; kind: 'Messaging' | 'Telephony' | 'Lead source' | 'AI' | 'Website' | 'Staff calling' | 'Voice agent' | 'E-mail';
  /** off = not set up or not built yet (nothing to check). */
  status: 'operational' | 'degraded' | 'down' | 'off'; detail: string; lastCheck: string;
}
export interface SystemHealth {
  services: ServiceHealth[];
  /** Demo only until messaging (phase 3) and AI calling (phase 5) exist. */
  messages?: { delivered24h: number; pending: number; failed24h: number };
  aiMinutes?: { used: number; limit: number };
  /** Real data: what the capture addresses received in the last 24 hours. */
  captures?: { created24h: number; duplicates24h: number; problems24h: number };
  incidents: { id: ID; at: string; title: string; severity: 'info' | 'warning' | 'critical'; resolved: boolean }[];
}
export interface BusinessSettings {
  displayName: string; legalName: string; gstin: string; supportPhone: string;
  officeStart: string; officeEnd: string; quietStart: string; quietEnd: string;
  languages: Language[]; notifyNewLead: boolean; notifyVisitBooked: boolean; dailySummary: boolean;
}
