import { expect, it } from 'vitest';
import { createMockRepositories } from './repositories';

const repo = createMockRepositories({ latency: 0 });

it('demo: a person leaves, their leads move, and six places are the limit', async () => {
  const before = await repo.workspace.team(), leaver = before.members.find((m) => m.name === 'Siddharth Pawar')!, other = before.members.find((m) => m.name === 'Neha Gupta')!;
  const { moved } = await repo.workspace.setMemberActive(leaver.id, false, other.id);
  expect(moved).toBeGreaterThan(0);
  expect((await repo.workspace.team()).members.find((m) => m.id === leaver.id)?.status).toBe('disabled');
  const invite = (n: number) => repo.workspace.invite({ name: `Person ${n}`, email: `p${n}@example.com`, role: 'sales_manager' });
  await expect((async () => { for (let n = 0; n < 7; n++) await invite(n); })()).rejects.toThrow('All 6 places are in use');
});

it('demo: a new business has its owner’s invite', async () => {
  const b = await repo.businesses.create({ name: 'Deccan Heights', legalName: 'Deccan Heights Pvt. Ltd.', city: 'Pune', plan: 'Growth', ownerName: 'Rohan Kale', ownerEmail: 'rohan@example.com', ownerPhone: '9876543210', languages: ['English'] });
  expect(await repo.platform.invites(b.id)).toEqual([expect.objectContaining({ email: 'rohan@example.com', status: 'waiting' })]);
});

it('demo: a sample website request goes from New to Live, with its address', async () => {
  const [change, page] = await repo.platform.websiteRequests();
  expect([change?.kind, page?.kind]).toEqual(['change', 'new']);
  await repo.platform.setWebsiteRequest(page!.id, { status: 'working' });
  await expect(repo.platform.setWebsiteRequest(page!.id, { status: 'done' })).rejects.toThrow('starting with https://');
  await repo.platform.setWebsiteRequest(page!.id, { status: 'done', url: 'https://homes.example.com/x' });
  expect((await repo.platform.websiteRequests()).at(-1)).toMatchObject({ id: page!.id, status: 'done', websiteUrl: 'https://homes.example.com/x' });
});
