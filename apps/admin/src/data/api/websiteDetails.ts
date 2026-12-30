import { projectFileSchema } from '@fms/shared/website-details';
import { RepositoryError, type WebsiteDetailsRepository } from '../repositories';
import type { ApiFetch } from './client';

/** A project's website details on real data. A file goes straight from the browser to the storage; the API only hands out the link. */
export function createApiWebsiteDetails(api: ApiFetch): WebsiteDetailsRepository {
  const id = encodeURIComponent;
  return {
    get: (projectId) => api(`/projects/${id(projectId)}/website-details`),
    save: (projectId, details) => api(`/projects/${id(projectId)}/website-details`, { method: 'PUT', body: details }),
    addFile: async (projectId, kind, file) => {
      const checked = projectFileSchema.safeParse({ kind, name: file.name, mimeType: file.type, sizeBytes: file.size });
      if (!checked.success) throw new RepositoryError(checked.error.issues[0]!.message);
      const { path, url } = await api<{ path: string; url: string }>(`/projects/${id(projectId)}/website-files/upload`, { method: 'POST', body: checked.data });
      const sent = await fetch(url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file }).catch(() => null);
      if (!sent?.ok) throw new RepositoryError('The file did not go through. Check your internet and try again');
      await api(`/projects/${id(projectId)}/website-files`, { method: 'POST', body: { path, kind, name: checked.data.name } });
    },
    setFile: (fileId, note) => api(`/website-files/${id(fileId)}`, { method: 'PUT', body: note }),
    send: (projectId) => api(`/projects/${id(projectId)}/website-request`, { method: 'POST' }),
    change: (projectId, input) => api(`/projects/${id(projectId)}/facts`, { method: 'PUT', body: input }),
    removeFile: (fileId) => api(`/website-files/${id(fileId)}`, { method: 'DELETE' }),
  };
}
