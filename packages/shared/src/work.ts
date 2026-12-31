/** Amuwa's own work for its clients: tasks and project updates. Types, rules and zod schemas for the Super Admin and, later, the API. */
import { z } from 'zod';
import type { ID } from './types';

export const TASK_STATUS = { todo: 'To do', doing: 'In progress', review: 'In review', done: 'Done' } as const;
export type TaskStatus = keyof typeof TASK_STATUS;
export const TASK_PRIORITY = { high: 'High', normal: 'Normal', low: 'Low' } as const;
export type TaskPriority = keyof typeof TASK_PRIORITY;
export const PROJECT_HEALTH = { on_track: 'On track', at_risk: 'At risk', blocked: 'Blocked' } as const;
export type ProjectHealth = keyof typeof PROJECT_HEALTH;

export interface WorkNote { id: ID; by: string; at: string; text: string }
export interface WorkTask {
  id: ID; title: string; details: string;
  /** Null: Amuwa's own work, not for one client. */
  businessId: ID | null;
  assigneeId: ID | null; status: TaskStatus; priority: TaskPriority;
  /** YYYY-MM-DD in India, or null. */
  due: string | null;
  notes: WorkNote[];
  /** Set when a client asked for this: the task then stays with that client. */
  requestId?: ID;
}
/** What is happening with one client's project, in a sentence or two. */
export interface ProjectUpdate { id: ID; businessId: ID; health: ProjectHealth; text: string; by: string; at: string }

const id = z.string().min(1).nullable();
export const workTaskSchema = z.object({
  title: z.string().trim().min(3, 'Say what has to be done').max(120, 'Keep it under 120 characters'),
  details: z.string().trim().max(2_000, 'Keep it under 2,000 characters'),
  businessId: id, assigneeId: id,
  status: z.enum(['todo', 'doing', 'review', 'done']),
  priority: z.enum(['high', 'normal', 'low']),
  due: z.iso.date('Pick a date').nullable(),
}).refine((t) => t.status === 'todo' || t.assigneeId, { path: ['assigneeId'], message: 'Choose who does it before it starts' });
export type WorkTaskInput = z.infer<typeof workTaskSchema>;

export const projectUpdateSchema = z.object({
  businessId: z.string().min(1, 'Choose a client'),
  health: z.enum(['on_track', 'at_risk', 'blocked']),
  text: z.string().trim().min(5, 'Say what happened, in a sentence').max(500, 'Keep it under 500 characters'),
});
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;

export const isLate = (t: Pick<WorkTask, 'due' | 'status'>, today: string) => !!t.due && t.status !== 'done' && t.due < today;
const RANK: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 };
/** Most urgent first: by date (no date last), then by priority. */
export const byUrgency = (a: WorkTask, b: WorkTask) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || RANK[a.priority] - RANK[b.priority];
