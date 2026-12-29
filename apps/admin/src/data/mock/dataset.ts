/**
 * Fictional demonstration dataset — no real people, projects or prices.
 * One consistent story used by every screen (matches the Sprint 1 canvas).
 */
import type { AttentionItem, Business, DashboardSummary, Executive, Lead, Project } from '../types';

export const businesses: Business[] = [
  { id: 'b1', name: 'Sahyadri Developers', city: 'Navi Mumbai', status: 'active' },
  { id: 'b2', name: 'Konkan Realty Partners', city: 'Thane', status: 'active' },
  { id: 'b3', name: 'Sabarmati Homes', city: 'Ahmedabad', status: 'suspended' },
];

export const projects: Project[] = [
  { id: 'p1', businessId: 'b1', name: 'Kharghar Horizon Residency', locality: 'Sector 35, Kharghar', city: 'Navi Mumbai', configurations: ['1 BHK', '2 BHK', '3 BHK'], carpetSqft: [440, 1040], startingPrice: 6_200_000, possession: 'Dec 2028', websiteStatus: 'published' },
  { id: 'p2', businessId: 'b1', name: 'Seawoods Crest', locality: 'Seawoods', city: 'Navi Mumbai', configurations: ['2 BHK', '3 BHK'], carpetSqft: [810, 1240], startingPrice: 13_000_000, possession: 'Jun 2028', websiteStatus: 'published' },
  { id: 'p3', businessId: 'b1', name: 'Ulwe Greens', locality: 'Sector 19, Ulwe', city: 'Navi Mumbai', configurations: ['1 BHK', '2 BHK'], carpetSqft: [420, 690], startingPrice: 4_500_000, possession: 'Mar 2027', websiteStatus: 'draft' },
  { id: 'p4', businessId: 'b1', name: 'Panvel Skyline', locality: 'New Panvel', city: 'Navi Mumbai', configurations: ['1 BHK', '2 BHK'], carpetSqft: [395, 640], startingPrice: 3_800_000, possession: 'Sep 2027', websiteStatus: 'generating' },
];

export const executives: Executive[] = [
  { id: 'e1', name: 'Kavya Rao', initials: 'KR', role: 'business_admin' },
  { id: 'e2', name: 'Siddharth Pawar', initials: 'SP', role: 'sales_executive' },
  { id: 'e3', name: 'Neha Gupta', initials: 'NG', role: 'sales_executive' },
];

export const leads: Lead[] = [
  { id: 'L1', customerName: 'Rohan Deshmukh', phoneMasked: '+91 98•• ••2140', language: 'Hindi', projectId: 'p1', source: '3D website', stage: 'qualification', qualification: 'in_progress', automation: 'running', communication: 'none', ownerId: 'e1', score: 74, requirements: { propertyType: '3 BHK', budgetMin: 10_500_000, budgetMax: 12_500_000, location: 'Kharghar', purpose: 'Self-use, family of four' }, lastActivity: 'WhatsApp read · 09:12', nextStep: 'AI call today, 11:30', createdAt: '2026-12-08', email: 'rohan.d@example.com', requirementsState: { budgetMin: 'provisional', budgetMax: 'provisional' } },
  { id: 'L2', customerName: 'Ananya Kulkarni', phoneMasked: '+91 97•• ••5512', language: 'Marathi', projectId: 'p3', source: 'Meta Ads', stage: 'sales_conversation', qualification: 'qualified', automation: 'paused', communication: 'callback_requested', ownerId: 'e2', score: 82, requirements: { propertyType: '2 BHK', budgetMin: 7_200_000, budgetMax: 8_000_000, purpose: 'Self-use', timeline: '3 months', financing: 'Home loan, pre-approved' }, lastActivity: 'Asked for callback · 26 h ago', nextStep: 'Call back — overdue', nextStepOverdue: true, createdAt: '2026-12-02' },
  { id: 'L3', customerName: 'Arjun Mehta', phoneMasked: '+91 99•• ••0871', language: 'English', projectId: 'p1', source: '99acres', stage: 'site_visit', qualification: 'qualified', automation: 'completed', communication: 'none', ownerId: 'e1', score: 86, requirements: { propertyType: '3 BHK', budgetMin: 12_000_000, budgetMax: 13_500_000, purpose: 'Upgrading from 2 BHK', timeline: 'Immediate', financing: 'Own funds + 50% loan', siteVisit: 'Sat 13 Dec, 11:00' }, lastActivity: 'Visit confirmed · 2 h ago', nextStep: 'Site visit Sat, 11:00', createdAt: '2026-11-28' },
  { id: 'L4', customerName: 'Meera Patel', phoneMasked: '+91 90•• ••3307', language: 'Gujarati', projectId: 'p2', source: 'Website chat', stage: 'qualification', qualification: 'in_progress', automation: 'running', communication: 'none', ownerId: 'e3', score: 63, requirements: { propertyType: '2 BHK', budgetMin: 14_000_000, budgetMax: 16_000_000, purpose: 'Investment' }, lastActivity: 'AI call in Gujarati · 1 d ago', nextStep: 'Gujarati call tomorrow', createdAt: '2026-12-06' },
  { id: 'L5', customerName: 'Imran Shaikh', phoneMasked: '+91 88•• ••6620', language: null, projectId: 'p2', source: '99acres', stage: 'acquisition', qualification: 'new', automation: 'not_enrolled', communication: 'none', ownerId: null, score: 38, requirements: { propertyType: '2 BHK', budgetMin: 13_000_000, budgetMax: 13_000_000 }, lastActivity: 'Captured · 14 min ago', nextStep: 'Assign an executive', createdAt: '2026-12-11' },
  { id: 'L6', customerName: 'Nikhil Joshi', phoneMasked: '+91 98•• ••7781', language: 'English', projectId: 'p1', source: 'Reference', stage: 'negotiation', qualification: 'qualified', automation: 'exited', communication: 'awaiting_reply', ownerId: 'e1', score: 91, requirements: { propertyType: '3 BHK', budgetMin: 12_400_000, budgetMax: 12_400_000, purpose: 'Self-use', timeline: 'Immediate', financing: 'Loan sanctioned' }, lastActivity: 'Asked for 1.5% discount · 3 h ago', nextStep: 'Negotiation today, 13:00', createdAt: '2026-11-20' },
  { id: 'L7', customerName: 'Vikram Iyer', phoneMasked: '+91 96•• ••1904', language: 'Hindi', projectId: 'p1', source: 'Google Ads', stage: 'qualification', qualification: 'in_progress', automation: 'paused', communication: 'none', ownerId: 'e2', score: 41, requirements: { propertyType: '2 BHK', budgetMin: 8_500_000, budgetMax: 9_500_000 }, lastActivity: 'Missed 2 AI calls', nextStep: 'Paused — missed 2 calls', nextStepOverdue: true, createdAt: '2026-12-04' },
  { id: 'L8', customerName: 'Priya Nair', phoneMasked: '+91 93•• ••4458', language: 'English', projectId: 'p2', source: 'MagicBricks', stage: 'sales_conversation', qualification: 'qualified', automation: 'running', communication: 'none', ownerId: 'e3', score: 71, requirements: { propertyType: '3 BHK', budgetMin: 19_000_000, budgetMax: 21_000_000, purpose: 'Self-use', timeline: '6–9 months', financing: 'Own funds' }, lastActivity: 'Floor plan sent · 5 h ago', nextStep: 'Call Fri, 12:00', createdAt: '2026-11-30' },
  { id: 'L9', customerName: 'Sneha Joshi', phoneMasked: '+91 70•• ••2286', language: 'Marathi', projectId: 'p3', source: 'Meta Ads', stage: 'awareness', qualification: 'new', automation: 'running', communication: 'none', ownerId: 'e2', score: 44, requirements: { propertyType: '1 BHK', budgetMin: 4_500_000, budgetMax: 5_000_000, purpose: 'First home' }, lastActivity: 'Day 1 intro delivered', nextStep: 'Day 3 message tomorrow', createdAt: '2026-12-10' },
  { id: 'L10', customerName: 'Ravi Thakur', phoneMasked: '+91 82•• ••7710', language: 'Hindi', projectId: 'p4', source: 'Housing.com', stage: 'qualification', qualification: 'not_qualified', automation: 'exited', communication: 'none', ownerId: 'e3', score: 22, requirements: { propertyType: '1 BHK', budgetMin: 3_800_000, budgetMax: 3_800_000, purpose: 'Self-use', financing: '90% loan' }, lastActivity: 'Budget below range', nextStep: '—', createdAt: '2026-12-01' },
  { id: 'L11', customerName: 'Sana Khan', phoneMasked: '+91 91•• ••6604', language: 'Hindi', projectId: 'p3', source: 'Google Ads', stage: 'site_visit', qualification: 'qualified', automation: 'running', communication: 'awaiting_reply', ownerId: 'e2', score: 72, requirements: { propertyType: '2 BHK', siteVisit: 'Sat 13 Dec, 16:00' }, lastActivity: 'Visit invite sent', nextStep: 'Confirm Saturday visit', createdAt: '2026-11-26' },
  { id: 'L12', customerName: 'Deepak Shetty', phoneMasked: '+91 91•• ••9043', language: 'Marathi', projectId: 'p4', source: 'Walk-in', stage: 'site_visit', qualification: 'qualified', automation: 'running', communication: 'none', ownerId: 'e3', score: 69, requirements: { propertyType: '2 BHK', budgetMin: 6_800_000, budgetMax: 6_800_000, timeline: '3 months', financing: 'Loan 80%' }, lastActivity: 'Visited Tuesday', nextStep: 'Send cost sheet', nextStepOverdue: true, createdAt: '2026-11-22' },
  { id: 'L13', customerName: 'Swati Desai', phoneMasked: '+91 98•• ••3365', language: 'English', projectId: 'p1', source: '3D website', stage: 'booking', qualification: 'qualified', automation: 'completed', communication: 'none', ownerId: 'e1', score: 96, requirements: { propertyType: '3 BHK', budgetMin: 13_000_000, budgetMax: 13_000_000, financing: 'Loan 60%' }, lastActivity: 'Token ₹2 L paid', nextStep: 'Agreement 16 Dec', createdAt: '2026-11-10' },
];

export const attention: AttentionItem[] = [
  { id: 'a1', leadId: 'L2', urgency: 'overdue', reason: 'Callback promised yesterday', action: 'Call' },
  { id: 'a2', leadId: 'L5', urgency: 'new', reason: 'No one assigned yet', action: 'Assign' },
  { id: 'a3', leadId: 'L6', urgency: 'today', reason: 'Discount request to answer', action: 'Reply', due: '13:00' },
  { id: 'a4', leadId: 'L11', urgency: 'today', reason: 'Saturday visit not confirmed', action: 'Confirm' },
  { id: 'a5', leadId: 'L12', urgency: 'today', reason: 'Follow up after site visit', action: 'Message' },
];

/** Aggregates for the whole business (the 13 leads above are a sample of 2,480). */
export const dashboardSummary: DashboardSummary = {
  newLeads: 2480, newLeadsDeltaPct: 12, qualified: 1046, siteVisits: 284, siteVisitsThisSaturday: 11,
  bookings: 38, bookingValue: 446_000_000, conversionPct: 1.53,
  stageCounts: { acquisition: 2480, awareness: 1912, qualification: 1046, sales_conversation: 612, site_visit: 284, negotiation: 96, booking: 38 },
  aiCalls: { placed: 1284, qualifiedPct: 41, qualifiedDeltaPts: 5, liveNow: 3 },
};
