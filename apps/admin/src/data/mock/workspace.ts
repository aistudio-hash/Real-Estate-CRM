/** Fictional report, team, health and settings records for the Sahyadri demo business. */
import type { BusinessSettings, ReportData, ReportRange, SystemHealth, TeamSettings } from '../types';
import { dashboardSummary } from './dataset';
import { leadSources } from './activity';

const SCALE: Record<ReportRange, number> = { '30d': 1, '90d': 2.8, '12m': 10.6 };
const TREND: Record<ReportRange, string[]> = {
  '30d': ['Week 1', 'Week 2', 'Week 3', 'Week 4'],
  '90d': ['Oct', 'Nov', 'Dec'],
  '12m': ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
const BOOKINGS_BY_SOURCE: Record<string, number> = { 'Meta Ads': 7, '99acres': 8, '3D website': 9, 'Google Ads': 5, MagicBricks: 3, 'Housing.com': 1, 'Website chat': 2, 'Walk-in': 2, Reference: 1 };

export function report(range: ReportRange): ReportData {
  const k = SCALE[range];
  const funnel = Object.fromEntries(Object.entries(dashboardSummary.stageCounts).map(([s, n]) => [s, Math.round(n * k)])) as ReportData['funnel'];
  const labels = TREND[range];
  // Rises over the period with the ups and downs of a real sales year; sums to the funnel's totals.
  const SWING = [0, 0.16, -0.12, 0.1, 0.28, -0.06, -0.2, 0.14, 0.02, 0.3, -0.04, 0.2];
  const weights = labels.map((_, i) => 1 + i * 0.08 + SWING[i]);
  const wsum = weights.reduce((a, b) => a + b, 0);
  return {
    range, funnel, bookingValue: Math.round((dashboardSummary.bookingValue ?? 0) * k),
    trend: labels.map((label, i) => ({ label, leads: Math.round((funnel.acquisition * weights[i]) / wsum), bookings: Math.round((funnel.booking * weights[i]) / wsum) })),
    sources: leadSources.map((s) => ({ name: s.name, leads: Math.round(s.leads30d * k), qualifiedPct: s.qualifiedPct, bookings: Math.round(BOOKINGS_BY_SOURCE[s.name] * k), spend: s.costPerLead ? Math.round(s.costPerLead * s.leads30d * k) : undefined })),
    team: [
      { ownerId: 'e1', name: 'Kavya Rao', leads: Math.round(820 * k), visits: Math.round(118 * k), bookings: Math.round(17 * k), firstReplyMins: 6 },
      { ownerId: 'e2', name: 'Siddharth Pawar', leads: Math.round(910 * k), visits: Math.round(96 * k), bookings: Math.round(12 * k), firstReplyMins: 14 },
      { ownerId: 'e3', name: 'Neha Gupta', leads: Math.round(750 * k), visits: Math.round(70 * k), bookings: Math.round(9 * k), firstReplyMins: 9 },
    ],
  };
}

export const teamSettings: TeamSettings = { rule: 'round_robin', maxOpenLeads: 120 };

export const systemHealth: SystemHealth = {
  services: [
    { id: 'h1', name: 'WhatsApp Business', kind: 'Messaging', status: 'operational', detail: 'Templates approved: 6 of 7', lastCheck: '2 min ago' },
    { id: 'h2', name: 'SMS gateway', kind: 'Messaging', status: 'operational', detail: 'DLT headers registered', lastCheck: '2 min ago' },
    { id: 'h3', name: 'Email', kind: 'Messaging', status: 'degraded', detail: 'Bounce rate 4.1% this week (limit 3%)', lastCheck: '5 min ago' },
    { id: 'h4', name: 'AI calling (voice)', kind: 'Telephony', status: 'operational', detail: 'Average answer delay 0.8 s', lastCheck: '1 min ago' },
    { id: 'h5', name: 'AI agent (language model)', kind: 'AI', status: 'operational', detail: 'Hindi, English, Marathi, Gujarati', lastCheck: '1 min ago' },
    { id: 'h6', name: 'Meta lead forms', kind: 'Lead source', status: 'operational', detail: 'Last lead 6 min ago', lastCheck: '6 min ago' },
    { id: 'h7', name: '99acres', kind: 'Lead source', status: 'down', detail: 'No leads for 3 hours: the portal key may have expired', lastCheck: '4 min ago' },
    { id: 'h8', name: 'Property websites', kind: 'Website', status: 'operational', detail: '2 published, 99.98% up this month', lastCheck: '1 min ago' },
  ],
  messages: { delivered24h: 3_842, pending: 27, failed24h: 41 },
  aiMinutes: { used: 6_420, limit: 10_000 },
  incidents: [
    { id: 'i1', at: 'Today, 07:10', title: '99acres stopped sending leads', severity: 'critical', resolved: false },
    { id: 'i2', at: 'Today, 09:40', title: 'Email bounce rate above 3%', severity: 'warning', resolved: false },
    { id: 'i3', at: 'Yesterday, 18:05', title: 'WhatsApp template “Price list” rejected', severity: 'warning', resolved: true },
    { id: 'i4', at: '9 Dec, 11:20', title: 'AI calling paused for 6 minutes during a provider update', severity: 'info', resolved: true },
  ],
};

export const businessSettings: BusinessSettings = {
  displayName: 'Sahyadri Developers', legalName: 'Sahyadri Developers Pvt. Ltd.', gstin: '27AABCS1234F1Z5', supportPhone: '+919820012345',
  officeStart: '10:00', officeEnd: '19:00', quietStart: '21:00', quietEnd: '09:00',
  languages: ['Hindi', 'English', 'Marathi'], notifyNewLead: true, notifyVisitBooked: true, dailySummary: true,
};
