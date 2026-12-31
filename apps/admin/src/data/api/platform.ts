import type { TeamMember } from '@fms/shared/billing';
import type { AmuwaTeamRepository, BusinessRepository, PlatformRepository } from '../repositories';
import { RepositoryError } from '../errors';
import type { AuditEvent, BusinessDetail, User } from '../types';
import { formatWhen } from '@/lib/format';
import { useSession } from '@/store/session';
import type { ApiFetch } from './client';
import { notConnected } from './notConnected';

/**
 * Super Admin, real data (plan 3): businesses, people and the audit log. Integrations and platform settings are not
 * connected yet; the overview's AI minutes, trend and uptime stay at zero and the screen says "not connected yet".
 */
export function createApiPlatform(api: ApiFetch): { businesses: BusinessRepository; platform: PlatformRepository } {
  // Everyone else sees only their own business, so the screens can name it.
  const list = async () => useSession.getState().session?.role === 'super_admin' ? api<BusinessDetail[]>('/platform/businesses')
    : [await api<BusinessDetail>('/business')];
  const users = async (businessId?: string) =>
    (await api<(Omit<User, 'lastActive'> & { lastActive: string | null })[]>(`/platform/users${businessId ? `?businessId=${businessId}` : ''}`))
      .map((u): User => ({ ...u, lastActive: u.lastActive ? formatWhen(u.lastActive) : 'Never' }));
  return {
    businesses: {
      list,
      get: async (id) => (await list()).find((b) => b.id === id),
      // The owner's phone is not stored yet (it arrives with invites).
      create: (i) => api<BusinessDetail>('/platform/businesses', { method: 'POST', body: { name: i.name, city: i.city, legalName: i.legalName, plan: i.plan, ownerName: i.ownerName, ownerEmail: i.ownerEmail, languages: i.languages } }),
      setStatus: (id, status, reason) => api<BusinessDetail>(`/platform/businesses/${id}/status`, { method: 'POST', body: { status, reason } }),
    },
    platform: notConnected<PlatformRepository>('platformSettings', {
      users,
      invites: (id) => api(`/platform/businesses/${id}/invites`),
      inviteAdmin: async (id, input) => { await api(`/platform/businesses/${id}/invites`, { method: 'POST', body: input }); },
      websiteRequests: () => api('/platform/website-requests'),
      setWebsiteRequest: async (id, input) => { await api(`/platform/website-requests/${id}`, { method: 'PUT', body: input }); },
      audit: async () => (await api<AuditEvent[]>('/platform/audit')).map((e) => ({ ...e, at: formatWhen(e.at) })),
      stats: async () => {
        const bs = await list();
        return {
          activeBusinesses: bs.filter((b) => b.status === 'active').length, suspendedBusinesses: bs.filter((b) => b.status === 'suspended').length,
          users: bs.reduce((n, b) => n + b.users, 0), leadsThisMonth: bs.reduce((n, b) => n + b.leadsThisMonth, 0),
          leadsDeltaPct: 0, aiMinutes: 0, aiMinutesQuota: 0, uptimePct: 0, leadsTrend: [],
        };
      },
    }),
  };
}

/** Amuwa's own people and their levels. */
export function createApiAmuwaTeam(api: ApiFetch): AmuwaTeamRepository {
  const list = () => api<TeamMember[]>('/platform/team');
  return {
    list,
    add: (input) => api<TeamMember>('/platform/team', { method: 'POST', body: input }),
    update: async (id, change) => {
      const now = (await list()).find((m) => m.id === id);
      if (!now) throw new RepositoryError('Person not found');
      const next = { ...now, ...change };
      await api(`/platform/team/${id}`, { method: 'PUT', body: { access: next.access, clientIds: next.clientIds, active: next.status !== 'disabled' } });
      return next;
    },
  };
}

/** Acting on behalf of a business: changes allowed for one hour, every one under the Super Admin's own name. */
export const createActing = (api: ApiFetch) => ({
  start: (businessId: string, reason: string) => api<{ businessId: string; until: string }>('/acting', { method: 'POST', body: { businessId, reason } }),
  stop: () => api<{ stopped: true }>('/acting', { method: 'DELETE' }),
});
