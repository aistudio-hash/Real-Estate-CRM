/** Demo tasks and project updates of Amuwa's team: fictional work, kept in memory. Dates follow the calendar. */
import { projectUpdateSchema, TASK_STATUS, workTaskSchema, type ProjectUpdate, type WorkTask } from '@fms/shared/work';
import type { AuditEvent, BusinessDetail } from '../types';
import type { WorkRepository } from '../repositories';
import { todayIST } from '@/lib/format';

interface Tools {
  businesses: BusinessDetail[];
  delay: <T>(value: T) => Promise<T>;
  fail: (message: string, field?: string) => Promise<never>;
  log: (action: string, target: string, severity?: AuditEvent['severity']) => void;
}
const hours = (n: number) => new Date(Date.now() - n * 36e5).toISOString();
const inDays = (n: number) => todayIST(new Date(Date.now() + n * 864e5));

const seedTasks = (): WorkTask[] => ([
  ['Connect WhatsApp and test one message', 'b5', 'tm3', 'doing', 'high', 1],
  ['Set up the AI calling agent in Gujarati', 'b5', null, 'todo', 'normal', 4],
  ['Fix the rejected WhatsApp template', 'b2', 'tm2', 'doing', 'high', -1],
  ['Add the new tower to the landing page', 'b1', 'tm2', 'review', 'normal', 2],
  ['Import old leads from Excel', 'b4', 'tm3', 'todo', 'normal', 6],
  ['Write the steps for setting up a new client', null, 'tm1', 'todo', 'low', null],
  ['Connect 99acres and MagicBricks leads', 'b4', 'tm3', 'done', 'normal', -3],
  ['Train the sales team on site visits', 'b1', 'tm2', 'done', 'low', -5],
] as const).map(([title, businessId, assigneeId, status, priority, due], i) => ({
  id: `wt${i + 1}`, title, details: '', businessId, assigneeId, status, priority, due: due === null ? null : inDays(due),
  notes: i === 2 ? [{ id: 'wn1', by: 'Isha Deshmukh', at: hours(20), text: 'Sent a shorter version for approval.' }] : [],
}));
const seedUpdates = (): ProjectUpdate[] => ([
  ['b5', 'on_track', 'Website is live. WhatsApp and AI calling are being set up.', 'Farhan Qureshi', 5],
  ['b2', 'blocked', 'Waiting for the WhatsApp template to be approved.', 'Isha Deshmukh', 20],
  ['b1', 'on_track', 'The new tower page is ready for the client to check.', 'Isha Deshmukh', 28],
  ['b4', 'at_risk', 'Old lead file has missing phone numbers. Asked the client for a new one.', 'Farhan Qureshi', 50],
  ['b4', 'on_track', '99acres and MagicBricks leads arrive on their own.', 'Farhan Qureshi', 90],
] as const).map(([businessId, health, text, by, ago], i) => ({ id: `wu${i + 1}`, businessId, health, text, by, at: hours(ago) }));

export function createMockWork({ businesses, delay, fail, log, canTake, people }: Tools & { canTake: (memberId: string, businessId: string | null) => boolean; people: WorkRepository['people'] }) {
  const tasks = seedTasks(), updates = seedUpdates();
  let seq = 100;
  const nameOf = (id: string | null) => businesses.find((b) => b.id === id)?.name ?? 'Amuwa';
  const invalid = (e: { issues: { message: string; path: PropertyKey[] }[] }) => fail(e.issues[0].message, String(e.issues[0].path[0] ?? ''));
  const repository: WorkRepository = {
    people,
    tasks: () => delay(tasks),
    saveTask: (raw, id) => {
      const parsed = workTaskSchema.safeParse(raw);
      if (!parsed.success) return invalid(parsed.error);
      const i = parsed.data, old = id ? tasks.find((t) => t.id === id) : undefined;
      if (id && !old) return fail('Task not found');
      if (i.businessId && !businesses.some((b) => b.id === i.businessId)) return fail('Choose a client', 'businessId');
      if (old?.requestId && i.businessId !== old.businessId) return fail('This client asked for this task, so it stays with them', 'businessId');
      // Someone who left keeps their old tasks, but gets no new ones.
      if (i.assigneeId && (i.assigneeId !== old?.assigneeId || i.businessId !== old.businessId) && !canTake(i.assigneeId, i.businessId)) return fail('This person has no access to this client’s tasks. Change it on the Amuwa team page', 'assigneeId');
      if (old) Object.assign(old, i); else tasks.push({ id: `wt${++seq}`, notes: [], ...i });
      log(old ? `Changed task: ${i.title}` : `Added task: ${i.title}`, nameOf(i.businessId));
      return delay(undefined);
    },
    setStatus: (id, status) => {
      const t = tasks.find((x) => x.id === id);
      if (!t) return fail('Task not found');
      const parsed = workTaskSchema.safeParse({ ...t, status });
      if (!parsed.success) return invalid(parsed.error);
      t.status = status; log(`Moved task to ${TASK_STATUS[status]}: ${t.title}`, nameOf(t.businessId));
      return delay(undefined);
    },
    addNote: (id, text) => {
      const t = tasks.find((x) => x.id === id);
      if (!t) return fail('Task not found');
      if (!text.trim() || text.trim().length > 1_000) return fail('Write a note of up to 1,000 characters');
      t.notes.push({ id: `wn${++seq}`, by: 'Platform Owner', at: new Date().toISOString(), text: text.trim() });
      return delay(undefined);
    },
    updates: () => delay([...updates].sort((a, b) => b.at.localeCompare(a.at))),
    postUpdate: (raw) => {
      const parsed = projectUpdateSchema.safeParse(raw);
      if (!parsed.success) return invalid(parsed.error);
      if (!businesses.some((b) => b.id === parsed.data.businessId)) return fail('Choose a client', 'businessId');
      updates.push({ id: `wu${++seq}`, by: 'Platform Owner', at: new Date().toISOString(), ...parsed.data });
      log('Posted a project update', nameOf(parsed.data.businessId));
      return delay(undefined);
    },
  };
  return { repository, statusOf: (id: string) => tasks.find((t) => t.id === id)?.status, assigneeOf: (id: string) => tasks.find((t) => t.id === id)?.assigneeId,
    add: (t: Omit<WorkTask, 'id' | 'notes'>) => { const id = `wt${++seq}`; tasks.push({ ...t, id, notes: [] }); return id; } };
}
