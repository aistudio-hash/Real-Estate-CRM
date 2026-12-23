import { z } from 'zod';

/**
 * One field as an outside tool sends it: text or a number becomes text, cut to size, without what the database cannot store
 * (a zero character, half an emoji). Anything else (null, a list, an object) answers undefined.
 */
export const asText = (v: unknown, max: number) =>
  typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max).replace(/[\0\p{Cs}]/gu, '') : undefined;

/** A field of an enquiry: an unreadable one is left out, so it never costs us the whole enquiry. */
export const text = (max: number) => z.unknown().transform((v) => asText(v, max)).optional();
