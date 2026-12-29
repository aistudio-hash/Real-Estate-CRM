/** Flat rules that need no server: which instalments the money covers, the totals of a project, and reading the admin's list of flats. */
import type { Flat, FlatBooking, FlatDocument, FlatInstalment } from './types';
import { flatRowSchema, type FlatRow } from './schemas';
import { norm } from './importFile';
import { todayIST } from '@/lib/format';

export const FLAT_DOCUMENTS: { id: FlatDocument; label: string }[] = [
  { id: 'identity', label: 'PAN and Aadhaar' }, { id: 'booking_form', label: 'Signed booking form' },
  { id: 'agreement', label: 'Agreement for sale' }, { id: 'loan_letter', label: 'Home loan letter' },
];

export type InstalmentState = 'paid' | 'late' | 'next' | 'later';
export const received = (b: FlatBooking) => b.payments.reduce((a, p) => a + p.amount, 0);
/** Money fills the instalments in order; `left` is what is still open on each. `late`: past its date and not fully paid. */
export function instalmentStates(b: FlatBooking, today = todayIST()): (FlatInstalment & { state: InstalmentState; left: number })[] {
  let money = received(b), nextFound = false;
  return b.instalments.map((i) => {
    const left = Math.max(0, i.amount - money);
    money = Math.max(0, money - i.amount);
    if (left === 0) return { ...i, left, state: 'paid' };
    if (i.dueOn && i.dueOn < today) { nextFound = true; return { ...i, left, state: 'late' }; }
    const state = nextFound ? 'later' : 'next';
    nextFound = true;
    return { ...i, left, state };
  });
}

/** The booked flats the caller may see, most urgent first (late, then by date, stages without a date last), with the project's money totals. */
export function bookingBook(flats: Flat[], today = todayIST()) {
  const soon = todayIST(new Date(Date.parse(today) + 30 * 864e5));
  const rows = flats.flatMap((flat) => {
    if (!flat.booking) return [];
    const open = instalmentStates(flat.booking, today).filter((i) => i.state !== 'paid');
    return [{ flat, booking: flat.booking, wait: open[0], late: open.filter((i) => i.state === 'late').reduce((a, i) => a + i.left, 0),
      soon: open.filter((i) => i.state !== 'late' && i.dueOn && i.dueOn <= soon).reduce((a, i) => a + i.left, 0) }];
  }).sort((a, b) => (a.wait ? a.wait.dueOn ?? '9998' : '9999').localeCompare(b.wait ? b.wait.dueOn ?? '9998' : '9999'));
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  return { rows, value: sum((r) => r.booking.price), received: sum((r) => received(r.booking)), soon: sum((r) => r.soon), late: sum((r) => r.late), lateCount: rows.filter((r) => r.late > 0).length };
}

/** "₹84,00,000", "84 L", "1.2 Cr" or a bare 84 (lakh, as in the project form) as rupees; NaN when it can't be told. */
export function parsePrice(raw: unknown): number {
  const t = String(raw ?? '').toLowerCase().replace(/[₹,\s]|rs\.?|inr|\/-/g, '');
  const m = /^(\d+(?:\.\d+)?)(crores?|cr|lakhs?|lacs?|l)?\.?$/.exec(t);
  if (!m) return NaN;
  const n = Number(m[1]);
  // A bare number between 5,000 and 1 lakh is neither lakh nor a flat's price in rupees.
  const times = m[2] ? (m[2].startsWith('c') ? 1e7 : 1e5) : n <= 5000 ? 1e5 : n >= 1e5 ? 1 : NaN;
  return Math.round(n * times);
}

const HEADERS = {
  unitNo: ['flat no', 'flat number', 'flat', 'unit no', 'unit number', 'unit', 'flat unit no'],
  configuration: ['type', 'configuration', 'config', 'flat type', 'unit type', 'bhk', 'typology'],
  carpetSqft: ['carpet area', 'carpet', 'area', 'carpet sqft', 'carpet sq ft', 'area sqft', 'area sq ft', 'rera carpet', 'rera carpet area', 'carpet area sqft', 'carpet area sq ft'],
  price: ['price', 'cost', 'amount', 'rate', 'agreement value', 'total price', 'flat cost', 'price in lakh', 'price lakh', 'total cost'],
  tower: ['tower', 'wing', 'building', 'block'], floor: ['floor', 'floor no', 'floor number'], facing: ['facing', 'view', 'direction'],
  status: ['status', 'availability', 'sold'],
} as const;
type Column = keyof typeof HEADERS;
const NEEDED: [Column, string][] = [['unitNo', 'Flat no'], ['configuration', 'Type'], ['carpetSqft', 'Carpet area'], ['price', 'Price']];

const parseType = (v: string) => { const t = v.trim(); const bhk = /^([1-4])(?:\.0)?\s*(?:bhk|bed(?:room)?s?)?$/i.exec(t); return bhk ? `${bhk[1]} BHK` : t.charAt(0).toUpperCase() + t.slice(1).toLowerCase(); };
const parseFloor = (v: string, unitNo: string) => {
  if (/^g(round|f)?$/i.test(v)) return 0;
  if (v) return Number(v.replace(/(st|nd|rd|th)?\s*(floor)?$/i, ''));
  const digits = unitNo.replace(/\D/g, ''); // 1203 is on floor 12
  return digits.length >= 3 ? Number(digits.slice(0, -2)) : 0;
};

/** The flats in the admin's file, and the rows that can't be used, numbered as in the sheet (the header is row 1). */
export function readFlatRows(table: unknown[][]): { rows: FlatRow[]; missing: string[]; bad: { row: number; why: string }[] } {
  // Many price sheets have a title above the header, so the header is the first row that names a flat column.
  const at = Math.max(0, table.findIndex((r) => r.some((c) => (HEADERS.unitNo as readonly string[]).includes(norm(String(c ?? ''))))));
  const header = (table[at] ?? []).map((c) => norm(String(c ?? '').replace(/\(.*?\)|₹/g, ' ')));
  const col = Object.fromEntries(Object.entries(HEADERS).map(([k, names]) => [k, header.findIndex((h) => (names as readonly string[]).includes(h))])) as Record<Column, number>;
  const missing = NEEDED.filter(([k]) => col[k] < 0).map(([, label]) => label);
  const rows: FlatRow[] = [], bad: { row: number; why: string }[] = [], seen = new Set<string>();
  if (missing.length) return { rows, missing, bad };
  table.slice(at + 1).forEach((r, i) => {
    const cell = (k: Column) => (col[k] < 0 ? '' : String(r[col[k]] ?? '').trim());
    if (!r.some((c) => String(c ?? '').trim())) return;
    const row = at + i + 2, refuse = (why: string) => { bad.push({ row, why }); };
    const status = cell('status').toLowerCase();
    const sold = /^(sold|booked|yes|registered)$/.test(status) ? true : /^(free|available|unsold|vacant|open|no)$/.test(status) ? false : undefined;
    if (status && sold === undefined) return refuse(`Status “${cell('status')}” is not Free or Sold`);
    const parsed = flatRowSchema.safeParse({ tower: cell('tower'), unitNo: cell('unitNo'), floor: parseFloor(cell('floor'), cell('unitNo')), configuration: parseType(cell('configuration')),
      carpetSqft: Math.round(parseFloat(cell('carpetSqft').replace(/,/g, ''))), price: parsePrice(cell('price')), facing: cell('facing'), ...(sold === undefined ? {} : { sold }) });
    if (!parsed.success) return refuse(parsed.error.issues[0]!.message);
    const key = `${parsed.data.tower}|${parsed.data.unitNo}`.toLowerCase();
    if (seen.has(key)) return refuse(`Flat ${parsed.data.unitNo} is in the list twice`);
    seen.add(key); rows.push(parsed.data);
  });
  return { rows, missing, bad };
}
