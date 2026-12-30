/**
 * The client onboarding form (/client-onboarding): its questions, and what counts as answered. The form, the Super Admin's view and the
 * API all read this one list. It asks only what setup can't start without (owner's request); the rest is asked later, in person.
 * Answers are kept flat: the key "proj.p.2.n" is the name of project 2.
 */
import { z } from 'zod';
import { toE164 } from './phone';

const YES_NO = ['Yes', 'No'], LANGUAGES = ['Hindi', 'English', 'Marathi', 'Gujarati'];
const SOURCES = ['99acres', 'MagicBricks', 'Housing.com', 'Facebook and Instagram ads', 'Google Ads', 'Own website', 'Other'];

/** The kinds of file the form takes, by ending. The storage bucket has the same list and limit. */
export const ONBOARDING_FILES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  pdf: 'application/pdf', csv: 'text/csv', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const PHOTOS = '.jpg,.jpeg,.png,.webp', SHEETS = '.xlsx,.xls,.csv';

export interface OnboardingFile { f: string; n: string }
export type OnboardingValue = string | string[] | OnboardingFile[];
export interface OnboardingAnswers { v: Record<string, OnboardingValue>; later: Record<string, boolean>; ids: Record<string, number[]> }
export const emptyAnswers = (): OnboardingAnswers => ({ v: {}, later: {}, ids: {} });

type Get = (key: string) => OnboardingValue | undefined;
export interface OnboardingField {
  k: string; label: string;
  type: 'text' | 'long' | 'email' | 'mobile' | 'phone' | 'gst' | 'one' | 'many' | 'file' | 'rows';
  /** Needed before setup starts. */
  needed?: boolean;
  /** Can't be put off with "I don't have this yet". */
  noLater?: boolean;
  options?: string[]; hint?: string; placeholder?: string; accept?: string; wide?: boolean;
  when?: (get: Get) => boolean;
  /** For rows: what one is called and its questions. */
  row?: string; fields?: OnboardingField[];
}
export interface OnboardingSection { id: string; title: string; intro: string; goesTo: string; fields: OnboardingField[] }

type Extra = Partial<OnboardingField>;
const field = (k: string, label: string, type: OnboardingField['type'] = 'text', extra: Extra = {}): OnboardingField => ({ k, label, type, ...extra });
const need = (k: string, label: string, type: OnboardingField['type'] = 'text', extra: Extra = {}) => field(k, label, type, { needed: true, ...extra });
const wide: Extra = { wide: true };
const builder = (get: Get) => get('kind') !== 'Resale property';

export const ONBOARDING: OnboardingSection[] = [
  { id: 'biz', title: 'Your business', intro: 'Who you are and how we reach you.', goesTo: 'Business settings', fields: [
    need('name', 'Business name', 'text', { noLater: true }), need('city', 'City', 'text', { noLater: true }),
    need('type', 'What kind of business are you?', 'one', { ...wide, options: ['Builder', 'Mandate firm', 'Channel partner', 'Resale broker'] }),
    need('owner', 'Owner’s name'), need('omob', 'Owner’s mobile', 'mobile'), need('omail', 'Owner’s email', 'email'),
    field('phone', 'Phone number home buyers can call', 'phone'), field('gst', 'GST number', 'gst')] },
  { id: 'proj', title: 'Your projects', intro: 'Just the basics of each project or property. Brochures and price sheets you already have save you the typing.', goesTo: 'Projects page', fields: [
    need('p', 'Projects', 'rows', { ...wide, row: 'project', fields: [
      need('kind', 'What are you adding?', 'one', { ...wide, options: ['Builder project', 'Resale property'] }),
      need('n', 'Name'), need('area', 'Area and city', 'text', { placeholder: 'Kharghar, Navi Mumbai' }),
      need('price', 'Flat types and prices', 'text', { placeholder: '2 BHK ₹85 L, 3 BHK ₹1.2 Cr' }),
      field('rera', 'RERA number', 'text', { when: builder }),
      field('files', 'Brochure, price sheet, photos and videos', 'file', { ...wide, accept: `.pdf,${PHOTOS},.mp4,.mov,.webm,${SHEETS}` })] })] },
  { id: 'work', title: 'How you work', intro: 'A few choices, and you are done.', goesTo: 'Lead sources, Team, WhatsApp and AI calling', fields: [
    need('src', 'Where do your leads come from?', 'many', { ...wide, options: SOURCES }),
    need('wa', 'WhatsApp Business number', 'mobile'), need('share', 'How are leads shared in your team?', 'one', { options: ['In turns', 'By a manager'] }),
    need('ai', 'Should the AI call new leads automatically?', 'one', { options: YES_NO }), field('lang', 'Languages your customers speak', 'many', { options: LANGUAGES }),
    field('team', 'Who else needs a login?', 'long', { ...wide, placeholder: 'One person per line: name, mobile, manager or salesperson' }),
    field('note', 'Anything else we should know?', 'long', wide)] },
];

export const isFilled = (v: OnboardingValue | undefined) => (Array.isArray(v) ? v.length > 0 : !!v?.trim());

const FORMATS: Partial<Record<OnboardingField['type'], [(v: string) => boolean, string]>> = {
  email: [(v) => z.string().email().safeParse(v).success, 'Enter a full email address, like name@company.com.'],
  mobile: [(v) => toE164(v) !== null, 'Enter a 10-digit mobile number.'],
  phone: [(v) => /^\+?\d{8,14}$/.test(v.replace(/[\s()-]/g, '')), 'Enter the phone number with its area code.'],
  gst: [(v) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(v), 'A GST number has 15 letters and digits.'],
};
/** What is wrong with a typed answer, or nothing. An empty one is never wrong, only missing. */
export function answerError(f: OnboardingField, v: OnboardingValue | undefined): string {
  const format = FORMATS[f.type];
  return !format || typeof v !== 'string' || !v.trim() || format[0](v.trim()) ? '' : format[1];
}

export const isShown = (a: OnboardingAnswers, prefix: string, f: OnboardingField) => !f.when || f.when((k) => a.v[prefix + k]);
export const rowsOf = (a: OnboardingAnswers, f: OnboardingField, key: string): [id: string, title: string][] =>
  (a.ids[key] ?? []).map((i, n) => [String(i), String(a.v[`${key}.${i}.n`] || `${f.row![0]!.toUpperCase()}${f.row!.slice(1)} ${n + 1}`)]);

export interface OnboardingLine { key: string; label: string; group: string; field: OnboardingField; value?: OnboardingValue; state: 'ok' | 'missing' | 'later' | 'none' }
/** Every question of a section as one flat list, with its answer and state. */
export function linesOf(a: OnboardingAnswers, s: OnboardingSection): OnboardingLine[] {
  const out: OnboardingLine[] = [];
  const add = (prefix: string, f: OnboardingField, group: string) => {
    if (!isShown(a, prefix, f)) return;
    const key = prefix + f.k, value = a.v[key], line = { key, label: f.label, group, field: f };
    if (a.later[key]) { out.push({ ...line, state: 'later' }); return; }
    if (f.type !== 'rows') { out.push({ ...line, value, state: isFilled(value) ? (answerError(f, value) ? 'missing' : 'ok') : f.needed ? 'missing' : 'none' }); return; }
    const rows = rowsOf(a, f, key);
    if (!rows.length && f.needed) out.push({ ...line, state: 'missing' });
    for (const [id, title] of rows) for (const x of f.fields!) add(`${key}.${id}.`, x, title);
  };
  for (const f of s.fields) add(`${s.id}.`, f, '');
  return out;
}
/** How far a section, or the whole form, is. An optional answer counts only while it is wrong. */
export function tally(a: OnboardingAnswers, s?: OnboardingSection) {
  const lines = (s ? [s] : ONBOARDING).flatMap((x) => linesOf(a, x)).filter((l) => l.field.needed || l.state === 'missing');
  const count = (state: OnboardingLine['state']) => lines.filter((l) => l.state === state).length;
  const ok = count('ok');
  return { all: lines.length, ok, missing: count('missing'), later: count('later'), percent: lines.length ? Math.floor((ok / lines.length) * 100) : 0 };
}

/** A project taken out: its answers go too. */
export function withoutRow(a: OnboardingAnswers, key: string, id: string): OnboardingAnswers {
  const gone = (k: string) => k.startsWith(`${key}.${id}.`);
  const keep = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !gone(k)));
  return { v: keep(a.v), later: keep(a.later), ids: { ...keep(a.ids), [key]: (a.ids[key] ?? []).filter((i) => String(i) !== id) } };
}

/** The message that asks the client for what is still missing. */
export function reminderText(a: OnboardingAnswers, link: string) {
  const parts = ONBOARDING.flatMap((s) => {
    const lines = linesOf(a, s).filter((l) => l.state === 'missing' || l.state === 'later');
    return lines.length ? [`${s.title}\n${lines.map((l) => `- ${l.group ? `${l.group}: ` : ''}${l.label}`).join('\n')}`] : [];
  });
  return `${`Hello ${a.v['biz.owner'] ?? ''}`.trim()},\nTo start your FMS setup we still need:\n\n${parts.join('\n\n')}\n\nPlease open your form here and fill them in: ${link}\nIf you don’t have something yet, mark it in the form.\nThank you.`;
}

/* ---------- What the server accepts ---------- */
const KEY = /^[a-z]+(\.[a-z0-9]+){1,8}$/;
const FILE_ID = /^[0-9a-f-]{36}\.[a-z0-9]{3,4}$/;
const record = <T extends z.ZodType>(value: T, max: number) => z.record(z.string().regex(KEY).max(80), value).refine((o) => Object.keys(o).length <= max, 'This form is too long');
export const onboardingAnswersSchema = z.object({
  v: record(z.union([z.string().max(5000, 'Keep each answer under 5,000 characters'), z.array(z.string().max(100)).max(30), z.array(z.object({ f: z.string().regex(FILE_ID), n: z.string().min(1).max(200) })).max(60)]), 3000),
  later: record(z.literal(true), 1000),
  ids: record(z.array(z.number().int().min(1).max(100_000)).max(100), 300),
});
export const onboardingCode = z.string().regex(/^[0-9a-f]{32}$/);
export const onboardingSaveSchema = z.object({ code: onboardingCode.optional(), answers: onboardingAnswersSchema, send: z.boolean().default(false) });

export const ONBOARDING_FILE_MB = 50;
export const fileEnding = (name: string) => name.split('.').pop()!.toLowerCase();
export const onboardingFileSchema = z.object({
  name: z.string().refine((n) => Object.hasOwn(ONBOARDING_FILES, fileEnding(n)), 'Use a photo, video, PDF, Excel or CSV file'),
  size: z.number().positive('This file is empty').max(ONBOARDING_FILE_MB * 1024 * 1024, `This file is larger than ${ONBOARDING_FILE_MB} MB`),
});

/** The business that an approved form makes. What the FMS can't store as typed (a landline, a wrong GST number) falls back to its default. */
export function businessFrom({ v }: OnboardingAnswers) {
  const text = (k: string) => (typeof v[k] === 'string' ? (v[k] as string).trim() : '');
  const mobile = toE164(text('biz.phone')) ?? '', gst = text('biz.gst').toUpperCase();
  const languages = LANGUAGES.filter((l) => (v['work.lang'] as string[] | undefined)?.includes(l));
  return {
    name: text('biz.name').slice(0, 80), city: text('biz.city').slice(0, 60), legalName: '', ownerName: text('biz.owner').slice(0, 80), ownerEmail: text('biz.omail'),
    languages: languages.length ? languages : ['English', 'Hindi'], gstin: FORMATS.gst![0](gst) ? gst : '', supportPhone: mobile.startsWith('+91') ? mobile : '',
    // Not asked in the form: the usual values, which the business changes in its settings.
    officeStart: '10:00', officeEnd: '19:00', maxOpenLeads: 50, rule: text('work.share') === 'In turns' ? 'round_robin' : 'manual',
  };
}
