/**
 * Zod schemas: the single definition of valid input. Forms use them through react-hook-form,
 * and repositories re-validate at the boundary (as a real API would).
 */
import { z } from 'zod';
import { toE164 } from './phone';

const email = z.string().trim().min(1, 'Enter your email').email('Enter a valid email address');

export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
  remember: z.boolean().optional(),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const mfaSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code') });
export const recoverySchema = z.object({ code: z.string().trim().toUpperCase().regex(/^FMS-[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'Codes look like FMS-XXXX-XXXX') });
/** Real recovery codes: 20 hex digits in four groups (dashes and spaces optional). */
export const realRecoverySchema = z.object({ code: z.string().trim().toLowerCase().regex(/^[0-9a-f]{5}([- ]?[0-9a-f]{5}){3}$/, 'Codes look like 3f9a2-07c1d-b5e48-9a0f3') });
export const forgotSchema = z.object({ email });

export const passwordRules = [
  { id: 'len', label: 'At least 10 characters', test: (v: string) => v.length >= 10 },
  { id: 'num', label: 'A number', test: (v: string) => /\d/.test(v) },
  { id: 'case', label: 'Upper and lower case letters', test: (v: string) => /[a-z]/.test(v) && /[A-Z]/.test(v) },
] as const;
export const resetSchema = z.object({
  password: z.string().refine((v) => passwordRules.every((r) => r.test(v)), 'Password doesn’t meet the rules below'),
  confirm: z.string(),
}).refine((d) => d.password === d.confirm, { path: ['confirm'], message: 'Passwords don’t match' });

/** Accepts how people actually type numbers ("98765 43210", "+91-98765-43210") and stores digits only. */
const indianMobile = z.string().trim().transform((v) => v.replace(/[\s-]/g, '')).pipe(z.string().regex(/^(\+91)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'));
/** A customer's number: an Indian mobile as above, or any other country's number with its code. */
const leadPhone = z.string().trim().refine((v) => toE164(v) !== null, 'Enter a 10-digit Indian mobile, or the number with its country code, like +44 7700 900123');

export const businessSchema = z.object({
  name: z.string().trim().min(2, 'Business name is too short').max(80),
  legalName: z.string().trim().min(2, 'Enter the registered legal name'),
  city: z.string().trim().min(2, 'Enter a city'),
  plan: z.enum(['Standard', 'Growth', 'Enterprise']),
  ownerName: z.string().trim().min(2, 'Enter the owner’s name'),
  ownerEmail: email,
  ownerPhone: indianMobile,
  languages: z.array(z.enum(['Hindi', 'English', 'Marathi', 'Gujarati'])).min(1, 'Pick at least one language'),
});
export type BusinessInput = z.infer<typeof businessSchema>;

export const settingsSchema = z.object({
  platformName: z.string().trim().min(2),
  supportEmail: email,
  defaultLanguage: z.enum(['Hindi', 'English', 'Marathi', 'Gujarati']),
  dataRetentionDays: z.number({ message: 'Enter a number of days' }).int().min(90, 'Minimum 90 days').max(3650, 'Maximum 10 years'),
  enforceMfa: z.boolean(),
  allowWhatsApp: z.boolean(),
  sessionTimeoutMinutes: z.number({ message: 'Enter minutes' }).int().min(5).max(480),
});
export type SettingsInput = z.infer<typeof settingsSchema>;

/* ---------- Project photos: a Google Drive folder ---------- */
/** The folder a Drive link points at, or null when it is anything else. Screens build their addresses from the id, never from the typed link. */
export function driveFolder(link: string): { id: string; key: string | null } | null {
  if (!URL.canParse(link)) return null;
  const url = new URL(link);
  const id = url.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]{10,100})\/?$/)?.[1];
  if (url.protocol !== 'https:' || url.host !== 'drive.google.com' || !id) return null;
  const key = url.searchParams.get('resourcekey');
  return { id, key: key && /^[\w-]{1,100}$/.test(key) ? key : null };
}
/** Empty means no folder. */
export const photosUrlSchema = z.string().trim().max(500, 'This link is too long')
  .refine((v) => !v || driveFolder(v), 'Paste the link of a Google Drive folder. It starts with https://drive.google.com/drive/folders/');

/* ---------- Project wizard: one schema per step, merged for the final submit ---------- */
export const projectBasicsSchema = z.object({
  name: z.string().trim().min(2, 'Project name is too short').max(60),
  status: z.enum(['pre_launch', 'selling', 'sold_out', 'paused']),
  reraId: z.string().trim().min(6, 'Enter the RERA registration number, or “Applied”'),
  possession: z.string().trim().regex(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) 20\d{2}$/, 'Use the format “Dec 2028”'),
  /** Saved on its own once the project exists. */
  photosUrl: photosUrlSchema.optional(),
});
export const projectLocationSchema = z.object({
  locality: z.string().trim().min(2, 'Enter the locality'),
  city: z.string().trim().min(2, 'Enter the city'),
  pincode: z.string().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code'),
});
export const unitTypeSchema = z.object({
  configuration: z.enum(['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot']),
  carpetSqft: z.number({ message: 'Enter carpet area' }).int().min(200, 'Too small').max(10000),
  priceLakh: z.number({ message: 'Enter a price' }).min(5, 'Price is in lakh — at least ₹5 L').max(5000),
  total: z.number({ message: 'Enter units' }).int().min(1).max(5000),
});
export const projectInventorySchema = z.object({ unitTypes: z.array(unitTypeSchema).min(1, 'Add at least one unit type') });
export const projectSchema = z.object({ ...projectBasicsSchema.shape, ...projectLocationSchema.shape, ...projectInventorySchema.shape });
export const PROJECT_STEPS = [
  { id: 'basics', label: 'Basics', fields: Object.keys(projectBasicsSchema.shape) },
  { id: 'location', label: 'Location', fields: Object.keys(projectLocationSchema.shape) },
  { id: 'inventory', label: 'Units & pricing', fields: Object.keys(projectInventorySchema.shape) },
  { id: 'review', label: 'Review', fields: [] as string[] },
] as const;
export type ProjectInput = z.infer<typeof projectSchema>;

/* ---------- Flats: the admin's list, holds and bookings ---------- */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date');
export const flatRowSchema = z.object({
  tower: z.string().trim().max(30, 'Tower name is too long'),
  unitNo: z.string({ message: 'No flat number' }).trim().min(1, 'No flat number').max(12, 'Flat number is too long'),
  floor: z.number({ message: 'Check the floor' }).int('Check the floor').min(-5, 'Check the floor').max(200, 'Check the floor'),
  configuration: z.enum(['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot', 'Shop'], { message: 'Type must be 1, 2, 3 or 4 BHK, Villa, Plot or Shop' }),
  carpetSqft: z.number({ message: 'Check the carpet area' }).int('Check the carpet area').min(50, 'Area is under 50 sq ft').max(1_000_000, 'Check the carpet area'),
  price: z.number({ message: 'Check the price' }).int('Check the price').min(100_000, 'Price is under ₹1 L').max(50_000_000_000, 'Check the price'),
  facing: z.string().trim().max(60, 'Facing is too long'),
  /** Only when the list says so: sold before the FMS, or free. */
  sold: z.boolean().optional(),
});
export type FlatRow = z.infer<typeof flatRowSchema>;
export const flatListSchema = z.object({ rows: z.array(flatRowSchema).min(1, 'The list has no flats').max(2000, 'Send at most 2,000 flats at a time') });
export const flatHoldSchema = z.object({ leadId: z.string().min(1, 'Pick a customer') });
export const flatBookingSchema = z.object({
  leadId: z.string().min(1, 'Pick a customer'),
  price: z.number({ message: 'Enter the agreed price' }).int('Enter whole rupees').min(100_000, 'Price is under ₹1 L').max(50_000_000_000, 'Check the price'),
  soldBy: z.string().min(1, 'Pick a team member'),
  received: z.number({ message: 'Enter the amount, or 0' }).int('Enter whole rupees').min(0, 'Enter the amount, or 0'),
}).refine((d) => d.received <= Math.ceil(d.price * 0.1), { path: ['received'], message: 'Not more than 10% can be taken before the registered agreement' });
export type FlatBookingInput = z.infer<typeof flatBookingSchema>;
export const flatPaymentSchema = z.object({
  amount: z.number({ message: 'Enter the amount received' }).int('Enter whole rupees').positive('Enter the amount received'),
  receivedOn: day,
  note: z.string().trim().max(120, 'Keep the note under 120 characters'),
});
export type FlatPaymentInput = z.infer<typeof flatPaymentSchema>;
export const flatDocumentSchema = z.object({ document: z.enum(['identity', 'booking_form', 'agreement', 'loan_letter'], { message: 'Unknown document' }), received: z.boolean() });
export const flatDueSchema = z.object({ dueOn: day, all: z.boolean() });
export const flatCancelSchema = z.object({ reason: z.string().trim().min(3, 'Say why it is cancelled').max(300, 'Keep the reason under 300 characters') });

/* ---------- Resale property: one home, plot or shop sold by its current owner ---------- */
const resalePropertySchema = z.object({
  configuration: z.enum(['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot', 'Shop']),
  building: z.string().trim().max(80, 'Keep it under 80 characters'),
  name: z.string().trim().min(5, 'Write a title of at least 5 characters').max(60, 'Keep the title under 60 characters'),
  areaSqft: z.number({ message: 'Enter the area' }).int('Enter a whole number').min(50, 'At least 50 sq ft').max(1_000_000, 'Check the area'),
  floor: z.string().trim().max(20, 'Keep it short, like “4” or “Ground”'),
  condition: z.enum(['vacant', 'owner', 'rented']),
  /** Saved on its own once the property exists. */
  photosUrl: photosUrlSchema.optional(),
});
const resaleOwnerSchema = z.object({
  priceLakh: z.number({ message: 'Enter the asking price' }).min(1, 'Price is in lakh, at least ₹1 L').max(5000, 'Check the price: it is in lakh'),
  ownerName: z.string().trim().min(2, 'Enter the owner’s name').max(80),
  ownerPhone: leadPhone,
  ownerNote: z.string().trim().max(500, 'Keep the note under 500 characters'),
});
export const resaleSchema = z.object({ ...resalePropertySchema.shape, ...projectLocationSchema.shape, ...resaleOwnerSchema.shape })
  // `when`: checked with the first step already, while the later steps are still empty.
  .refine((d) => d.configuration === 'Plot' || d.building.length >= 2, { path: ['building'], message: 'Enter the building or society', when: ({ value }) => resalePropertySchema.pick({ configuration: true, building: true }).safeParse(value).success });
export const RESALE_STEPS = [
  { id: 'property', label: 'Property', fields: Object.keys(resalePropertySchema.shape) },
  { id: 'location', label: 'Location', fields: Object.keys(projectLocationSchema.shape) },
  { id: 'owner', label: 'Price & owner', fields: Object.keys(resaleOwnerSchema.shape) },
  { id: 'review', label: 'Review', fields: [] as string[] },
] as const;
export type ResaleInput = z.infer<typeof resaleSchema>;
export const resaleStatusSchema = z.enum(['selling', 'paused', 'sold_out'], { message: 'Unknown status' });
export type ResaleStatus = z.infer<typeof resaleStatusSchema>;
/** The title the form suggests. Buyers read it, so it never holds the flat number or the owner. */
export const resaleTitle = (configuration: string, building: string, locality: string) =>
  [`${configuration} resale`, building.trim() || locality.trim()].filter(Boolean).join(', ').slice(0, 60).trim();

/* ---------- Sprint 4: leads ---------- */
const LEAD_SOURCES = ['3D website', 'Meta Ads', '99acres', 'Google Ads', 'MagicBricks', 'Housing.com', 'Website chat', 'Walk-in', 'Reference', 'WhatsApp', 'Crocodial'] as const;
const optionalLakh = z.union([z.literal(''), z.coerce.number().min(5, 'Budgets start at ₹5 L').max(5000, 'Enter the budget in lakh')]).optional();

const leadFields = z.object({
  customerName: z.string().trim().min(2, 'Enter the customer’s name').max(80),
  phone: leadPhone,
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email address')]).optional(),
  language: z.enum(['', 'Hindi', 'English', 'Marathi', 'Gujarati']), // empty: not known yet
  projectId: z.string().min(1, 'Pick a project'),
  source: z.enum(LEAD_SOURCES),
  ownerId: z.string(),
  propertyType: z.string().max(80, 'Keep the property type under 80 characters').optional(),
  budgetMinLakh: optionalLakh,
  budgetMaxLakh: optionalLakh,
  notes: z.string().max(500, 'Keep notes under 500 characters').optional(),
});
const budgetOrder = <T extends { budgetMinLakh?: number | ''; budgetMaxLakh?: number | '' }>(d: T) =>
  !(typeof d.budgetMinLakh === 'number' && typeof d.budgetMaxLakh === 'number') || d.budgetMaxLakh >= d.budgetMinLakh;
const budgetIssue = { path: ['budgetMaxLakh'], message: 'Maximum must be at least the minimum' };

export const leadSchema = leadFields.refine(budgetOrder, budgetIssue);
/** Editing never changes the phone number: we only hold a masked copy of it. */
export const leadEditSchema = leadFields.omit({ phone: true }).refine(budgetOrder, budgetIssue);
export type LeadEditInput = z.input<typeof leadEditSchema>;
export type LeadInput = z.input<typeof leadSchema>;
export type LeadParsed = z.output<typeof leadSchema>;
export const LEAD_SOURCE_OPTIONS = LEAD_SOURCES;

export const noteSchema = z.object({ body: z.string().trim().min(1, 'Write a note first').max(1000, 'Keep notes under 1000 characters') });
export const taskSchema = z.object({ title: z.string().trim().min(3, 'Describe the task'), due: z.iso.date('Pick a date') });

/* ---------- Sprint 5: inbox, AI agent, automation ---------- */
export const replySchema = z.object({
  body: z.string().trim().max(1000, 'Keep messages under 1000 characters'),
  templateId: z.string().optional(),
}).refine((d) => d.body.length > 0 || !!d.templateId, { path: ['body'], message: 'Write a message or pick a template' });
export type ReplyInput = z.input<typeof replySchema>;

const LANGS = ['Hindi', 'English', 'Marathi', 'Gujarati'] as const;
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time, like 10:00');
export const agentSchema = z.object({
  name: z.string().trim().min(2, 'Give the agent a name').max(30),
  voice: z.enum(['Saanvi · warm', 'Arjun · calm', 'Meera · bright']),
  languages: z.array(z.enum(LANGS)).min(1, 'Pick at least one language'),
  defaultLanguage: z.enum(LANGS),
  greeting: z.string().trim().min(20, 'The greeting should introduce the agent and the business').max(300),
  disclosure: z.string().trim().min(10, 'Callers must be told they are speaking to an AI').max(200)
    .refine((v) => /\bAI\b|artificial|virtual assistant/i.test(v), 'Say clearly that this is an AI or virtual assistant'),
  questions: z.array(z.object({ id: z.string(), text: z.string().trim().min(5, 'Write the question'), field: z.string().trim().min(2, 'Name the field'), required: z.boolean() }))
    .min(1, 'Add at least one question').max(12, 'Keep calls short — 12 questions at most'),
  handoff: z.object({ onRequest: z.boolean(), onNegative: z.boolean(), budgetAboveLakh: z.union([z.literal(''), z.coerce.number().min(10).max(5000)]).optional() }),
  hours: z.object({ start: hhmm, end: hhmm, days: z.array(z.enum(DAYS)).min(1, 'Pick at least one day') }),
  maxAttempts: z.coerce.number().int().min(1).max(5, 'More than 5 attempts feels like spam'),
  respectDnd: z.boolean(),
  recordCalls: z.boolean(),
})
  .refine((d) => d.languages.includes(d.defaultLanguage), { path: ['defaultLanguage'], message: 'The default must be one of the selected languages' })
  .refine((d) => d.hours.end > d.hours.start, { path: ['hours', 'end'], message: 'End time must be after the start time' })
  .refine((d) => d.hours.start >= '09:00' && d.hours.end <= '21:00', { path: ['hours', 'start'], message: 'Calls are allowed only between 09:00 and 21:00' });
export type AgentInput = z.input<typeof agentSchema>;

const step = z.discriminatedUnion('kind', [
  z.object({ id: z.string(), kind: z.literal('wait'), hours: z.coerce.number().min(0.25, 'Wait at least 15 minutes').max(720, 'Wait at most 30 days') }),
  z.object({ id: z.string(), kind: z.literal('whatsapp'), templateId: z.string().min(1, 'Pick a template') }),
  z.object({ id: z.string(), kind: z.literal('ai_call'), goal: z.string().trim().min(5, 'Describe what the call should find out') }),
  z.object({ id: z.string(), kind: z.literal('assign'), ownerId: z.string().min(1) }),
  z.object({ id: z.string(), kind: z.literal('condition'), field: z.enum(['replied', 'qualified', 'budget_known']), ifFalse: z.enum(['continue', 'stop']) }),
  z.object({ id: z.string(), kind: z.literal('move_stage'), stage: z.enum(['acquisition', 'awareness', 'qualification', 'sales_conversation', 'site_visit', 'negotiation', 'booking']) }),
]);
export const automationSchema = z.object({
  name: z.string().trim().min(3, 'Name the automation').max(60),
  description: z.string().trim().max(200).optional(),
  trigger: z.enum(['lead_created', 'stage_changed', 'no_reply', 'site_visit_booked']),
  triggerStage: z.string().optional(),
  steps: z.array(step).min(1, 'Add at least one step').max(20),
})
  .refine((d) => d.steps[0]?.kind !== 'condition', { path: ['steps'], message: 'A check needs something before it — it can’t be the first step' })
  .refine((d) => d.trigger !== 'stage_changed' || !!d.triggerStage, { path: ['triggerStage'], message: 'Pick the stage that starts this automation' })
  .refine((d) => !d.steps.some((s, i) => s.kind === 'ai_call' && d.steps[i - 1]?.kind === 'ai_call'), { path: ['steps'], message: 'Put a wait between two AI calls' });
export type AutomationInput = z.input<typeof automationSchema>;

// ── Sprint 7: website studio, public enquiry, site visits ──
const SECTIONS = ['hero', 'configurations', 'tour3d', 'amenities', 'location', 'assistant', 'enquiry'] as const;
export const websiteSchema = z.object({
  tone: z.enum(['Premium', 'Family', 'Investor']),
  headline: z.string().trim().min(10, 'Write a headline of at least 10 characters').max(80, 'Keep the headline under 80 characters'),
  tagline: z.string().trim().max(160, 'Keep the tagline under 160 characters'),
  sections: z.array(z.enum(SECTIONS)).refine((s) => s.includes('hero') && s.includes('enquiry'), 'The page needs at least the top banner and the enquiry form'),
  languages: z.array(z.enum(LANGS)).min(1, 'Pick at least one language'),
});
export type WebsiteInput = z.input<typeof websiteSchema>;

const ymd = z.iso.date('Pick a date'); // also refuses 31 February
/** Today's date in India, one year on. */
const yearAhead = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).replace(/^\d+/, (y) => String(Number(y) + 1));
/** Visits happen in daylight, when the sales office is open. */
const visitTime = hhmm.refine((t) => t >= '09:00' && t <= '18:30', 'Visits run between 09:00 and 18:30');
export const visitSchema = z.object({
  leadId: z.string().min(1, 'Pick a lead'),
  projectId: z.string().min(1, 'Pick a project'),
  date: ymd.refine((d) => d <= yearAhead(), 'Pick a date within the next year'),
  time: visitTime,
  ownerId: z.string().optional(),
  /** Book although the person who hosts is at another project then (the screen asks first). */
  anyway: z.boolean().optional(),
});
export type VisitInput = z.input<typeof visitSchema>;

export const visitOutcomeSchema = z.object({
  interest: z.enum(['hot', 'warm', 'cold']),
  note: z.string().trim().min(5, 'Write a line about how the visit went').max(500),
  nextStep: z.string().trim().min(3, 'What happens next?').max(120),
});
export type VisitOutcomeInput = z.input<typeof visitOutcomeSchema>;

export const enquirySchema = z.object({
  name: z.string().trim().min(2, 'Enter your name').max(60),
  phone: leadPhone,
  configuration: z.string().min(1, 'Pick a home type'),
  wantsVisit: z.boolean(),
  visitDate: z.union([z.literal(''), ymd]).optional(),
  visitTime: z.union([z.literal(''), visitTime]).optional(),
  consent: z.literal(true, { error: 'Please agree so the team can contact you' }),
}).refine((d) => !d.wantsVisit || (!!d.visitDate && !!d.visitTime), { path: ['visitDate'], message: 'Pick a date and time for your visit' });
export type EnquiryInput = z.input<typeof enquirySchema>;

// ── Sprint 8: team, business settings ──
export const inviteSchema = z.object({
  name: z.string().trim().min(2, 'Enter their name').max(60),
  email,
  role: z.enum(['business_admin', 'sales_manager', 'sales_executive']),
});
export type InviteInput = z.input<typeof inviteSchema>;

export const teamSettingsSchema = z.object({
  rule: z.enum(['round_robin', 'by_project', 'manual']),
  maxOpenLeads: z.number({ message: 'Enter a number' }).int().min(10, 'At least 10').max(500, 'At most 500'),
});
export type TeamSettingsInput = z.input<typeof teamSettingsSchema>;

export const businessSettingsSchema = z.object({
  displayName: z.string().trim().min(2, 'Enter the business name').max(80),
  legalName: z.string().trim().min(2, 'Enter the registered legal name'),
  // GSTIN: 2-digit state code, PAN, entity number, Z, check character. It and the support number may stay empty.
  gstin: z.string().trim().toUpperCase().regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/, 'GSTIN has 15 characters, like 27ABCDE1234F1Z5'),
  supportPhone: z.string().trim().pipe(z.union([z.literal(''), indianMobile])),
  officeStart: hhmm, officeEnd: hhmm,
  quietStart: hhmm, quietEnd: hhmm,
  languages: z.array(z.enum(LANGS)).min(1, 'Pick at least one language'),
  notifyNewLead: z.boolean(), notifyVisitBooked: z.boolean(), dailySummary: z.boolean(),
})
  .refine((d) => d.officeEnd > d.officeStart, { path: ['officeEnd'], message: 'Closing time must be after opening time' })
  // India's telemarketing rules: no promotional calls before 09:00 or after 21:00, so quiet hours must cover that.
  .refine((d) => d.quietStart <= '21:00' && d.quietEnd >= '09:00' && d.quietStart > d.quietEnd, { path: ['quietStart'], message: 'Quiet hours must cover at least 21:00 to 09:00' });
export type BusinessSettingsInput = z.input<typeof businessSettingsSchema>;

/* ---------- Project photos and videos ---------- */
/** The kinds of file a project accepts, with the ending each is stored under. The storage bucket has the same list and limit. */
export const MEDIA_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' } as const;
export const MEDIA_MAX_MB = 50;
export const mediaFileSchema = z.object({
  type: z.enum(Object.keys(MEDIA_TYPES) as (keyof typeof MEDIA_TYPES)[], 'Use a JPG, PNG or WebP photo, or an MP4, MOV or WebM video'),
  size: z.number().positive('This file is empty').max(MEDIA_MAX_MB * 1024 * 1024, `The file is larger than ${MEDIA_MAX_MB} MB`),
});

/* ---------- Backend phase 1 ---------- */
const STAGE_IDS = ['acquisition', 'awareness', 'qualification', 'sales_conversation', 'site_visit', 'negotiation', 'booking'] as const;
export const stageMoveSchema = z.object({ to: z.enum(STAGE_IDS, 'Pick a stage') });
export const qualificationSchema = z.object({
  value: z.enum(['qualified', 'not_qualified', 'in_progress'], 'Pick Qualified or Not a fit'),
  /** Kept only for a lead that is Not a fit. */
  reason: z.string().trim().max(120, 'Keep the reason under 120 characters').optional(),
});
export type QualificationInput = z.infer<typeof qualificationSchema>;
export const assignSchema = z.object({
  ids: z.array(z.guid()).min(1, 'Pick at least one lead'),
  ownerId: z.guid('Pick a team member').nullable(),
});
