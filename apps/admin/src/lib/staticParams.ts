/**
 * Ids to pre-render for the static demo preview (NEXT_PUBLIC_EXPORT=1), so deep links and refreshes work on static hosting.
 * Normal builds render on request and return nothing here.
 */
import { businesses, leads, projects } from '@/data/mock/dataset';
import { aiCalls, automations, threads } from '@/data/mock/engagement';
import { businessDetails } from '@/data/mock/platform';

const exporting = process.env.NEXT_PUBLIC_EXPORT === '1';
const ids = (rows: { id: string }[]) => (exporting ? rows.map((r) => ({ id: r.id })) : []);

export const staticParams = {
  lead: () => ids(leads),
  project: () => ids(projects),
  business: () => ids([...businesses, ...businessDetails]),
  call: () => ids(aiCalls),
  automation: () => ids(automations),
  thread: () => (exporting ? threads.map((t) => ({ threadId: t.id })) : []),
  site: () => (exporting ? projects.map((p) => ({ projectId: p.id })) : []),
};
