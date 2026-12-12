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
export type LeadSource = '3D website' | 'Meta Ads' | '99acres' | 'Google Ads' | 'MagicBricks' | 'Housing.com' | 'Website chat' | 'Walk-in' | 'Reference';

export interface Business { id: ID; name: string; city: string; status: 'active' | 'suspended'; }

export interface Project {
  id: ID; businessId: ID; name: string; locality: string; city: string;
  configurations: string[]; carpetSqft: [number, number]; startingPrice: number; // INR
  possession: string; websiteStatus: 'published' | 'draft' | 'generating';
}

export interface Executive { id: ID; name: string; initials: string; role: 'business_admin' | 'sales_manager' | 'sales_executive'; }

export interface Requirements {
  propertyType?: string; budgetMin?: number; budgetMax?: number; location?: string;
  purpose?: string; timeline?: string; financing?: string; siteVisit?: string; callback?: string; notes?: string;
}

export interface Lead {
  id: ID; customerName: string; phoneMasked: string; language: Language | null;
  projectId: ID; source: LeadSource; stage: FunnelStage; qualification: QualificationStatus;
  automation: AutomationStatus; communication: CommunicationStatus;
  ownerId: ID | null; score: number; requirements: Requirements;
  lastActivity: string; nextStep: string; nextStepOverdue?: boolean; createdAt: string;
  email?: string;
  /** How sure we are of each captured requirement; a present value without an entry counts as confirmed. */
  requirementsState?: Partial<Record<keyof Requirements, 'provisional' | 'confirmed'>>;
}

export interface AttentionItem { id: ID; leadId: ID; urgency: 'overdue' | 'today' | 'new'; reason: string; action: string; due?: string; }

export interface DashboardSummary {
  newLeads: number; newLeadsDeltaPct: number; qualified: number; siteVisits: number; siteVisitsThisSaturday: number;
  bookings: number; bookingValue: number; conversionPct: number;
  stageCounts: Record<FunnelStage, number>;
  aiCalls: { placed: number; qualifiedPct: number; qualifiedDeltaPts: number; liveNow: number };
}

/* ---------- Sprint 3: platform, auth, projects ---------- */
export type Role = 'super_admin' | 'business_admin' | 'sales_manager' | 'sales_executive';

export interface User {
  id: ID; name: string; email: string; role: Role; businessId: ID | null;
  status: 'active' | 'invited' | 'disabled'; mfaEnabled: boolean; lastActive: string;
}

export interface Session { userId: ID; name: string; email: string; role: Role; businessId: ID | null; issuedAt: string; simulated: true }

export type SignInResult = { kind: 'mfa_required'; challengeId: string; maskedEmail: string } | { kind: 'signed_in'; session: Session };

export interface BusinessDetail extends Business {
  legalName: string; ownerName: string; ownerEmail: string; plan: 'Standard' | 'Growth' | 'Enterprise';
  createdAt: string; users: number; projects: number; leadsThisMonth: number; aiMinutesThisMonth: number;
  health: 'healthy' | 'attention' | 'blocked'; healthNote?: string; languages: Language[];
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
export interface ProjectDetail extends Project {
  status: ProjectStatus; reraId: string; developerNote: string; amenities: string[];
  towers: Tower[]; unitTypes: UnitType[]; leads: number; siteVisits: number; bookings: number; hue: number;
}

/* ---------- Sprint 4: Customer 360°, pipeline, sources ---------- */
export type TimelineKind = 'created' | 'stage' | 'ai_call' | 'call' | 'whatsapp' | 'note' | 'assignment' | 'site_visit' | 'edit';
export interface TimelineEvent {
  id: ID; leadId: ID; at: string; kind: TimelineKind; actor: string; title: string; body?: string;
  meta?: { from?: FunnelStage; to?: FunnelStage; durationSec?: number; language?: Language; outcome?: string; simulated?: boolean; extracted?: string[] };
}
export interface LeadTask { id: ID; leadId: ID; title: string; due: string; done: boolean; ownerId: ID | null }
export type SourceChannel = 'Portal' | 'Ads' | 'Website' | 'Offline' | 'Referral';
export interface LeadSourceStat {
  id: ID; name: LeadSource; channel: SourceChannel; status: 'simulated' | 'manual';
  leads30d: number; qualifiedPct: number; costPerLead?: number; lastLead: string;
}
