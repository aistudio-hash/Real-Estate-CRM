/** A client's WhatsApp and e-mail accounts, connected by Amuwa. The same rules are in the database (20270102000300_connect_messages.sql). */
import { z } from 'zod';
import { toE164 } from './phone';

export type Channel = 'whatsapp' | 'email';
/** `accepted`: the provider took it. For WhatsApp, `delivered` and `read` come later from WhatsApp itself; for e-mail nobody tells us. */
export interface ConnectionTest { to: string; at: string; status: 'sending' | 'accepted' | 'delivered' | 'read' | 'failed'; error: string | null }
export interface ClientMessaging {
  mode: 'simulated' | 'test' | 'live'; testNumbers: string[]; testEmails: string[];
  /** `automation`: sent through a private address of ours; that address is the key, so nothing of it is shown. `lastNews`: the last reply or report. */
  whatsapp: { via: 'panel' | 'automation'; apiUrl: string | null; phoneNumberId: string | null; language: string; keyEnd: string | null; lastNews: string | null } | null;
  email: { from: string; replyTo: string | null; keyEnd: string | null } | null;
  panelUrl: string | null;
  tests: Record<Channel, ConnectionTest | null>;
}

export const whatsappConnectSchema = z.object({
  token: z.string().trim().min(8, 'Paste the secret key from the WhatsApp panel').max(2048, 'That is too long for a key').regex(/^\S+$/, 'A key has no spaces'),
  apiUrl: z.string().trim().max(300, 'That is too long').regex(/^https:\/\/[^\s<>"]{4,}$/, 'The panel address must start with https://'),
  phoneNumberId: z.string().trim().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Paste the phone number ID'),
  language: z.string().trim().regex(/^[a-z]{2}(_[A-Z]{2})?$/, 'Use a language code like en or en_US'),
});
const mail = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;
export const emailConnectSchema = z.object({
  key: z.string().trim().regex(/^re_[A-Za-z0-9_]{8,200}$/, 'Paste the secret key from Resend (it starts with re_)'),
  from: z.string().trim().max(200, 'That is too long').regex(/^([^<>@]{1,80} <[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+>|[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+)$/, 'Enter a name without < > or @, and a full e-mail address'),
  replyTo: z.string().trim().max(200, 'That is too long').refine((v) => !v || mail.test(v), 'Enter a full e-mail address for replies'),
});
export const testContactsSchema = z.object({
  numbers: z.array(z.string().regex(/^\+91[6-9]\d{9}$/, 'Enter Indian mobile numbers, like 98765 43210')).max(10, 'At most 10 test numbers'),
  emails: z.array(z.string().regex(mail, 'Enter each e-mail address in full')).max(10, 'At most 10 test e-mail addresses'),
});
export const connectionTestSchema = z.object({ channel: z.enum(['whatsapp', 'email']), to: z.string().min(1, 'Pick a test contact') });
export type WhatsappConnectInput = z.infer<typeof whatsappConnectSchema>;
export type EmailConnectInput = z.infer<typeof emailConnectSchema>;
export type TestContactsInput = z.infer<typeof testContactsSchema>;
export type ConnectionTestInput = z.infer<typeof connectionTestSchema>;

/** The sender as two boxes on the screen, and as the one line the e-mail service takes: Aaranya Homes <hello@their-address.com>. */
export const senderOf = (name: string, address: string) => (name.trim() ? `${name.trim()} <${address.trim()}>` : address.trim());
export const senderParts = (from: string) => { const m = from.match(/^(.*) <(.*)>$/); return m ? { name: m[1]!, address: m[2]! } : { name: '', address: from }; };

/** The languages of ready-made messages; a code of a client that is not here stays as it is. */
export const MESSAGE_LANGUAGES: Record<string, string> = { en: 'English', en_US: 'English (US)', en_GB: 'English (UK)', hi: 'Hindi', mr: 'Marathi', gu: 'Gujarati' };

/** What somebody typed in one box, split at commas and new lines. Numbers get +91; a wrong one stays as typed, so the rule above names it. */
export const listOf = (typed: string) => [...new Set(typed.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))];
export const numbersOf = (typed: string) => [...new Set(listOf(typed).map((x) => toE164(x) ?? x))];
