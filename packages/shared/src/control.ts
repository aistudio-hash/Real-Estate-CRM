/** Amuwa's control over one shared app: which features a client has, what a client asks for, and a client's own look. Rules and zod schemas. */
import { z } from 'zod';
import type { ID } from './types';
import type { TaskStatus } from './work';

// ── Feature switches ──
/** What can be switched off, with every address it owns. Home, Leads, Projects, Settings and Plan are never on this list. */
export const FEATURES = {
  ai_calling: { label: 'AI calling', about: 'AI calls, their recordings and the voice agent', paths: ['/ai-calling'] },
  inbox: { label: 'Inbox', about: 'WhatsApp, SMS and email chats in one place', paths: ['/inbox'] },
  performance: { label: 'Performance', about: 'How each salesperson is doing', paths: ['/performance'] },
  follow_ups: { label: 'Follow-up cycle', about: 'The day-by-day follow-up of every lead', paths: ['/follow-ups'] },
  automations: { label: 'Automations', about: 'Rules that run by themselves', paths: ['/automations'] },
} as const;
export type Feature = keyof typeof FEATURES;
export const FEATURE_KEYS = Object.keys(FEATURES) as Feature[];
export const ROLLOUT = {
  amuwa: { label: 'Amuwa only', about: 'Only Amuwa sees it, inside a client’s workspace' },
  chosen: { label: 'Chosen clients', about: 'Only the clients you tick' },
  everyone: { label: 'Everyone', about: 'All clients, new ones too' },
} as const;
export type Rollout = keyof typeof ROLLOUT;
export interface FeatureRule { feature: Feature; rollout: Rollout; clientIds: ID[] }
export const featureRuleSchema = z.object({ rollout: z.enum(['amuwa', 'chosen', 'everyone']), clientIds: z.array(z.string()) })
  .refine((r) => r.rollout !== 'chosen' || r.clientIds.length > 0, { path: ['clientIds'], message: 'Tick at least one client, or choose “Amuwa only”' });
export type FeatureRuleInput = z.infer<typeof featureRuleSchema>;

export const clientHas = (rule: FeatureRule | undefined, businessId: ID) => !rule || rule.rollout === 'everyone' || (rule.rollout === 'chosen' && rule.clientIds.includes(businessId));
export const featureAt = (path: string) => FEATURE_KEYS.find((f) => FEATURES[f].paths.some((p) => path === p || path.startsWith(`${p}/`)));
/**
 * Whether this address opens for one client. Without rules (still loading, or not connected yet) nothing is closed.
 * shortcut: hides pages only (demo); the API and the timed jobs must ask the same rule before a switch is used on real clients.
 */
export function featureOpen(rules: FeatureRule[] | undefined, path: string, businessId: ID, isAmuwa: boolean) {
  const feature = featureAt(path), rule = rules?.find((r) => r.feature === feature);
  return !feature || clientHas(rule, businessId) || (isAmuwa && rule?.rollout === 'amuwa');
}

// ── What a client asks for (recharges and website pages have their own lists) ──
export const REQUEST_KIND = { feature: 'New feature', change: 'Change', problem: 'Problem', addon: 'Add-on' } as const;
export type RequestKind = keyof typeof REQUEST_KIND;
export const REQUEST_STAGE = { new: 'New', price: 'Waiting for client’s yes', working: 'In progress', done: 'Done', declined: 'Declined', refused: 'Price not accepted' } as const;
export type RequestStage = keyof typeof REQUEST_STAGE;
/** What the client may see: never a task, its notes or a name from Amuwa's team. */
export interface ClientRequest { id: ID; businessId: ID; kind: RequestKind; title: string; details: string; on: string; stage: RequestStage; price: number | null; reply: string }
export interface AmuwaRequest extends ClientRequest { taskId: ID | null; assigneeId: ID | null }
/** Once there is a task, the task says how far it is: nothing is kept twice. */
export const stageOf = (decided: Exclude<RequestStage, 'working' | 'done'>, task: TaskStatus | undefined): RequestStage => (task ? (task === 'done' ? 'done' : 'working') : decided);

export const requestSchema = z.object({
  kind: z.enum(['feature', 'change', 'problem', 'addon']),
  title: z.string().trim().min(5, 'Say what you need in a few words').max(100, 'Keep it under 100 characters'),
  details: z.string().trim().max(1_500, 'Keep it under 1,500 characters'),
});
export type RequestInput = z.infer<typeof requestSchema>;
export const requestReplySchema = z.object({
  answer: z.enum(['accept', 'price', 'decline']),
  price: z.number({ message: 'Enter the price' }).int('Enter whole rupees').min(1, 'Enter the price').max(10_000_000, 'That is more than ₹1 crore. Check the price').nullable(),
  reply: z.string().trim().max(500, 'Keep it under 500 characters'),
  assigneeId: z.string().min(1).nullable(),
}).refine((r) => r.answer !== 'price' || r.price !== null, { path: ['price'], message: 'Enter the price' })
  // The client may say yes days later, and then the work starts by itself: somebody has to be expecting it.
  .refine((r) => r.answer !== 'price' || !!r.assigneeId, { path: ['assigneeId'], message: 'Choose who does it. The work starts as soon as the client says yes' })
  .refine((r) => r.answer !== 'decline' || r.reply.length >= 5, { path: ['reply'], message: 'Tell the client why, in a sentence' });
export type RequestReplyInput = z.infer<typeof requestReplySchema>;
/** Days to pay for work the client said yes to. */
export const REQUEST_PAY_DAYS = 7;
/** Days to do that work. The date of the task can be changed. */
export const REQUEST_WORK_DAYS = 7;

// ── A client's own look ──
/** Shown to anyone who has the client's sign-in link, so nothing else belongs in here. */
export interface Brand { name: string; colour: string | null; logo: string | null; link: string }
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
export const LOGO_KB = 300;
export const brandSchema = z.object({
  colour: z.string().regex(/^#[0-9a-f]{6}$/i, 'Pick a colour').nullable(),
  // Only ever shown through <img>, where an SVG can't run anything.
  logo: z.string().max(LOGO_KB * 1_400, `Use a logo under ${LOGO_KB} KB`).refine((v) => LOGO_TYPES.some((t) => v.startsWith(`data:${t};base64,`)), 'Use a PNG, JPG, WebP or SVG picture').nullable(),
});
export type BrandInput = z.infer<typeof brandSchema>;
/** The client's part of its sign-in link: "Konkan Realty Partners" is konkan-realty-partners. */
export const linkName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const DARK = '#17181d';
function light(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m) as [number, number]; return (x + 0.05) / (y + 0.05); };
/** Letters on the client's colour: white or near-black, whichever reads better. */
export const textOn = (colour: string) => (contrast('#ffffff', colour) >= contrast(DARK, colour) ? '#ffffff' : DARK);
