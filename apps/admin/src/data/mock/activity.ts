/** Fictional activity history for the demo leads. Times are IST on the demo "today", 11 Dec 2026. */
import type { FunnelStage, Lead, LeadSourceStat, LeadTask, TimelineEvent } from '../types';
import { executives } from './dataset';

const t = (day: number, hhmm: string) => `2026-12-${String(day).padStart(2, '0')}T${hhmm}:00+05:30`;
const owner = (l: Lead) => executives.find((e) => e.id === l.ownerId)?.name ?? 'Unassigned';
const ORDER: FunnelStage[] = ['acquisition', 'awareness', 'qualification', 'sales_conversation', 'site_visit', 'negotiation', 'booking'];

/** Rohan's history is written out in full — it is the reference Customer 360° story. */
const ROHAN: TimelineEvent[] = [
  { id: 'r1', leadId: 'L1', at: t(8, '19:42'), kind: 'created', actor: '3D website', title: 'Enquiry from the Aaranya Residences 3D tour', body: 'Viewed the 3 BHK sample flat for 6 minutes, then asked for a callback.' },
  { id: 'r2', leadId: 'L1', at: t(8, '19:43'), kind: 'whatsapp', actor: 'Automation', title: 'Welcome message delivered', body: 'Namaste Rohan ji, thank you for exploring Aaranya Residences…', meta: { simulated: true } },
  { id: 'r3', leadId: 'L1', at: t(9, '11:05'), kind: 'stage', actor: 'Automation', title: 'Moved to Contacted', meta: { from: 'acquisition', to: 'awareness' } },
  { id: 'r4', leadId: 'L1', at: t(10, '18:20'), kind: 'ai_call', actor: 'Saanvi (AI)', title: 'AI qualification call · 4 min 12 s', body: 'Looking for a 3 BHK in Kharghar for a family of four. Budget roughly ₹1.05–1.25 Cr; said “around 1.2” twice. Wants to visit on a weekend. Asked about the clubhouse and school distance.', meta: { durationSec: 252, language: 'Hindi', outcome: 'Partially qualified', simulated: true, extracted: ['3 BHK', '₹1.05–1.25 Cr (heard)', 'Kharghar', 'Self-use'] } },
  { id: 'r5', leadId: 'L1', at: t(10, '18:25'), kind: 'stage', actor: 'Saanvi (AI)', title: 'Moved to Qualifying', meta: { from: 'awareness', to: 'qualification' } },
  { id: 'r6', leadId: 'L1', at: t(10, '18:26'), kind: 'whatsapp', actor: 'Automation', title: '3 BHK floor plan sent', meta: { simulated: true } },
  { id: 'r7', leadId: 'L1', at: t(11, '09:12'), kind: 'whatsapp', actor: 'Rohan Deshmukh', title: 'Read the floor plan', body: '“Is there a 3 BHK on a higher floor with park view?”', meta: { simulated: true } },
  { id: 'r8', leadId: 'L1', at: t(11, '09:30'), kind: 'note', actor: 'Kavya Rao', title: 'Note', body: 'Prefers Tower A, 15th floor or above. Wife works in Belapur — mention the 12-minute drive.' },
];

/** Plausible history for the other demo leads, derived from their stage and status. */
function derived(l: Lead): TimelineEvent[] {
  const day = Number(l.createdAt.slice(8, 10)) || 1;
  const month = l.createdAt.slice(5, 7);
  const at = (offset: number, hhmm: string) => (month === '12' ? t(Math.min(day + offset, 11), hhmm) : `${l.createdAt}T${hhmm}:00+05:30`);
  const ev: TimelineEvent[] = [{ id: `${l.id}-c`, leadId: l.id, at: at(0, '10:15'), kind: 'created', actor: l.source, title: `Enquiry from ${l.source}` }];
  const idx = ORDER.indexOf(l.stage);
  if (l.ownerId) ev.push({ id: `${l.id}-a`, leadId: l.id, at: at(0, '10:20'), kind: 'assignment', actor: 'Automation', title: `Assigned to ${owner(l)}` });
  if (idx >= 1) ev.push({ id: `${l.id}-w`, leadId: l.id, at: at(0, '10:21'), kind: 'whatsapp', actor: 'Automation', title: 'Welcome message delivered', meta: { simulated: true } });
  if (idx >= 2) ev.push({ id: `${l.id}-ai`, leadId: l.id, at: at(1, '17:40'), kind: 'ai_call', actor: 'Saanvi (AI)', title: `AI qualification call · ${2 + (l.score % 4)} min`, body: `Discussed ${l.requirements.propertyType ?? 'requirements'}${l.requirements.purpose ? ', ' + l.requirements.purpose.toLowerCase() : ''}.`, meta: { durationSec: 120 + l.score * 2, language: l.language ?? 'English', outcome: l.qualification === 'qualified' ? 'Qualified' : l.qualification === 'not_qualified' ? 'Not a fit' : 'In progress', simulated: true } });
  for (let i = 1; i <= idx; i++) ev.push({ id: `${l.id}-s${i}`, leadId: l.id, at: at(Math.ceil(i / 2), `1${i}:05`), kind: 'stage', actor: i <= 2 ? 'Automation' : owner(l), title: `Moved to ${['New', 'Contacted', 'Qualifying', 'In discussion', 'Site visit', 'Negotiation', 'Booked'][i]}`, meta: { from: ORDER[i - 1], to: ORDER[i] } });
  if (l.requirements.siteVisit) ev.push({ id: `${l.id}-v`, leadId: l.id, at: at(2, '12:00'), kind: 'site_visit', actor: owner(l), title: `Site visit booked · ${l.requirements.siteVisit}` });
  ev.push({ id: `${l.id}-last`, leadId: l.id, at: at(3, '09:00'), kind: 'note', actor: owner(l), title: 'Latest', body: l.lastActivity });
  return ev;
}

export function seedTimeline(leads: Lead[]): TimelineEvent[] {
  return leads.flatMap((l) => (l.id === 'L1' ? ROHAN : derived(l)));
}

export const seedTasks: LeadTask[] = [
  { id: 'k1', leadId: 'L1', title: 'Share Tower A high-floor availability', due: '2026-12-11', done: false, ownerId: 'e1' },
  { id: 'k2', leadId: 'L1', title: 'Confirm weekend site visit slot', due: '2026-12-12', done: false, ownerId: 'e1' },
  { id: 'k3', leadId: 'L1', title: 'Send brochure (Hindi)', due: '2026-12-10', done: true, ownerId: 'e1' },
  { id: 'k4', leadId: 'L2', title: 'Call back about the 2 BHK at Aaranya Residences', due: '2026-12-10', done: false, ownerId: 'e2' },
  { id: 'k5', leadId: 'L6', title: 'Reply to discount request', due: '2026-12-11', done: false, ownerId: 'e1' },
  { id: 'k6', leadId: 'L12', title: 'Send cost sheet', due: '2026-12-10', done: false, ownerId: 'e3' },
];

export const leadSources: LeadSourceStat[] = [
  { id: 's1', name: 'Meta Ads', channel: 'Ads', status: 'simulated', leads30d: 742, qualifiedPct: 34, costPerLead: 412, lastLead: '6 min ago' },
  { id: 's2', name: '99acres', channel: 'Portal', status: 'simulated', leads30d: 518, qualifiedPct: 46, costPerLead: 690, lastLead: '14 min ago' },
  { id: 's3', name: '3D website', channel: 'Website', status: 'simulated', leads30d: 401, qualifiedPct: 52, lastLead: '22 min ago' },
  { id: 's4', name: 'Google Ads', channel: 'Ads', status: 'simulated', leads30d: 356, qualifiedPct: 38, costPerLead: 528, lastLead: '1 h ago' },
  { id: 's5', name: 'MagicBricks', channel: 'Portal', status: 'simulated', leads30d: 214, qualifiedPct: 41, costPerLead: 610, lastLead: '2 h ago' },
  { id: 's6', name: 'Housing.com', channel: 'Portal', status: 'simulated', leads30d: 128, qualifiedPct: 29, costPerLead: 575, lastLead: '3 h ago' },
  { id: 's7', name: 'Website chat', channel: 'Website', status: 'simulated', leads30d: 77, qualifiedPct: 44, lastLead: 'Yesterday' },
  { id: 's8', name: 'Walk-in', channel: 'Offline', status: 'manual', leads30d: 31, qualifiedPct: 71, lastLead: 'Yesterday' },
  { id: 's9', name: 'Reference', channel: 'Referral', status: 'manual', leads30d: 13, qualifiedPct: 77, lastLead: '2 days ago' },
];
