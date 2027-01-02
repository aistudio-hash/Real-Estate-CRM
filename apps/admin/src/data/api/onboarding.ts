import type { OnboardingRepository } from '../repositories';
import { RepositoryError } from '../errors';
import type { ApiFetch } from './client';

/** The client onboarding form (public) and the Super Admin's view of every client's form. */
export function createApiOnboarding(api: ApiFetch): OnboardingRepository {
  const post = <T,>(path: string, body: object = {}) => api<T>(path, { method: 'POST', body });
  return {
    open: (code) => post('/onboarding/open', { code }),
    save: (input) => post('/onboarding/save', input),
    // The bytes go straight to storage with a one-time address, so a large video does not pass through the server.
    upload: async (code, file) => {
      const to = await post<{ uploadUrl: string; type: string; file: string }>('/onboarding/file', { code, name: file.name, size: file.size });
      const res = await fetch(to.uploadUrl, { method: 'PUT', headers: { 'Content-Type': to.type }, body: file }).catch(() => null);
      if (!res?.ok) throw new RepositoryError(`${file.name} did not upload. Check your connection and add it again.`);
      return { f: to.file, n: file.name.slice(-200) };
    },
    list: () => api('/platform/onboarding'),
    files: (id) => api(`/platform/onboarding/${encodeURIComponent(id)}/files`),
    approve: (id, plan, leadId) => post(`/platform/onboarding/${encodeURIComponent(id)}/approve`, { plan, leadId }),
    remove: async (id) => { await api(`/platform/onboarding/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
  };
}
