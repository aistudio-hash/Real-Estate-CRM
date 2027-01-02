/**
 * What a project's website needs: one list that makes the form, the check on the server and the "still missing" list.
 * Everything may be saved half done. The project's own name, RERA number, homes and prices are not here; they stay on the project.
 */
import { z } from 'zod';
import { toE164 } from './phone';
import { projectBasicsSchema, projectLocationSchema, unitTypeSchema } from './schemas';

type Field = { key: string; label: string; type?: 'long' | 'url' | 'map' | 'phone' | 'date'; max?: number; hint?: string; example?: string };
export const WEBSITE_GROUPS = [
  { title: 'Needed for the website', needed: true, fields: [
    { key: 'developer', label: 'Builder or developer name', example: 'e.g. Aaranya Developers' },
    { key: 'description', label: 'What makes it special', type: 'long', max: 2000, hint: 'Two or three sentences a buyer would like to read.' },
    { key: 'address', label: 'Full address', type: 'long', max: 400 },
    { key: 'mapUrl', label: 'Google Maps link', type: 'map', hint: 'Open the place in Google Maps, press Share, and copy the link.' },
    { key: 'phone', label: 'Phone number on the website', type: 'phone' },
    { key: 'whatsapp', label: 'WhatsApp number', type: 'phone' },
  ] },
  { title: 'About the project', fields: [
    { key: 'amenities', label: 'Amenities', type: 'long', max: 2000, hint: 'One on each line.', example: 'e.g. Swimming pool' },
    { key: 'specifications', label: 'Flooring, kitchen, fittings and lifts', type: 'long', max: 3000, hint: 'One on each line.' },
    { key: 'size', label: 'Towers, floors, homes and land', example: 'e.g. 3 towers, 24 floors, 280 homes, 4 acres' },
    { key: 'parking', label: 'Parking', example: 'e.g. One covered space for each home' },
    { key: 'progress', label: 'Construction now', example: 'e.g. Tower A, 12th floor' },
  ] },
  { title: 'Nearby places', fields: [
    { key: 'nearby', label: 'Nearby places', type: 'long', max: 2000, hint: 'One on each line, with the real distance or time.', example: 'e.g. Kharghar station, 8 min by car' },
  ] },
  { title: 'Site office', fields: [
    { key: 'officeAddress', label: 'Site office address', type: 'long', max: 400 },
    { key: 'officeHours', label: 'Visiting hours', example: 'e.g. Every day, 10 AM to 6 PM' },
  ] },
  { title: 'Price and payment', fields: [
    { key: 'priceNotes', label: 'What the price does not include', type: 'long', max: 1000, example: 'e.g. GST, stamp duty and registration' },
    { key: 'priceDate', label: 'Prices are correct as of', type: 'date' },
    { key: 'paymentPlan', label: 'Payment plan and booking amount', type: 'long', max: 2000 },
    { key: 'banks', label: 'Banks that give loans', example: 'e.g. SBI, HDFC Bank' },
    { key: 'offers', label: 'Offers', type: 'long', max: 1000, hint: 'With the day each one ends.' },
  ] },
  { title: 'More for the website', fields: [
    { key: 'reraUrl', label: 'Project page on the MahaRERA website', type: 'url' },
    { key: 'videoUrl', label: 'Video link', type: 'url' },
    { key: 'tourUrl', label: '3D tour link', type: 'url' },
    { key: 'builderStory', label: 'About the builder', type: 'long', max: 2000, hint: 'Years of work and finished projects.' },
    { key: 'faqs', label: 'Questions buyers ask, with answers', type: 'long', max: 5000 },
  ] },
  { title: 'Your wishes for the website', fields: [
    { key: 'languages', label: 'Languages', example: 'e.g. English, Hindi' },
    { key: 'colours', label: 'Colours', example: 'e.g. Dark green and cream' },
    { key: 'likes', label: 'Websites you like', type: 'long', max: 1000, hint: 'One link on each line.' },
    { key: 'neededBy', label: 'Needed by', type: 'date' },
  ] },
] as const satisfies readonly { title: string; needed?: boolean; fields: readonly Field[] }[];

export type WebsiteText = (typeof WEBSITE_GROUPS)[number]['fields'][number]['key'];
export type WebsiteDetails = Record<WebsiteText, string> & { reraPending: boolean; rightsConfirmed: boolean };
const FIELDS: readonly Field[] = WEBSITE_GROUPS.flatMap((g): readonly Field[] => g.fields);

/** A link to one place; the front page of Google Maps does not help a buyer. */
const MAP_LINK = /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.[a-z.]+\/maps[/?]|maps\.google\.[a-z.]+\/)[^\s<>"]+$/;
function rule(f: Field) {
  const text = z.string().trim().max(f.max ?? 300, `Use at most ${f.max ?? 300} letters`).default('');
  const check = (ok: (v: string) => boolean, message: string) => text.refine((v) => !v || ok(v), message);
  if (f.type === 'url') return check((v) => /^https:\/\/[^\s<>"]+$/.test(v), 'Enter a link that starts with https://');
  if (f.type === 'map') return check((v) => MAP_LINK.test(v), 'Open the exact place in Google Maps, press Share, and paste that link');
  if (f.type === 'phone') return check((v) => toE164(v) !== null, 'Enter a 10-digit Indian mobile, or the number with its country code');
  if (f.type === 'date') return check((v) => /^\d{4}-\d{2}-\d{2}$/.test(v), 'Pick a date');
  return text;
}
export const websiteDetailsSchema = z.object({
  ...(Object.fromEntries(FIELDS.map((f) => [f.key, rule(f)])) as Record<WebsiteText, ReturnType<typeof rule>>),
  reraPending: z.boolean().default(false), rightsConfirmed: z.boolean().default(false),
});

/* ---------- Files ---------- */
export type KindInfo = { label: string; hint: string; many?: boolean; pdf?: boolean; video?: boolean };
export const FILE_KINDS = {
  main_photo: { label: 'Main photo', hint: 'The first picture buyers see.' },
  photo: { label: 'Photos', hint: 'At least 5: outside, inside, amenities, view.', many: true },
  video: { label: 'Videos', hint: 'MP4, MOV or WebM.', many: true, video: true },
  floor_plan: { label: 'Floor plans', hint: 'One for each home type.', many: true, pdf: true },
  master_plan: { label: 'Master plan', hint: 'The whole site from above.', pdf: true },
  logo: { label: 'Logo', hint: 'Of the project or the builder.' },
  rera_qr: { label: 'MahaRERA QR code', hint: 'From the RERA certificate.' },
  brochure: { label: 'Brochure', hint: 'PDF or picture.', pdf: true },
  price_sheet: { label: 'Price sheet', hint: 'PDF or picture.', pdf: true },
} as const satisfies Record<string, KindInfo>;
export type FileKind = keyof typeof FILE_KINDS;
export const PHOTO_LABELS = ['Outside', 'Inside', 'Amenity', 'View', 'Construction'] as const;
export const PHOTO_SOURCES = { real: 'Real photo', render: 'Computer picture', sample: 'Sample, not this project' } as const;
export type ProjectFile = { id: string; kind: FileKind; label: string; source: '' | keyof typeof PHOTO_SOURCES; name: string; mimeType: string; sizeBytes: number; url: string };
export type ProjectWebsiteInfo = { details: Partial<WebsiteDetails>; files: ProjectFile[]; requests: WebsiteRequest[] };

/** The kinds of file taken, with the ending each is stored under. The storage bucket has the same list and limit. */
export const FILE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
export const MAX_FILE_MB = 50;
/** What the file picker offers for one kind. */
export const typesFor = (k: KindInfo) => Object.keys(FILE_TYPES).filter((t) => k.video ? t.startsWith('video/') : t.startsWith('image/') || (k.pdf && t === 'application/pdf'));
export const projectFileSchema = z.object({
  kind: z.enum(Object.keys(FILE_KINDS) as [FileKind, ...FileKind[]]),
  name: z.string().trim().min(1).max(200),
  mimeType: z.string(),
  sizeBytes: z.number().int().positive('This file is empty').max(MAX_FILE_MB * 1024 * 1024, `This file is larger than ${MAX_FILE_MB} MB`),
}).superRefine((f, ctx) => {
  const k: KindInfo = FILE_KINDS[f.kind];
  if (!typesFor(k).includes(f.mimeType))
    ctx.addIssue({ code: 'custom', message: k.video ? 'Use an MP4, MOV or WebM video' : `Use a JPG, PNG or WebP picture${k.pdf ? ', or a PDF' : ''}. An iPhone photo (HEIC) has to be saved as JPG first` });
});
export type ProjectFileInput = z.infer<typeof projectFileSchema>;
export const projectFileNoteSchema = z.object({ label: z.string().trim().max(60), source: z.enum(['', 'real', 'render', 'sample']) });
export type ProjectFileNote = z.infer<typeof projectFileNoteSchema>;

/** What must be there before the website team can start, in plain words. Empty when nothing is missing. */
export function missingForWebsite(d: Partial<WebsiteDetails>, files: Pick<ProjectFile, 'kind' | 'source'>[]): string[] {
  const pictures = files.filter((f) => f.kind === 'main_photo' || f.kind === 'photo');
  const checks: [boolean, string][] = [
    [!!d.developer?.trim(), 'Builder or developer name'],
    [!!d.description?.trim(), 'What makes it special'],
    [!!d.address?.trim(), 'Full address'],
    [!!d.mapUrl?.trim(), 'Google Maps link'],
    [!!d.phone?.trim(), 'Phone number on the website'],
    [!!d.whatsapp?.trim(), 'WhatsApp number'],
    [files.some((f) => f.kind === 'rera_qr') || !!d.reraPending, 'MahaRERA QR code, or the tick that it is not registered yet'],
    [files.some((f) => f.kind === 'main_photo'), 'Main photo'],
    [files.filter((f) => f.kind === 'photo').length >= 5, 'At least 5 more photos'],
    [pictures.every((f) => f.source !== ''), 'For each photo: real, computer picture or sample'],
    [!!d.rightsConfirmed, 'The tick that you may use the photos and the details are correct'],
  ];
  return checks.filter(([ok]) => !ok).map(([, text]) => text);
}
export const WEBSITE_CHECKS = 11;

/* ---------- The request to the website team, and changes after it ---------- */
export const projectChangeSchema = z.object({ ...projectBasicsSchema.shape, ...projectLocationSchema.shape,
  /** The starting price of each home type. Empty when the prices come from the list of flats. */
  prices: z.array(z.object({ id: z.string(), priceLakh: unitTypeSchema.shape.priceLakh })).default([]), note: z.string().trim().max(1000, 'Use at most 1,000 letters').default('') });
export type ProjectChange = z.output<typeof projectChangeSchema>;
export const PROJECT_FIELDS = { name: 'Project name', status: 'Sales status', reraId: 'RERA registration', possession: 'Possession', locality: 'Locality', city: 'City', pincode: 'PIN code' } as const;

/** queued: saved here, the website team does not have it yet. */
export type WebsiteRequestStatus = 'queued' | 'sent' | 'working' | 'done';
export type WebsiteChange = { field: string; old: string; new: string };
export type WebsiteRequest = { id: string; kind: 'new' | 'change'; status: WebsiteRequestStatus; changes: WebsiteChange[]; note: string; by: string; at: string };
/** The same request as the website team sees it, across all businesses. */
export type PlatformWebsiteRequest = WebsiteRequest & { business: string; projectId: string; project: string; websiteUrl: string };
export const websiteRequestUpdateSchema = z.object({ status: z.enum(['queued', 'working', 'done']), url: z.string().trim().max(500).default('') });
export type WebsiteRequestUpdate = z.input<typeof websiteRequestUpdateSchema>;

const LABELS: Record<string, string> = { ...PROJECT_FIELDS, ...Object.fromEntries(FIELDS.map((f) => [f.key, f.label])), files: 'Photos and papers', reraPending: 'Not registered with MahaRERA yet', rightsConfirmed: 'Details confirmed' };
/** A price is noted as "price:2 BHK, 700 sq ft", in rupees. */
export const changeLabel = (field: string) => field.startsWith('price:') ? `Price of ${field.slice(6)}` : LABELS[field] ?? field;

/** Adds new changes to a request the team has not started: the first old value and the last new one count. The database does the same (private.website_change). */
export function mergeChanges(had: WebsiteChange[], more: WebsiteChange[]): WebsiteChange[] {
  const out = [...had];
  for (const c of more) {
    const i = c.field === 'files' ? -1 : out.findIndex((x) => x.field === c.field);
    if (i < 0) out.push(c); else out[i] = { ...c, old: out[i]!.old };
  }
  return out.filter((c) => c.field === 'files' || c.old !== c.new);
}
