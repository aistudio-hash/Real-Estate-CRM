import type { ConnectedSource, CrocodialStatus, ImportResult, SourceRepository } from '../repositories';
import type { LeadSourceStat } from '../types';
import { formatWhen } from '@/lib/format';
import type { ApiFetch } from './client';

/** Lead sources (phase 2): real counts per source, and private capture addresses the business admin creates. */
export function createApiSources(api: ApiFetch): SourceRepository {
  return {
    list: async () => (await api<(Omit<LeadSourceStat, 'lastLead'> & { lastLead: string | null })[]>('/sources'))
      .map((s) => ({ ...s, lastLead: s.lastLead ? formatWhen(s.lastLead) : 'No leads yet' })),
    connect: (input) => api<ConnectedSource>('/sources', { method: 'POST', body: input }),
    disconnect: async (id) => { await api(`/sources/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
    importRows: (id, rows) => api<ImportResult>(`/sources/${encodeURIComponent(id)}/import`, { method: 'POST', body: { rows } }),
    crocodial: () => api<CrocodialStatus>('/integrations/crocodial'),
    connectCrocodial: async (token) => { await api('/integrations/crocodial', { method: 'PUT', body: { token } }); },
    disconnectCrocodial: async () => { await api('/integrations/crocodial', { method: 'DELETE' }); },
    matchCrocodialStaff: async (employeeId, profileId) => { await api(`/integrations/crocodial/staff/${employeeId}`, { method: 'PUT', body: { profileId } }); },
  };
}
