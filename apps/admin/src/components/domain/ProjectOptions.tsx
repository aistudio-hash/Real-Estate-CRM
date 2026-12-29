import type { ProjectDetail } from '@/data/types';

/** Whether something new (a lead, a visit) can be about it: a resale property only while it is for sale. */
export const canOffer = (p: Pick<ProjectDetail, 'kind' | 'status'>) => p.kind !== 'resale' || p.status === 'selling';

/**
 * The options of a project picker: builder projects, then resale properties in a group of their own.
 * `forNew` leaves out resale properties that are sold or on hold, except the one already picked (`keep`).
 */
export function ProjectOptions({ projects, forNew, keep }: { projects: ProjectDetail[]; forNew?: boolean; keep?: string }) {
  const shown = projects.filter((p) => !forNew || canOffer(p) || p.id === keep);
  const resale = shown.filter((p) => p.kind === 'resale');
  const option = (p: ProjectDetail) => <option key={p.id} value={p.id}>{p.name}</option>;
  return <>{shown.filter((p) => p.kind !== 'resale').map(option)}{resale.length > 0 && <optgroup label="Resale">{resale.map(option)}</optgroup>}</>;
}
