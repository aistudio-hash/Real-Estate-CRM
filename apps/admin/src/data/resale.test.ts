import { describe, expect, it } from 'vitest';
import { createMockRepositories } from './repositories';
import type { ResaleInput, VisitInput } from './schemas';

const fresh = () => createMockRepositories({ latency: 0 });
const flat: ResaleInput = { configuration: '1 BHK', building: 'Green Park', name: '1 BHK resale, Green Park', areaSqft: 450, floor: '2', condition: 'owner', locality: 'Nerul', city: 'Navi Mumbai', pincode: '400706', priceLakh: 60, ownerName: 'Test Owner', ownerPhone: '9800000111', ownerNote: 'Flat 201' };
const inDays = (n: number) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5).toISOString().slice(0, 10);

describe('resale properties (demo data)', () => {
  it('adds one for sale, refuses the same title twice, and saves changes', async () => {
    const r = fresh();
    const p = await r.projects.createResale(flat, 'b1');
    expect(p).toMatchObject({ kind: 'resale', status: 'selling', startingPrice: 6_000_000, resale: { building: 'Green Park', condition: 'owner', owner: { name: 'Test Owner' } } });
    await expect(r.projects.createResale({ ...flat, name: flat.name.toUpperCase() }, 'b1')).rejects.toMatchObject({ field: 'name' });
    expect(await r.projects.updateResale(p.id, { ...flat, priceLakh: 58 })).toMatchObject({ name: flat.name, startingPrice: 5_800_000 });
  });
  it('takes no new visit once it is sold', async () => {
    const r = fresh();
    const p = await r.projects.createResale(flat, 'b1');
    expect((await r.projects.setResaleStatus(p.id, 'sold_out')).status).toBe('sold_out');
    const lead = await r.leads.create({ customerName: 'Test Buyer', phone: '9800000222', email: '', language: 'Hindi', projectId: 'p1', source: 'Walk-in', ownerId: 'e1', propertyType: '', budgetMinLakh: '', budgetMaxLakh: '', notes: '' });
    await expect(r.siteVisits.schedule({ leadId: lead.id, projectId: p.id, date: inDays(20), time: '11:00' })).rejects.toMatchObject({ field: 'projectId' });
  });
});

describe('one salesperson, two projects (demo data)', () => {
  it('warns about the other visit, books it anyway when told to, and lets a colleague take it', async () => {
    const r = fresh();
    const lead = (n: number) => r.leads.create({ customerName: `Test Buyer ${n}`, phone: `980000033${n}`, email: '', language: 'Hindi', projectId: 'p1', source: 'Walk-in', ownerId: 'e1', propertyType: '', budgetMinLakh: '', budgetMaxLakh: '', notes: '' });
    const visit = async (n: number, over: Partial<VisitInput>): Promise<VisitInput> => ({ leadId: (await lead(n)).id, projectId: 'p1', date: inDays(21), time: '11:00', ownerId: 'e1', ...over });
    await r.siteVisits.schedule(await visit(1, {}));
    const second = await visit(2, { projectId: 'p2', time: '11:30' });
    await expect(r.siteVisits.schedule(second)).rejects.toMatchObject({ code: 'HOST_BUSY' });
    await expect(r.siteVisits.schedule({ ...second, anyway: true })).resolves.toMatchObject({ projectId: 'p2' });
    await expect(r.siteVisits.schedule(await visit(3, { projectId: 'p2', ownerId: 'e2' }))).resolves.toMatchObject({ ownerId: 'e2' });
    await expect(r.siteVisits.schedule(await visit(4, { time: '12:30' }))).resolves.toMatchObject({ status: 'scheduled' });
  });
});
