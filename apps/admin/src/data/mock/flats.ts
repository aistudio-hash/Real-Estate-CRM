/**
 * Demo flats of project p1, with the database's rules (supabase/migrations/20261229000300_flat_bookings.sql) in memory.
 * The counts match p1's unit types in ./platform. Other demo projects have no list yet.
 */
import { todayIST } from '@/lib/format';
import { flatBookingSchema, flatCancelSchema, flatDueSchema, flatHoldSchema, flatListSchema, flatPaymentSchema } from '../schemas';
import type { Flat, FlatBooking, FunnelStage, ID, Lead, ProjectDetail } from '../types';
import type { FlatRepository } from '../repositories';

/** Share of the price at each step; the same plan as book_flat() in the database. */
const PLAN = [['Booking amount', 10], ['Registered agreement', 10], ['Plinth complete', 20], ['Half of the floor slabs', 15], ['All floor slabs', 15], ['Finishing work', 20], ['Possession', 10]] as const;
const TEAM: Record<ID, string> = { e1: 'Kavya Rao', e2: 'Siddharth Pawar', e3: 'Neha Gupta' };
const FACING = ['East, hill view', 'East', 'North-east, hill view', 'North-west', 'West', 'West, city view'];
const ME = 'Kavya Rao';

const plusDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 864e5).toISOString().slice(0, 10);
const newBooking = (id: ID, lead: Lead, price: number, soldBy: string | null, bookedOn: string, received: number): FlatBooking => ({
  id, leadId: lead.id, customerName: lead.customerName, soldBy, bookedOn, price, documents: [], mayEdit: true,
  instalments: PLAN.map(([label, pct], i) => ({ id: `${id}-i${i}`, label, amount: Math.round((price * pct) / 100), dueOn: i === 0 ? bookedOn : i === 1 ? plusDays(bookedOn, 30) : null })),
  payments: received ? [{ id: `${id}-p0`, amount: received, receivedOn: bookedOn, note: 'Booking amount' }] : [],
});

type Stored = Flat & { projectId: ID };
function seed(leads: Lead[], now: Date): Stored[] {
  const all = [['A', 24], ['B', 22]].flatMap(([tower, floors]) => Array.from({ length: Number(floors) }, (_, i) => Number(floors) - i).flatMap((floor) => FACING.map((facing, c): Stored => {
    const two = [0, 1, 4].includes(c) || (tower === 'B' && floor === 1 && c < 4);
    return { id: `f-${tower}${floor}${c + 1}`, projectId: 'p1', tower: String(tower), unitNo: `${floor}0${c + 1}`, floor, configuration: two ? '2 BHK' : '3 BHK', carpetSqft: two ? 742 : 1086,
      price: (two ? 8_400_000 : 12_400_000) + (floor - 1) * (two ? 40_000 : 60_000), facing, status: 'sold' };
  })));
  // Scattered but the same on every load: 46 flats of 2 BHK and 58 of 3 BHK are left.
  for (const [type, left] of [['2 BHK', 46], ['3 BHK', 58]] as const)
    all.filter((f) => f.configuration === type).map((f, i) => ({ f, at: (i * 53) % 137 })).sort((a, b) => a.at - b.at).slice(0, left).forEach(({ f }) => { f.status = 'free'; });
  const lead = (id: ID) => leads.find((l) => l.id === id)!;
  const free = all.filter((f) => f.status === 'free' && f.tower === 'A' && f.configuration === '3 BHK');
  Object.assign(free[4]!, { status: 'hold', hold: { by: ME, until: new Date(+now + 19 * 36e5).toISOString(), leadId: 'L6', customerName: lead('L6').customerName, mayRelease: true } });
  Object.assign(free[9]!, { status: 'hold', hold: { by: TEAM.e2, until: new Date(+now + 5 * 36e5).toISOString(), leadId: 'L3', customerName: lead('L3').customerName, mayRelease: true } });
  const sold = all.find((f) => f.status === 'sold' && f.tower === 'A' && f.configuration === '3 BHK' && f.floor < 16)!;
  sold.booking = { ...newBooking('fb1', lead('L13'), sold.price, ME, plusDays(todayIST(now), -40), sold.price / 10), documents: ['identity', 'booking_form'] };
  return all;
}

export function createMockFlats({ leads, projects, moveStage, addLine, nextId, delay, fail, now }: {
  leads: Lead[]; projects: ProjectDetail[]; moveStage: (id: ID, to: FunnelStage) => Promise<unknown>; addLine: (leadId: ID, title: string) => void;
  nextId: () => ID; delay: <T>(v: T) => Promise<T>; fail: (msg: string, field?: string) => Promise<never>; now: Date;
}): FlatRepository {
  let flats = seed(leads, now);
  const refuse = (e: { issues: { message: string; path: PropertyKey[] }[] }) => fail(e.issues[0]!.message, String(e.issues[0]!.path[0] ?? ''));
  const freeUp = (f: Flat) => { f.status = 'free'; delete f.hold; delete f.booking; };
  const current = () => { for (const f of flats) if (f.hold && f.hold.until <= new Date().toISOString()) freeUp(f); return flats; };
  const booked = (match: (b: FlatBooking) => boolean) => current().find((f) => f.booking && match(f.booking)) as (Stored & { booking: FlatBooking }) | undefined;
  /** The project card follows the flats; a flat on hold still counts as available. */
  const count = (projectId: ID) => {
    const p = projects.find((x) => x.id === projectId), mine = flats.filter((f) => f.projectId === projectId);
    if (!p || !mine.length) return;
    p.unitTypes = [...new Set(mine.map((f) => `${f.configuration}|${f.carpetSqft}`))].map((key) => {
      const same = mine.filter((f) => `${f.configuration}|${f.carpetSqft}` === key);
      return { id: `${projectId}|${key}`, configuration: same[0]!.configuration, carpetSqft: same[0]!.carpetSqft, price: Math.min(...same.map((f) => f.price)), total: same.length, available: same.filter((f) => f.status !== 'sold').length };
    });
    p.configurations = [...new Set(p.unitTypes.map((u) => u.configuration))].sort();
    p.carpetSqft = [Math.min(...p.unitTypes.map((u) => u.carpetSqft)), Math.max(...p.unitTypes.map((u) => u.carpetSqft))];
    p.startingPrice = Math.min(...p.unitTypes.map((u) => u.price));
  };
  const sorted = (projectId: ID) => current().filter((f) => f.projectId === projectId)
    .sort((a, b) => a.tower.localeCompare(b.tower) || b.floor - a.floor || a.unitNo.localeCompare(b.unitNo, 'en', { numeric: true }));

  return {
    list: (projectId) => delay(sorted(projectId) as Flat[]),
    importList: (projectId, raw) => {
      const parsed = flatListSchema.safeParse({ rows: raw });
      if (!parsed.success) return refuse(parsed.error);
      let added = 0;
      for (const { sold, ...row } of parsed.data.rows) {
        let f = flats.find((x) => x.projectId === projectId && x.tower.toLowerCase() === row.tower.toLowerCase() && x.unitNo.toLowerCase() === row.unitNo.toLowerCase());
        if (f) Object.assign(f, { ...row, tower: f.tower, unitNo: f.unitNo }); else { flats.push(f = { id: `f${nextId()}`, projectId, status: 'free', ...row }); added++; }
        if (sold !== undefined && !f.booking) { if (sold) { delete f.hold; f.status = 'sold'; } else if (f.status === 'sold') f.status = 'free'; }
      }
      count(projectId);
      return delay({ added, updated: parsed.data.rows.length - added });
    },
    remove: (id) => {
      const f = flats.find((x) => x.id === id);
      if (!f) return fail('Flat not found');
      if (f.booking) return fail('This flat has a booking in its history, so it stays in the list');
      flats = flats.filter((x) => x !== f); count(f.projectId);
      return delay(undefined);
    },
    hold: (id, leadId) => {
      const parsed = flatHoldSchema.safeParse({ leadId });
      if (!parsed.success) return refuse(parsed.error);
      const f = current().find((x) => x.id === id), l = leads.find((x) => x.id === leadId);
      if (!f || !l) return fail(f ? 'Lead not found' : 'Flat not found');
      if (f.status !== 'free') return fail(`This flat is already ${f.status === 'sold' ? 'sold' : 'on hold'}`);
      f.status = 'hold'; f.hold = { by: ME, until: new Date(Date.now() + 864e5).toISOString(), leadId, customerName: l.customerName, mayRelease: true };
      addLine(leadId, `Flat ${f.unitNo} put on hold for 24 hours`);
      return delay(undefined);
    },
    release: (id) => { const f = flats.find((x) => x.id === id); if (f?.hold) freeUp(f); return delay(undefined); },
    book: async (id, raw) => {
      const parsed = flatBookingSchema.safeParse(raw);
      if (!parsed.success) return refuse(parsed.error);
      const i = parsed.data, f = current().find((x) => x.id === id), l = leads.find((x) => x.id === i.leadId);
      if (!f || !l) return fail(f ? 'Lead not found' : 'Flat not found');
      if (f.status === 'sold') return fail('This flat is already sold');
      if (f.hold && f.hold.leadId !== l.id) return fail('This flat is on hold for another customer');
      await moveStage(l.id, 'booking'); // refuses a lead marked "Not a fit"
      l.projectId = f.projectId; delete f.hold; f.status = 'sold';
      f.booking = newBooking(`fb${nextId()}`, l, i.price, TEAM[i.soldBy] ?? null, todayIST(), i.received);
      addLine(l.id, `Booked flat ${f.unitNo}`); count(f.projectId);
      return delay(undefined);
    },
    cancel: async (id, reason) => {
      const parsed = flatCancelSchema.safeParse({ reason });
      if (!parsed.success) return refuse(parsed.error);
      const f = booked((b) => b.id === id);
      if (!f) return fail('Booking not found');
      const { leadId } = f.booking;
      freeUp(f); count(f.projectId);
      if (!booked((b) => b.leadId === leadId)) await moveStage(leadId, 'negotiation');
      addLine(leadId, `Booking of flat ${f.unitNo} cancelled: ${parsed.data.reason}`);
      return delay(undefined);
    },
    recordPayment: (id, raw) => {
      const parsed = flatPaymentSchema.safeParse(raw);
      if (!parsed.success) return refuse(parsed.error);
      const b = booked((x) => x.id === id)?.booking;
      if (!b) return fail('Booking not found');
      if (b.payments.reduce((a, p) => a + p.amount, 0) + parsed.data.amount > b.price) return fail('This is more than what is left to pay', 'amount');
      if (parsed.data.receivedOn > todayIST()) return fail('Pick the day the money came in', 'receivedOn');
      b.payments.push({ id: `fp${nextId()}`, ...parsed.data }); b.payments.sort((a, c) => a.receivedOn.localeCompare(c.receivedOn));
      return delay(undefined);
    },
    removePayment: (id) => {
      const b = booked((x) => x.payments.some((p) => p.id === id))?.booking;
      if (!b) return fail('Payment not found');
      b.payments = b.payments.filter((p) => p.id !== id);
      return delay(undefined);
    },
    setDocument: (id, document, received) => {
      const b = booked((x) => x.id === id)?.booking;
      if (!b) return fail('Booking not found');
      b.documents = [...b.documents.filter((d) => d !== document), ...(received ? [document] : [])];
      return delay(undefined);
    },
    setDue: (id, dueOn, all) => {
      const parsed = flatDueSchema.safeParse({ dueOn, all });
      if (!parsed.success) return refuse(parsed.error);
      const f = booked((x) => x.instalments.some((i) => i.id === id));
      if (!f) return fail('Booking not found');
      const at = f.booking.instalments.findIndex((i) => i.id === id);
      for (const x of flats) if (x.booking && (all ? x.projectId === f.projectId : x === f)) x.booking.instalments[at]!.dueOn = dueOn;
      return delay(undefined);
    },
  };
}
