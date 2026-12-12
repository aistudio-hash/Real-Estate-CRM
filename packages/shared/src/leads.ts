import type { Requirements } from './types';

/** Form values (budgets in lakh) to stored requirements (budgets in whole rupees). */
export function toRequirements(i: { propertyType?: string; budgetMinLakh?: number | '' | undefined; budgetMaxLakh?: number | '' | undefined; notes?: string }): Requirements {
  const lakh = (v: number | '' | undefined) => (typeof v === 'number' ? Math.round(v * 1e5) : undefined);
  return { propertyType: i.propertyType || undefined, budgetMin: lakh(i.budgetMinLakh), budgetMax: lakh(i.budgetMaxLakh), notes: i.notes || undefined };
}
