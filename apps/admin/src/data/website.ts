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

/** The answer to a visit request; the landing chat swaps it for the free times. */
export const VISIT_ANSWER: AssistantReply = { text: 'Happy to arrange that. Pick a date and time below and the team will confirm.', suggestVisit: true };
const has = (q: string, ...words: string[]) => words.some((w) => q.includes(w));

/** What the assistant reads: a CRM project, or the public facts a landing page gets from GET /landing/:projectId/slots. */
export type LandingFacts = Pick<ProjectDetail, 'name' | 'locality' | 'city' | 'possession' | 'reraId' | 'amenities' | 'configurations'> & {
  unitTypes: Pick<ProjectDetail['unitTypes'][number], 'configuration' | 'carpetSqft' | 'price' | 'available'>[];
};

/** True when someone asks to visit or names a time for it ("when can I visit?", "today at 5 PM"). */
const wantsVisit = (question: string) =>
  /visit|appointment|\bslots?\b|\bbook\b|\b(today|tomorrow|(mon|tues|wednes|thurs|fri|satur|sun)day)\b|\b\d{1,2}([:.]\d\d)?\s*(am|pm)\b/i.test(question);

/** Everyday chat ("what's your name?", "hi", "thanks"), or null. It says openly that it is automated. */
export function smallTalk(question: string, project: string): AssistantReply | null {
  const q = question.toLowerCase().trim();
  if (/\b(are|r) (you|u)\b.*\b(bot|robot|ai|human|real|person)\b|\bis (this|it) (an? )?(bot|robot|ai|human|real person)\b/.test(q)) return { text: `I’m an automated assistant for ${project}, not a person. I answer from the project’s own details.` };
  if (/\b(your|ur)\b.*\bname\b|\bnaam\b|\bwho (are|r) (you|u)\b|\bwho is this\b|about yourself/.test(q)) return { text: `I’m the ${project} assistant, an automated chat. What would you like to know about the project?` };
  if (/\bhow (are|r) (you|u)\b|\bhow('s| is) it going\b/.test(q)) return { text: `Doing well, thank you! What would you like to know about ${project}?` };
  if (/\bwhat (can|do) (you|u) do\b|\b(can|could) (you|u) help( me)?\W*$|^help\W*$/.test(q)) return { text: `I can tell you about homes and prices, amenities, location and possession at ${project}, and book your site visit.` };
  if (/^(hi+|hello|hey+|hii+|namaste|good (morning|afternoon|evening))( there)?\W*$|\bmy name is\b/.test(q)) return { text: `Hello! What would you like to know about ${project}?` };
  if (/^(ok(ay)?|great|nice|cool|(good)?bye)\W*$|\bthank(s| you)\b|\bthx\b/.test(q)) return { text: 'You’re welcome! Ask me anything else about the project, any time.' };
  return null;
}

/** Keyword-matched answers from the project record. `askTeam` marks what only the sales team can answer (loans included). */
export function assistantAnswer(question: string, p: LandingFacts): AssistantReply {
  const q = question.toLowerCase();
  const bhk = q.match(/(\d)\s*bhk/)?.[1];
  if (bhk || has(q, 'price', 'cost', 'rate', 'budget', 'kitna', 'कीमत')) {
    const units = bhk ? p.unitTypes.filter((u) => u.configuration.startsWith(bhk)) : p.unitTypes;
    if (!units.length && !bhk) return { text: 'The team will share the current price sheet. Leave your number, or book a visit to see the homes.', suggestVisit: true };
    if (!units.length) return { text: `${p.name} has ${p.configurations.join(', ')} homes. There is no ${bhk} BHK here, but the team can suggest a similar project.`, suggestVisit: false };
    return { text: units.map((u) => `${u.configuration}: ${u.carpetSqft} sq ft carpet, from ${formatINR(u.price)} (${u.available} available)`).join('. ') + '. Final prices are on the cost sheet the team shares.', suggestVisit: true };
  }
  if (wantsVisit(q)) return VISIT_ANSWER; // before 'when', so "when can I visit?" isn't read as possession
  if (has(q, 'possession', 'ready', 'handover', 'when')) return { text: `Possession is planned for ${p.possession}. RERA registration: ${p.reraId}.` };
  if (/\brera\b/.test(q)) return { text: `RERA registration: ${p.reraId}.` };
  if (has(q, 'amenit', 'gym', 'pool', 'club', 'park')) return { text: p.amenities.length ? `Amenities include ${p.amenities.join(', ')}.` : 'The amenity list is being finalised; the team can share the plan.' };
  if (has(q, 'where', 'location', 'address', 'station', 'metro')) return { text: `${p.name} is at ${p.locality}, ${p.city}.`, suggestVisit: true };
  if (has(q, 'see', 'tour', 'show')) return VISIT_ANSWER;
  const chat = smallTalk(q, p.name);
  if (chat) return chat;
  if (/\b(loan|emi|finance|discount|offers?)\b/.test(q)) return { text: 'Loans, EMI and offers depend on your case, so our sales team answers those.', askTeam: true };
  if (/\b(talk|speak|contact|call me|phone number|agent|human|person)\b/.test(q)) return { text: 'Sure. Our sales team can call you.', askTeam: true };
  return { text: `I don’t know that one. I can help with prices, homes, amenities, location, possession and site visits at ${p.name}. If it is about the project, our sales team can answer it.`, askTeam: true };
}
