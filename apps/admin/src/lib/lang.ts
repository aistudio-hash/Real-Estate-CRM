import type { Language } from '@/data/types';

/**
 * BCP-47 tag for a piece of text, so screen readers pronounce it correctly and the right
 * Noto font is picked. Devanagari is Hindi or Marathi — we use the lead's language to decide.
 */
export function langOf(text: string, hint?: Language | null): string | undefined {
  if (/[઀-૿]/.test(text)) return 'gu';
  if (/[ऀ-ॿ]/.test(text)) return hint === 'Marathi' ? 'mr' : 'hi';
  return undefined;
}
