import type { Requirements } from './types';

/**
 * How many leads a list holds at most.
 * shortcut: the screens count and filter this list in the browser, so older leads are found only with the search; count and filter
 * on the server when businesses regularly have more leads than this.
 */
export const LEAD_LIST_LIMIT = 3000;

/** Form values (budgets in lakh) to stored requirements (budgets in whole rupees). */
export function toRequirements(i: { propertyType?: string; budgetMinLakh?: number | '' | undefined; budgetMaxLakh?: number | '' | undefined; notes?: string }): Requirements {
  const lakh = (v: number | '' | undefined) => (typeof v === 'number' ? Math.round(v * 1e5) : undefined);
  return { propertyType: i.propertyType || undefined, budgetMin: lakh(i.budgetMinLakh), budgetMax: lakh(i.budgetMaxLakh), notes: i.notes || undefined };
}
