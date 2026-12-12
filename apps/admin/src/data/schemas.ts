/**
 * Zod schemas: the single definition of valid input. Forms use them through react-hook-form,
 * and repositories re-validate at the boundary (as a real API would).
 */
import { z } from 'zod';

const email = z.string().trim().min(1, 'Enter your email').email('Enter a valid email address');

export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password'),
  remember: z.boolean().optional(),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const mfaSchema = z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code') });
export const recoverySchema = z.object({ code: z.string().trim().toUpperCase().regex(/^FMS-[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'Codes look like FMS-XXXX-XXXX') });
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

/* ---------- Project wizard: one schema per step, merged for the final submit ---------- */
export const projectBasicsSchema = z.object({
  name: z.string().trim().min(2, 'Project name is too short').max(60),
  status: z.enum(['pre_launch', 'selling', 'sold_out', 'paused']),
  reraId: z.string().trim().min(6, 'Enter the RERA registration number, or “Applied”'),
  possession: z.string().trim().regex(/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) 20\d{2}$/, 'Use the format “Dec 2028”'),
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

/* ---------- Sprint 4: leads ---------- */
const LEAD_SOURCES = ['3D website', 'Meta Ads', '99acres', 'Google Ads', 'MagicBricks', 'Housing.com', 'Website chat', 'Walk-in', 'Reference'] as const;
const optionalLakh = z.union([z.literal(''), z.coerce.number().min(5, 'Budgets start at ₹5 L').max(5000, 'Enter the budget in lakh')]).optional();

const leadFields = z.object({
  customerName: z.string().trim().min(2, 'Enter the customer’s name').max(80),
  phone: indianMobile,
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email address')]).optional(),
  language: z.enum(['Hindi', 'English', 'Marathi', 'Gujarati']),
  projectId: z.string().min(1, 'Pick a project'),
  source: z.enum(LEAD_SOURCES),
  ownerId: z.string(),
  propertyType: z.string().optional(),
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
export const taskSchema = z.object({ title: z.string().trim().min(3, 'Describe the task'), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date') });
