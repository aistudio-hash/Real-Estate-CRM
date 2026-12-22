/**
 * Lead phone numbers in E.164. Indian mobiles may be typed without a country code ("98765 43210", "091…", "91…");
 * any other country needs its code ("+44 7700 900123" or "0044…"). Answers null when the number can't be right.
 */
export function toE164(input: string): string | null {
  const v = input.replace(/[\s().-]/g, '').replace(/^[^\d+]+/, '').replace(/^00/, '+');
  const india = v.match(/^(?:\+?91|0)?([6-9]\d{9})$/);
  if (india) return `+91${india[1]}`;
  if (/^\+91/.test(v)) return null; // an Indian number that isn't a valid mobile
  return /^\+[1-9]\d{7,14}$/.test(v) ? v : null;
}

/** The masked form the screens show; matches private.mask_phone in the database. */
export function maskPhone(e164: string): string {
  if (e164.startsWith('+91')) { const d = e164.slice(-10); return `+91 ${d.slice(0, 2)}•• ••${d.slice(-4)}`; }
  return `${countryCode(e164)} •••• ${e164.slice(-4)}`;
}

/**
 * A lead search that is a phone number, or null for a name. Screens hold a colleague's number only masked, so a whole number is
 * looked up in both forms; a shorter run of digits matches the digits that are showing, like the last four.
 */
export function phoneSearch(search: string): { whole: string[] } | { part: string } | null {
  const part = search.replace(/\D/g, '');
  if (!part || /[^+\d\s().-]/.test(search)) return null;
  const e164 = toE164(search);
  return e164 ? { whole: [e164, maskPhone(e164)] } : { part };
}

/** The country code of an E.164 number, from ITU's numbering plan: +1 and +7, the two-digit codes below, else three digits. */
export function countryCode(e164: string): string {
  const len = /^\+[17]/.test(e164) ? 1 : /^\+(2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58])/.test(e164) ? 2 : 3;
  return e164.slice(0, len + 1);
}

/** Country codes the public forms offer. India first; the rest by how often NRI buyers enquire. */
export const DIAL_CODES = [
  { code: '+91', country: 'India' }, { code: '+971', country: 'UAE' }, { code: '+1', country: 'USA / Canada' },
  { code: '+44', country: 'UK' }, { code: '+966', country: 'Saudi Arabia' }, { code: '+974', country: 'Qatar' },
  { code: '+965', country: 'Kuwait' }, { code: '+968', country: 'Oman' }, { code: '+973', country: 'Bahrain' },
  { code: '+65', country: 'Singapore' }, { code: '+61', country: 'Australia' }, { code: '+64', country: 'New Zealand' },
  { code: '+49', country: 'Germany' }, { code: '+33', country: 'France' }, { code: '+31', country: 'Netherlands' },
  { code: '+353', country: 'Ireland' }, { code: '+60', country: 'Malaysia' }, { code: '+852', country: 'Hong Kong' },
  { code: '+81', country: 'Japan' }, { code: '+27', country: 'South Africa' }, { code: '+254', country: 'Kenya' },
  { code: '+977', country: 'Nepal' }, { code: '+94', country: 'Sri Lanka' }, { code: '+880', country: 'Bangladesh' },
] as const;
