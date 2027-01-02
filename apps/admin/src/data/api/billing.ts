import type { BillEntry, ClientAccount, ClientPackage, RechargeRequest } from '@fms/shared/billing';
import type { BillingRepository, ClientPackageRepository } from '../repositories';
import type { ApiFetch } from './client';

/** Bills and packages on real data. The database checks who may; the API works out what is due with the same rules as the demo. */
export function createApiBilling(api: ApiFetch): BillingRepository {
  const client = (id: string, path: string) => `/platform/businesses/${id}/${path}`;
  return {
    accounts: () => api<ClientAccount[]>('/platform/billing'),
    entries: (id) => api<BillEntry[]>(client(id, 'bills')),
    requests: () => api<RechargeRequest[]>('/platform/recharge-requests'),
    savePlan: async (id, body) => { await api(client(id, 'package'), { method: 'PUT', body }); },
    renew: async (id, body) => { await api(client(id, 'renewals'), { method: 'POST', body }); },
    addCharge: async (id, input, requestId) => { await api(client(id, 'bills'), { method: 'POST', body: { ...input, requestId } }); },
    addPayment: async (id, body) => { await api(client(id, 'payments'), { method: 'POST', body }); },
    changeDue: async (entryId, due) => { await api(`/platform/bills/${entryId}/due`, { method: 'PUT', body: { due } }); },
    cancel: async (entryId, reason) => { await api(`/platform/bills/${entryId}/cancel`, { method: 'POST', body: { reason } }); },
    decline: async (requestId, reason) => { await api(`/platform/recharge-requests/${requestId}/decline`, { method: 'POST', body: { reason } }); },
  };
}
export const createApiClientPackage = (api: ApiFetch): ClientPackageRepository => ({
  get: (businessId) => api<ClientPackage | null>(`/workspace/package?businessId=${businessId}`),
  ask: async (_businessId, body) => { await api('/workspace/recharge-requests', { method: 'POST', body }); },
});
