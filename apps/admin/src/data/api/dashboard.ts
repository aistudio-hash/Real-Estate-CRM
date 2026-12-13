import type { DashboardRepository } from '../repositories';
import type { AttentionItem, DashboardSummary } from '../types';
import type { ApiFetch } from './client';

/** Home numbers and "needs your attention" (plan 5), from one request; the two calls Home makes at once share it. */
export function createApiDashboard(api: ApiFetch): DashboardRepository {
  let pending: Promise<{ summary: DashboardSummary; attention: AttentionItem[] }> | null = null;
  const load = () => (pending ??= api<{ summary: DashboardSummary; attention: AttentionItem[] }>('/dashboard').finally(() => { pending = null; }));
  return { summary: async () => (await load()).summary, attention: async () => (await load()).attention };
}
