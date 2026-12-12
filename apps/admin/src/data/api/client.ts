import { RepositoryError } from '../repositories';

export type ApiFetch = <T>(path: string, init?: { method?: string; body?: unknown }) => Promise<T>;

type Envelope<T> = { success: true; data: T } | { success: false; error: { code: string; message: string; field?: string } };

/** Calls the FMS API as the signed-in person and unwraps its envelope; errors become RepositoryError, as the forms expect. */
export function createApiClient(baseUrl: string, getToken: () => Promise<string | null>): ApiFetch {
  return async <T>(path: string, init: { method?: string; body?: unknown } = {}) => {
    const token = await getToken();
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method: init.method ?? 'GET',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
    } catch {
      throw new RepositoryError('Can’t reach the server. Check your connection and try again.');
    }
    const json = (await res.json().catch(() => null)) as Envelope<T> | null;
    if (!json) throw new RepositoryError('The server sent an unexpected answer. Please try again.');
    if (!json.success) throw new RepositoryError(json.error.message, json.error.field);
    return json.data;
  };
}

export const query = (params: Record<string, string | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
  return q ? `?${q}` : '';
};
