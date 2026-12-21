/**
 * Website studio and public-site rules: the "AI" copy draft and the property assistant.
 * Simulated: both are deterministic templates over the project's own data, so nothing is invented
 * that the developer hasn't entered (prices, possession, amenities). A real model replaces these later
 * and must keep the same rule: answer only from project data, hand anything else to a person.
 */
import type { AssistantReply, ProjectDetail, WebsiteSection, WebsiteTone } from './types';
import { formatINR } from '@/lib/format';

export const SECTION_LABEL: Record<WebsiteSection, string> = {
  hero: 'Top banner', configurations: 'Homes and prices', tour3d: '3D building view', amenities: 'Amenities',
  location: 'Location', assistant: 'AI assistant', enquiry: 'Enquiry and visit booking',
};
export const ALL_SECTIONS = Object.keys(SECTION_LABEL) as WebsiteSection[];

export function draftCopy(p: ProjectDetail, tone: WebsiteTone): { headline: string; tagline: string } {
  const homes = p.configurations.join(' and ');
  const from = formatINR(p.startingPrice);
  if (tone === 'Investor') return { headline: `${p.name}: ${homes} in ${p.locality}`, tagline: `From ${from}. RERA ${p.reraId}, possession ${p.possession}. A growing address with steady rental demand.` };
  if (tone === 'Family') return { headline: `Room to grow at ${p.name}`, tagline: `${homes} homes in ${p.locality}, ${p.city}, from ${from}. Ready by ${p.possession}.` };
  return { headline: `${p.name}, ${p.locality}`, tagline: `Considered ${homes} residences from ${from}. Possession ${p.possession}.` };
}

const has = (q: string, ...words: string[]) => words.some((w) => q.includes(w));

/** What the assistant reads: a CRM project, or the public facts a landing page gets from GET /landing/:projectId/slots. */
export type LandingFacts = Pick<ProjectDetail, 'name' | 'locality' | 'city' | 'possession' | 'reraId' | 'amenities' | 'configurations'> & {
  unitTypes: Pick<ProjectDetail['unitTypes'][number], 'configuration' | 'carpetSqft' | 'price' | 'available'>[];
};

/** Keyword-matched answers from the project record; anything unknown (loans included) goes to the sales team. */
export function assistantAnswer(question: string, p: LandingFacts): AssistantReply {
  const q = question.toLowerCase();
  const bhk = q.match(/(\d)\s*bhk/)?.[1];
  if (bhk || has(q, 'price', 'cost', 'rate', 'budget', 'kitna', 'कीमत')) {
    const units = bhk ? p.unitTypes.filter((u) => u.configuration.startsWith(bhk)) : p.unitTypes;
    if (!units.length && !bhk) return { text: 'The team will share the current price sheet. Leave your number, or book a visit to see the homes.', suggestVisit: true };
    if (!units.length) return { text: `${p.name} has ${p.configurations.join(', ')} homes. There is no ${bhk} BHK here, but the team can suggest a similar project.`, suggestVisit: false };
    return { text: units.map((u) => `${u.configuration}: ${u.carpetSqft} sq ft carpet, from ${formatINR(u.price)} (${u.available} available)`).join('. ') + '. Final prices are on the cost sheet the team shares.', suggestVisit: true };
  }
  if (has(q, 'possession', 'ready', 'handover', 'when')) return { text: `Possession is planned for ${p.possession}. RERA registration: ${p.reraId}.` };
  if (has(q, 'amenit', 'gym', 'pool', 'club', 'park')) return { text: p.amenities.length ? `Amenities include ${p.amenities.join(', ')}.` : 'The amenity list is being finalised; the team can share the plan.' };
  if (has(q, 'where', 'location', 'address', 'station', 'metro')) return { text: `${p.name} is at ${p.locality}, ${p.city}.`, suggestVisit: true };
  if (has(q, 'visit', 'see', 'tour', 'show')) return { text: 'Happy to arrange that. Pick a date and time below and the team will confirm.', suggestVisit: true };
  return { text: 'I don’t have that detail. I’ll pass your question to the sales team, who usually reply within an hour.' };
}
