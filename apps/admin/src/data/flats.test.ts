import { beforeEach, describe, expect, it } from 'vitest';
import { bookingBook, instalmentStates, parsePrice, readFlatRows, received } from './flats';
import { createMockRepositories, type Repositories } from './repositories';
import { todayIST } from '@/lib/format';
import type { Flat, FlatBooking } from './types';

describe('reading the admin’s flat list', () => {
  it('understands prices as people write them', () => {
    const cases: [unknown, number][] = [['₹84,00,000', 8_400_000], ['84 L', 8_400_000], ['1.2 Cr', 12_000_000], ['Rs. 95 lakhs', 9_500_000], [84.5, 8_450_000], [8400000, 8_400_000], ['8400000/-', 8_400_000]];
    for (const [text, rupees] of cases) expect(parsePrice(text), String(text)).toBe(rupees);
    for (const text of ['', 'on request', '50000', '84-90 L']) expect(parsePrice(text), text).toBeNaN();
  });

  it('finds the header under a title, fills the floor from the flat number, and lists the rows it cannot use', () => {
    const r = readFlatRows([
      ['Aaranya price list'], [],
      ['Wing', 'Flat No.', 'Type', 'Carpet Area (sq ft)', 'Price (₹)', 'Status'],
      ['A', 1203, '2bhk', '742', '84 L', 'Available'], ['A', '1204', '3 BHK', 1086, 12400000, 'SOLD'], ['', '', '', '', '', ''],
      ['A', '1203', '2 BHK', 742, '84 L', ''], ['A', '1205', '2.5 BHK', 800, '90 L', ''], ['A', '1206', '2 BHK', 742, 'ask', ''], ['A', '1207', '2 BHK', 742, '84 L', 'maybe'],
    ]);
    expect(r.missing).toEqual([]);
    expect(r.rows).toEqual([
      { tower: 'A', unitNo: '1203', floor: 12, configuration: '2 BHK', carpetSqft: 742, price: 8_400_000, facing: '', sold: false },
      { tower: 'A', unitNo: '1204', floor: 12, configuration: '3 BHK', carpetSqft: 1086, price: 12_400_000, facing: '', sold: true },
    ]);
    expect(r.bad.map((b) => b.row)).toEqual([7, 8, 9, 10]);
    expect(r.bad[0]!.why).toContain('twice');
  });

  it('says which columns are missing', () => {
    expect(readFlatRows([['Flat no', 'Type'], ['101', '1 BHK']])).toMatchObject({ rows: [], missing: ['Carpet area', 'Price'] });
  });
});

const booking = (over: Partial<FlatBooking> = {}): FlatBooking => ({
  id: 'b', leadId: 'l', customerName: 'Test', soldBy: null, bookedOn: '2026-12-01', price: 1000, documents: [], mayEdit: true, payments: [],
  instalments: [{ id: '1', label: 'Booking amount', amount: 100, dueOn: '2026-12-01' }, { id: '2', label: 'Agreement', amount: 100, dueOn: '2026-12-31' }, { id: '3', label: 'Plinth', amount: 800, dueOn: null }], ...over,
});
const paid = (amount: number) => [{ id: 'p', amount, receivedOn: '2026-12-01', note: '' }];
const flat = (id: string, b?: FlatBooking) => ({ id, booking: b }) as Flat;

describe('instalments', () => {
  it('money fills them in order; the rest of a part-paid one is late after its date', () => {
    const at = (today: string, amount: number) => instalmentStates(booking({ payments: amount ? paid(amount) : [] }), today).map((s) => [s.state, s.left]);
    expect(at('2026-12-20', 100)).toEqual([['paid', 0], ['next', 100], ['later', 800]]);
    expect(at('2026-12-31', 150)).toEqual([['paid', 0], ['next', 50], ['later', 800]]);
    expect(at('2027-01-01', 150)).toEqual([['paid', 0], ['late', 50], ['later', 800]]);
    expect(at('2027-01-01', 1000).every(([s]) => s === 'paid')).toBe(true);
  });

  it('the list puts late customers first and adds up the money', () => {
    const b = bookingBook([flat('free'), flat('done', booking({ payments: paid(1000) })), flat('next', booking({ payments: paid(100) })), flat('late', booking())], '2026-12-20');
    expect(b.rows.map((r) => r.flat.id)).toEqual(['late', 'next', 'done']);
    expect(b).toMatchObject({ value: 3000, received: 1100, late: 100, lateCount: 1, soon: 200 });
  });
});

describe('demo flats follow the same rules as the database', () => {
  let r: Repositories;
  beforeEach(() => { r = createMockRepositories({ latency: 0 }); });
  const flats = () => r.flats.list('p1');
  const free = async () => (await flats()).filter((f) => f.status === 'free');
  const one = async (id: string) => (await flats()).find((f) => f.id === id)!;
  const input = (f: Flat, over = {}) => ({ leadId: 'L1', price: f.price, soldBy: 'e1', received: 500_000, ...over });

  it('matches the numbers on the project card', async () => {
    const p = (await r.projects.getDetailed('p1'))!, all = await flats();
    for (const u of p.unitTypes) {
      const same = all.filter((f) => f.configuration === u.configuration);
      expect([same.length, same.filter((f) => f.status !== 'sold').length, Math.min(...same.map((f) => f.price))]).toEqual([u.total, u.available, u.price]);
    }
    expect(await r.flats.list('p2')).toEqual([]);
  });

  it('a hold keeps the flat for one customer; booking sells it once and moves the lead', async () => {
    const [f] = await free();
    await r.flats.hold(f!.id, 'L1');
    await expect(r.flats.hold(f!.id, 'L3')).rejects.toThrow('already on hold');
    await expect(r.flats.book(f!.id, input(f!, { leadId: 'L3' }))).rejects.toThrow('another customer');
    await expect(r.flats.book(f!.id, input(f!, { received: f!.price / 2 }))).rejects.toMatchObject({ field: 'received' });
    const before = (await r.projects.getDetailed('p1'))!.unitTypes.reduce((a, u) => a + u.available, 0);
    await r.flats.book(f!.id, input(f!));
    const b = (await one(f!.id)).booking!;
    expect(b.instalments.reduce((a, i) => a + i.amount, 0)).toBe(f!.price);
    expect((await r.leads.get('L1'))!.stage).toBe('booking');
    expect((await r.projects.getDetailed('p1'))!.unitTypes.reduce((a, u) => a + u.available, 0)).toBe(before - 1);
    await expect(r.flats.book(f!.id, input(f!, { leadId: 'L3' }))).rejects.toThrow('already sold');
  });

  it('a lead marked "Not a fit" is refused and the flat stays free', async () => {
    const [f] = await free();
    await expect(r.flats.book(f!.id, input(f!, { leadId: 'L10' }))).rejects.toThrow('Not a fit');
    expect((await one(f!.id)).status).toBe('free');
  });

  it('payments, papers, dates and a cancelled booking', async () => {
    const [f] = await free();
    await r.flats.book(f!.id, input(f!, { received: 0 }));
    const id = (await one(f!.id)).booking!.id;
    await expect(r.flats.recordPayment(id, { amount: f!.price + 1, receivedOn: todayIST(), note: '' })).rejects.toMatchObject({ field: 'amount' });
    await r.flats.recordPayment(id, { amount: 700, receivedOn: todayIST(), note: 'cheque' });
    await r.flats.setDocument(id, 'agreement', true);
    let b = (await one(f!.id)).booking!;
    expect([received(b), b.documents]).toEqual([700, ['agreement']]);
    await r.flats.setDue(b.instalments[2]!.id, '2027-06-01', true);
    expect((await flats()).filter((x) => x.booking).every((x) => x.booking!.instalments[2]!.dueOn === '2027-06-01')).toBe(true);
    await r.flats.removePayment(b.payments[0]!.id);
    b = (await one(f!.id)).booking!;
    expect(received(b)).toBe(0);
    await r.flats.cancel(id, 'Loan refused');
    expect(await one(f!.id)).not.toHaveProperty('booking');
    expect((await r.leads.get('L1'))!.stage).toBe('negotiation');
  });

  it('a new list changes prices, adds flats and leaves bookings alone', async () => {
    const sold = (await flats()).find((f) => f.booking)!;
    const row = (f: Pick<Flat, 'tower' | 'unitNo'>, sold?: boolean) => ({ tower: f.tower, unitNo: f.unitNo, floor: 1, configuration: '2 BHK' as const, carpetSqft: 742, price: 9_000_000, facing: '', sold });
    expect(await r.flats.importList('p1', [row(sold, false), row({ tower: 'C', unitNo: '101' })])).toEqual({ added: 1, updated: 1 });
    expect(await one(sold.id)).toMatchObject({ status: 'sold', price: 9_000_000, booking: { price: sold.booking!.price } });
  });
});
