/** Fictional website and site-visit records for the demo. Visit times are relative to page load. */
import type { ProjectWebsite, SiteVisit } from '../types';

export const websites: ProjectWebsite[] = [
  { projectId: 'p1', status: 'published', tone: 'Family', headline: 'Room to grow at Aaranya Residences', tagline: '2 BHK and 3 BHK homes in Sector 35, Kharghar, Navi Mumbai, from ₹84 L. Ready by Dec 2028.', sections: ['hero', 'configurations', 'tour3d', 'amenities', 'location', 'assistant', 'enquiry'], languages: ['English', 'Hindi', 'Marathi'], updatedAt: '2026-12-02T10:15:00+05:30', visits30d: 18_420, enquiries30d: 612 },
  { projectId: 'p2', status: 'published', tone: 'Premium', headline: 'Seawoods Crest, Seawoods', tagline: 'Considered 2 BHK and 3 BHK residences from ₹1.3 Cr. Possession Jun 2028.', sections: ['hero', 'configurations', 'tour3d', 'amenities', 'assistant', 'enquiry'], languages: ['English', 'Gujarati'], updatedAt: '2026-11-21T16:40:00+05:30', visits30d: 9_870, enquiries30d: 344 },
];

const at = (now: Date, days: number, hhmm: string) => {
  const d = new Date(now.getTime() + days * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return new Date(`${d}T${hhmm}:00+05:30`).toISOString();
};

export const seedVisits = (now: Date): SiteVisit[] => [
  { id: 'v1', leadId: 'L3', projectId: 'p1', at: at(now, 1, '11:00'), ownerId: 'e1', status: 'confirmed', bookedVia: 'AI call' },
  { id: 'v2', leadId: 'L11', projectId: 'p3', at: at(now, 1, '16:00'), ownerId: 'e2', status: 'scheduled', bookedVia: 'Executive' },
  { id: 'v3', leadId: 'L8', projectId: 'p2', at: at(now, 0, '12:30'), ownerId: 'e3', status: 'confirmed', bookedVia: '3D website' },
  { id: 'v4', leadId: 'L2', projectId: 'p3', at: at(now, 0, '17:00'), ownerId: 'e2', status: 'scheduled', bookedVia: 'Executive' },
  { id: 'v5', leadId: 'L12', projectId: 'p4', at: at(now, -3, '11:30'), ownerId: 'e3', status: 'completed', bookedVia: 'Executive', outcome: { interest: 'warm', note: 'Liked the 2 BHK sample flat; worried about the loan amount.', nextStep: 'Send cost sheet with 80% loan EMI' } },
  { id: 'v6', leadId: 'L6', projectId: 'p1', at: at(now, -6, '15:00'), ownerId: 'e1', status: 'completed', bookedVia: 'AI call', outcome: { interest: 'hot', note: 'Chose a 3 BHK on the 14th floor, east-facing.', nextStep: 'Negotiation meeting' } },
  { id: 'v7', leadId: 'L13', projectId: 'p1', at: at(now, -12, '10:30'), ownerId: 'e1', status: 'completed', bookedVia: '3D website', outcome: { interest: 'hot', note: 'Came with family; decided on the spot.', nextStep: 'Token and agreement' } },
  { id: 'v8', leadId: 'L7', projectId: 'p1', at: at(now, -4, '12:00'), ownerId: 'e2', status: 'no_show', bookedVia: 'AI call' },
  { id: 'v9', leadId: 'L4', projectId: 'p2', at: at(now, 3, '11:00'), ownerId: 'e3', status: 'scheduled', bookedVia: '3D website' },
];
