/**
 * The client onboarding form (/client-onboarding): its questions, and what counts as answered. The form, the Super Admin's view and the
 * API all read this one list. Answers are kept flat: the key "proj.p.2.ft.1.a" is project 2, flat type 1, carpet area.
 */
import { z } from 'zod';
import { toE164 } from './phone';

const YES_NO = ['Yes', 'No'], LANGUAGES = ['Hindi', 'English', 'Marathi', 'Gujarati'], DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SOURCES = ['99acres', 'MagicBricks', 'Housing.com', 'Facebook and Instagram ads', 'Google Ads', 'Own website', 'Other'];

/** The kinds of file the form takes, by ending. The storage bucket has the same list and limit. */
export const ONBOARDING_FILES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  pdf: 'application/pdf', csv: 'text/csv', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
const PHOTOS = '.jpg,.jpeg,.png,.webp', SHEETS = '.xlsx,.xls,.csv', PAPERS = `.pdf,${PHOTOS},${SHEETS}`;

export interface OnboardingFile { f: string; n: string }
export type OnboardingValue = string | string[] | OnboardingFile[];
export interface OnboardingAnswers { v: Record<string, OnboardingValue>; later: Record<string, boolean>; ids: Record<string, number[]> }
export const emptyAnswers = (): OnboardingAnswers => ({ v: {}, later: {}, ids: {} });

type Get = (key: string) => OnboardingValue | undefined;
export interface OnboardingField {
  k: string; label: string;
  type: 'text' | 'long' | 'email' | 'mobile' | 'phone' | 'gst' | 'pin' | 'number' | 'url' | 'date' | 'month' | 'time' | 'one' | 'many' | 'file' | 'rows';
  /** Needed before setup starts. */
  needed?: boolean;
  /** Can't be put off with "I don't have this yet". */
  noLater?: boolean;
  options?: string[]; hint?: string; placeholder?: string; accept?: string; wide?: boolean;
  when?: (get: Get) => boolean;
  /** For rows: what one is called and its questions. `fixed` lists rows that are always there. */
  row?: string; fields?: OnboardingField[]; fixed?: (a: OnboardingAnswers) => [id: string, title: string][];
}
export interface OnboardingSection { id: string; title: string; intro: string; goesTo: string; fields: OnboardingField[] }

type Extra = Partial<OnboardingField>;
const field = (k: string, label: string, type: OnboardingField['type'] = 'text', extra: Extra = {}): OnboardingField => ({ k, label, type, ...extra });
const need = (k: string, label: string, type: OnboardingField['type'] = 'text', extra: Extra = {}) => field(k, label, type, { needed: true, ...extra });
const wide: Extra = { wide: true };
const resale = (get: Get) => get('kind') === 'Resale property';
const builder = (get: Get) => !resale(get);
const only = (when: (get: Get) => boolean, fields: OnboardingField[]) => fields.map((f) => ({ ...f, when }));

export const ONBOARDING: OnboardingSection[] = [
  { id: 'biz', title: 'Your business', intro: 'Who you are and how home buyers reach you.', goesTo: 'Business settings', fields: [
    need('name', 'Business name, as customers know it', 'text', { noLater: true }), need('legal', 'Registered company name'),
    need('type', 'What kind of business are you?', 'one', { ...wide, options: ['Builder', 'Mandate firm', 'Channel partner', 'Resale broker'] }),
    field('gst', 'GST number', 'gst'), need('phone', 'Phone number home buyers can call', 'phone'),
    need('addr', 'Office address', 'long', wide), need('city', 'City', 'text', { noLater: true }),
    need('owner', 'Owner’s name'), need('omob', 'Owner’s mobile', 'mobile'), need('omail', 'Owner’s email', 'email'),
    need('dc', 'Daily contact’s name', 'text', { hint: 'The person we call with everyday questions.' }), need('dcm', 'Daily contact’s mobile', 'mobile'),
    need('dce', 'Daily contact’s email', 'email', wide),
    need('open', 'Office opens at', 'time'), need('close', 'Office closes at', 'time'), need('off', 'Weekly off', 'many', { ...wide, options: [...DAYS, 'No weekly off'] }),
    field('lang', 'Languages your customers speak', 'many', { ...wide, options: LANGUAGES })] },
  { id: 'team', title: 'Your team', goesTo: 'Team page', intro: 'One entry for each person who needs a login. Admin manages everything, Manager sees the whole team’s leads, Executive sees their own leads.', fields: [
    need('p', 'People', 'rows', { ...wide, row: 'person', fields: [need('n', 'Name'), need('m', 'Mobile', 'mobile'), need('e', 'Email', 'email'),
      need('r', 'Role', 'one', { options: ['Admin', 'Manager', 'Executive'] }), field('pr', 'Projects they handle', 'text', { ...wide, placeholder: 'All projects, or their names' })] })] },
  { id: 'proj', title: 'Your projects', goesTo: 'Projects page', intro: 'Add each project or resale property you want to sell through the system.', fields: [
    need('p', 'Projects', 'rows', { ...wide, row: 'project', fields: [
      need('kind', 'What are you adding?', 'one', { ...wide, options: ['Builder project', 'Resale property'] }),
      need('n', 'Name, exactly as you advertise it'), field('alt', 'Name on 99acres, MagicBricks or Housing.com, if different'),
      field('by', 'Builder’s name, if it is not your own project'), need('rera', 'RERA number'),
      need('area', 'Area'), need('city', 'City'), need('pin', 'PIN code', 'pin'), field('map', 'Google Maps link', 'url'),
      need('st', 'Status', 'one', { ...wide, options: ['Pre-launch', 'Under construction', 'Ready'] }), field('pos', 'Possession date', 'month'),
      ...only(resale, [need('price', 'Price', 'text', { placeholder: 'e.g. ₹1.25 Cr' }), need('size', 'Area in sq ft', 'number'), need('floor', 'Floor'), need('cond', 'Condition', 'text', { placeholder: 'e.g. Newly painted, semi-furnished' })]),
      ...only(builder, [need('ft', 'Flat types', 'rows', { ...wide, row: 'flat type', fields: [need('t', 'Type', 'text', { placeholder: '2 BHK' }), need('a', 'Carpet area in sq ft', 'number'), need('s', 'Starting price', 'text', { placeholder: '₹85 L' })] })]),
      field('am', 'Amenities', 'long', { ...wide, placeholder: 'Pool, gym, covered parking' }), field('near', 'Nearby places, with real distances', 'long', { ...wide, placeholder: 'Kharghar station, 2.1 km' }),
      field('off', 'Current offers, with end dates', 'long', wide),
      need('ph', 'Photos and videos', 'file', { ...wide, accept: `${PHOTOS},.mp4,.mov,.webm` }), need('ps', 'Price sheet', 'file', { accept: PAPERS }),
      field('fp', 'Floor plans', 'file', { accept: PAPERS }), field('br', 'Brochure', 'file', { accept: '.pdf' }),
      ...only(builder, [field('fl', 'Flat list in Excel', 'file', { accept: SHEETS, hint: 'Shows each flat as free, on hold or sold.' })])] })] },
  { id: 'web', title: 'Your website page', goesTo: 'Website studio', intro: 'What we need to make the page look like your brand.', fields: [
    field('logo', 'Logo', 'file', { accept: '.png,.svg', hint: 'PNG or SVG.' }), field('col', 'Brand colours', 'text', { placeholder: 'Or a website or brochure to match' }),
    field('dom', 'Web address you own', 'text', { placeholder: 'yourcompany.in' }), field('who', 'Who manages the web address?'),
    need('best', 'Three things buyers like most about your project', 'long', wide), field('like', 'Pages you like, with links', 'long', wide), field('legal', 'Legal wording that must appear', 'long', wide)] },
  { id: 'src', title: 'Where leads come from', goesTo: 'Lead sources', intro: 'Ask each portal’s account manager now whether your package includes CRM lead integration, and get their technical document. It often takes the longest.', fields: [
    field('s', 'Lead sources', 'rows', { ...wide, fixed: () => SOURCES.map((n, i) => [`s${i}`, n]), fields: [need('u', 'Do you use it?', 'one', { ...wide, options: YES_NO }),
      ...only((get) => get('u') === 'Yes', [field('n', 'Leads per month', 'number'), field('i', 'CRM lead integration included?', 'one', { options: ['Yes', 'No', 'Not sure'] }), field('m', 'Account manager’s name'), field('c', 'Account manager’s contact')])] }),
    field('old', 'Old leads', 'file', { ...wide, accept: SHEETS, hint: 'Excel or CSV with name, mobile, project and date.' })] },
  { id: 'msg', title: 'WhatsApp and email', goesTo: 'Integrations', intro: 'The number and addresses your customers will see.', fields: [
    need('wa', 'WhatsApp Business number', 'mobile'), need('api', 'Is it already on our WhatsApp API panel?', 'one', { options: ['Yes', 'No', 'Not sure'] }),
    field('wn', 'Name to show on WhatsApp'), need('em', 'Email address to send from', 'email'),
    field('dns', 'Who manages your email and web address settings?'), field('re', 'Email address for replies', 'email')] },
  { id: 'ai', title: 'AI calling', goesTo: 'AI calling', intro: 'How the AI voice should speak to new leads. Automatic calls and messages stop between 9 PM and 9 AM.', fields: [
    need('on', 'Call new leads automatically?', 'one', { ...wide, options: YES_NO }),
    ...only((get) => get('on') !== 'No', [field('first', 'Which sources should be called first?', 'many', { ...wide, options: SOURCES }), need('lang', 'Call languages', 'many', { ...wide, options: LANGUAGES }),
      field('voice', 'Voice', 'one', { options: ['Female', 'Male'] }), need('person', 'Who takes over when a buyer wants a person?'),
      field('ask', 'What must the call ask?', 'long', { ...wide, placeholder: 'Budget, flat type, visit date' }), need('never', 'What must it never say or promise?', 'long', wide)])] },
  { id: 'sell', title: 'How you sell', goesTo: 'Team page and site visits', intro: 'So the system follows the way your team already works.', fields: [
    need('share', 'How are leads shared?', 'one', { ...wide, options: ['In turns', 'By a manager'] }), field('max', 'Most open leads per person', 'number'),
    need('days', 'Site visit days', 'many', { ...wide, options: DAYS }), need('vf', 'Visits start at', 'time'), need('vt', 'Last visit at', 'time'),
    field('site', 'Each site', 'rows', { ...wide, hint: 'Add a project in “Your projects” first.', fixed: (a) => (a.ids['proj.p'] ?? []).map((i) => [String(i), String(a.v[`proj.p.${i}.n`] || 'Unnamed project')]),
      fields: [need('w', 'Who meets buyers here?'), need('a', 'Address and landmark to send to buyers', 'long', wide)] }),
    field('must', 'Anything your team does today that the system must support', 'long', wide)] },
  { id: 'ok', title: 'Approval', goesTo: 'Setup plan', intro: 'Who signs off, and when you want to start.', fields: [
    need('who', 'Who checks and approves the finished system?'), need('start', 'Start date you want', 'date'),
    need('day1', 'What must work on the first day?', 'long', wide), field('then', 'What can follow later?', 'long', wide),
    need('sign', 'Your name, to confirm these details are correct', 'text', { noLater: true }), need('date', 'Date', 'date', { noLater: true })] },
];

export const isFilled = (v: OnboardingValue | undefined) => (Array.isArray(v) ? v.length > 0 : !!v?.trim());

const FORMATS: Partial<Record<OnboardingField['type'], [(v: string) => boolean, string]>> = {
  email: [(v) => z.string().email().safeParse(v).success, 'Enter a full email address, like name@company.com.'],
  mobile: [(v) => toE164(v) !== null, 'Enter a 10-digit mobile number.'],
  phone: [(v) => /^\+?\d{8,14}$/.test(v.replace(/[\s()-]/g, '')), 'Enter the phone number with its area code.'],
  pin: [(v) => /^[1-9]\d{5}$/.test(v), 'A PIN code has 6 digits.'],
  gst: [(v) => /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(v), 'A GST number has 15 letters and digits.'],
  number: [(v) => /^\d+(\.\d+)?$/.test(v), 'Enter a number.'],
  url: [(v) => /^https?:\/\/\S+$/.test(v), 'Paste the full link, starting with https://'],
};
/** What is wrong with a typed answer, or nothing. An empty one is never wrong, only missing. */
export function answerError(f: OnboardingField, v: OnboardingValue | undefined): string {
  const format = FORMATS[f.type];
  return !format || typeof v !== 'string' || !v.trim() || format[0](v.trim()) ? '' : format[1];
}

export const isShown = (a: OnboardingAnswers, prefix: string, f: OnboardingField) => !f.when || f.when((k) => a.v[prefix + k]);
export const rowsOf = (a: OnboardingAnswers, f: OnboardingField, key: string): [id: string, title: string][] => f.fixed ? f.fixed(a)
  : (a.ids[key] ?? []).map((i, n) => [String(i), String(a.v[`${key}.${i}.n`] || `${f.row![0]!.toUpperCase()}${f.row!.slice(1)} ${n + 1}`)]);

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
    for (const [id, title] of rows) for (const x of f.fields!) add(`${key}.${id}.`, x, group ? `${group}, ${title}` : title);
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

/** A project or person taken out: their answers, and the ones that belong to that project's site, go too. */
export function withoutRow(a: OnboardingAnswers, key: string, id: string): OnboardingAnswers {
  const gone = (k: string) => k.startsWith(`${key}.${id}.`) || (key === 'proj.p' && k.startsWith(`sell.site.${id}.`));
  const keep = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([k]) => !gone(k)));
  return { v: keep(a.v), later: keep(a.later), ids: { ...keep(a.ids), [key]: (a.ids[key] ?? []).filter((i) => String(i) !== id) } };
}

/** The message that asks the client for what is still missing. */
export function reminderText(a: OnboardingAnswers, link: string) {
  const parts = ONBOARDING.flatMap((s) => {
    const lines = linesOf(a, s).filter((l) => l.state === 'missing' || l.state === 'later');
    return lines.length ? [`${s.title}\n${lines.map((l) => `- ${l.group ? `${l.group}: ` : ''}${l.label}`).join('\n')}`] : [];
  });
  return `${`Hello ${a.v['biz.dc'] || a.v['biz.owner'] || ''}`.trim()},\nTo start your FMS setup we still need:\n\n${parts.join('\n\n')}\n\nPlease open your form here and fill them in: ${link}\nIf you don’t have something yet, mark it in the form.\nThank you.`;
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
  const mobile = toE164(text('biz.phone')) ?? '', max = Number(text('sell.max'));
  const gst = text('biz.gst').toUpperCase(), open = text('biz.open'), close = text('biz.close'), time = /^([01]\d|2[0-3]):[0-5]\d$/;
  const hours = time.test(open) && time.test(close) && close > open;
  const languages = LANGUAGES.filter((l) => (v['biz.lang'] as string[] | undefined)?.includes(l));
  return {
    name: text('biz.name').slice(0, 80), city: text('biz.city').slice(0, 60), legalName: text('biz.legal').slice(0, 120), ownerName: text('biz.owner').slice(0, 80), ownerEmail: text('biz.omail'),
    languages: languages.length ? languages : ['English', 'Hindi'], gstin: FORMATS.gst![0](gst) ? gst : '', supportPhone: mobile.startsWith('+91') ? mobile : '',
    officeStart: hours ? open : '10:00', officeEnd: hours ? close : '19:00',
    rule: text('sell.share') === 'In turns' ? 'round_robin' : 'manual', maxOpenLeads: Number.isInteger(max) && max >= 10 && max <= 500 ? max : 50,
  };
}

/* ---------- From an approved form to Amuwa's tasks ---------- */
export const SETUP_DAYS = 7;
/** The work behind each part of the form, and the day it should be ready. "Your business" is filled in by approving. */
const SETUP: Record<string, [title: string, day: number]> = {
  team: ['Add the team’s logins', 2], proj: ['Add the projects with their photos and prices', 3], web: ['Make the website page', 5], src: ['Connect the lead sources', 5],
  msg: ['Set up WhatsApp and email', 5], ai: ['Set up AI calling', 6], sell: ['Set up lead sharing and site visits', 6], ok: ['Test everything with the client and go live', SETUP_DAYS],
};
export interface SetupTask { title: string; details: string; /** Days after approval. */ day: number; urgent: boolean }
/** At most one task for each part the client filled in, and one for everything still to come. */
export function setupTasks(a: OnboardingAnswers): SetupTask[] {
  const tasks: SetupTask[] = [], open: string[] = [];
  for (const s of ONBOARDING) {
    const lines = linesOf(a, s), work = SETUP[s.id];
    for (const l of lines) if (l.state === 'missing' || l.state === 'later') open.push(`- ${[s.title, l.group, l.label].filter(Boolean).join(': ')}`);
    const given = lines.some((l) => l.state === 'later' || isFilled(l.value));
    // No AI calling wanted, or no lead source in use: nothing to set up.
    const wanted = s.id === 'ai' ? a.v['ai.on'] !== 'No' : s.id === 'src' ? lines.some((l) => (l.field.k === 'u' ? l.value === 'Yes' : l.field.k === 'old' && isFilled(l.value))) : true;
    if (work && (s.id === 'ok' || (given && wanted))) tasks.push({ title: work[0], details: `The client’s answers are under “Set-up answers” on their page, part “${s.title}”.`, day: work[1], urgent: false });
  }
  if (open.length) {
    const intro = `The form is closed now, so ask the client for these and fill them in yourself (${open.length}):\n`, shown: string[] = [];
    for (const line of open) { if (intro.length + shown.join('\n').length + line.length > 1_900) { shown.push(`- and ${open.length - shown.length} more, see “Set-up answers”`); break; } shown.push(line); }
    tasks.unshift({ title: 'Get the missing answers from the client', details: intro + shown.join('\n'), day: 1, urgent: true });
  }
  return tasks;
}
