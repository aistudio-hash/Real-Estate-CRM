import { NotConnectedError } from '../errors';
import { AREAS, type Area } from '../connected';

/**
 * Stands in for a repository that has no real backend yet: every call fails with NotConnectedError, so a real-data
 * screen can never show demo records by accident. Pass the methods that are connected; the rest stay "not connected".
 */
export function notConnected<T extends object>(area: Area, connected: Partial<T> = {}): T {
  const { name, arrives } = AREAS[area];
  return new Proxy(connected as T, {
    get: (t, key) => (key in t ? t[key as keyof T] : key === 'then' ? undefined : () => Promise.reject(new NotConnectedError(name, arrives))),
  });
}
