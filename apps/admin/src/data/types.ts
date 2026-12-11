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
}

export interface AttentionItem { id: ID; leadId: ID; urgency: 'overdue' | 'today' | 'new'; reason: string; action: string; due?: string; }

export interface DashboardSummary {
  newLeads: number; newLeadsDeltaPct: number; qualified: number; siteVisits: number; siteVisitsThisSaturday: number;
  bookings: number; bookingValue: number; conversionPct: number;
  stageCounts: Record<FunnelStage, number>;
  aiCalls: { placed: number; qualifiedPct: number; qualifiedDeltaPts: number; liveNow: number };
}
