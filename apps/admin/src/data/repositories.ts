/**
 * Repository interfaces — the only way UI code reaches data.
 * Today: in-memory mock implementations over the demo dataset.
 * Later: swap `mockRepositories` for API adapters implementing the same interfaces.
 */
import type { AttentionItem, DashboardSummary, Executive, FunnelStage, ID, Lead, Project, QualificationStatus } from './types';
import * as db from './mock/dataset';

export interface LeadQuery { search?: string; qualification?: QualificationStatus | 'all'; stage?: FunnelStage; projectId?: ID; }

export interface LeadRepository {
  list(query?: LeadQuery): Promise<Lead[]>;
  get(id: ID): Promise<Lead | undefined>;
  create(input: Omit<Lead, 'id' | 'createdAt'>): Promise<Lead>;
  update(id: ID, patch: Partial<Lead>): Promise<Lead>;
}
export interface ProjectRepository { list(): Promise<Project[]>; get(id: ID): Promise<Project | undefined>; }
export interface TeamRepository { list(): Promise<Executive[]>; }
export interface DashboardRepository { summary(): Promise<DashboardSummary>; attention(): Promise<AttentionItem[]>; }

export interface Repositories { leads: LeadRepository; projects: ProjectRepository; team: TeamRepository; dashboard: DashboardRepository; }

/** Simulated latency so loading states are designed for, not assumed away. */
const delay = <T,>(value: T, ms = 120) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), ms));

function createMockRepositories(): Repositories {
  const leads = [...db.leads];
  let seq = leads.length;
  return {
    leads: {
      list: (q = {}) => {
        const s = q.search?.trim().toLowerCase();
        return delay(leads.filter((l) =>
          (!s || l.customerName.toLowerCase().includes(s) || l.phoneMasked.includes(s)) &&
          (!q.qualification || q.qualification === 'all' || l.qualification === q.qualification) &&
          (!q.stage || l.stage === q.stage) &&
          (!q.projectId || l.projectId === q.projectId)));
      },
      get: (id) => delay(leads.find((l) => l.id === id)),
      create: (input) => {
        const lead: Lead = { ...input, id: 'L' + ++seq, createdAt: new Date().toISOString().slice(0, 10) };
        leads.unshift(lead);
        return delay(lead);
      },
      update: (id, patch) => {
        const i = leads.findIndex((l) => l.id === id);
        if (i < 0) return Promise.reject(new Error('Lead not found: ' + id));
        leads[i] = { ...leads[i], ...patch };
        return delay(leads[i]);
      },
    },
    projects: { list: () => delay(db.projects), get: (id) => delay(db.projects.find((p) => p.id === id)) },
    team: { list: () => delay(db.executives) },
    dashboard: { summary: () => delay(db.dashboardSummary), attention: () => delay(db.attention) },
  };
}

export const repositories: Repositories = createMockRepositories();
