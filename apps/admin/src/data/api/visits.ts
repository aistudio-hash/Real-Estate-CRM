import type { SiteVisitRepository } from '../repositories';
import type { SiteVisit } from '../types';
import type { ApiFetch } from './client';

/** Site visits on real data. Who booked it comes from the sign-in, never the browser; no reminder is sent until messaging (phase 3). */
export function createApiSiteVisits(api: ApiFetch): SiteVisitRepository {
  return {
    list: () => api<SiteVisit[]>('/site-visits'),
    schedule: (input) => api<SiteVisit>('/site-visits', { method: 'POST', body: input }),
    setStatus: (id, status) => api<SiteVisit>(`/site-visits/${encodeURIComponent(id)}/status`, { method: 'POST', body: { status } }),
    recordOutcome: (id, input) => api<SiteVisit>(`/site-visits/${encodeURIComponent(id)}/outcome`, { method: 'POST', body: input }),
  };
}
