/** Test helper: a fake landing API (free times, bookings, enquiries) for the landing page tests. */
import { vi } from 'vitest';

export const SLOTS = [
  { id: '2026-12-26T05:30:00+00:00', label: 'Sat 26 Dec, 11 AM' },
  { id: '2026-12-26T06:30:00+00:00', label: 'Sat 26 Dec, 12 PM' },
  { id: '2026-12-27T04:30:00+00:00', label: 'Sun 27 Dec, 10 AM' },
];
const FACTS = { name: 'Test Project', locality: 'Ulwe', city: 'Navi Mumbai', possession: 'Dec 2028', reraId: 'P52000000001', amenities: ['Pool'],
  configurations: ['2 BHK', '3 BHK'], unitTypes: [{ configuration: '2 BHK', carpetSqft: 650, price: 8500000, available: 12 }] };
export const BOOKED = { result: 'booked', slot: SLOTS[0], text: 'Your visit to Test Project is booked for Sat 26 Dec, 11 AM. See you there!' };

const json = (status: number, data: unknown) => new Response(JSON.stringify({ success: true, data }), { status, headers: { 'Content-Type': 'application/json' } });

/** Stubs fetch. Each /book call takes the next answer from `bookings` (the last one repeats). */
export function landingApi(...bookings: object[]) {
  const answers = bookings.length ? bookings : [BOOKED];
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/slots')) return json(200, { result: 'slots', slots: SLOTS, facts: FACTS });
    if (url.endsWith('/book')) return json(200, answers.length > 1 ? answers.shift() : answers[0]);
    return json(202, { accepted: true });
  });
  vi.stubGlobal('fetch', fetchMock);
  /** The JSON bodies posted to addresses ending with `end`. */
  const posted = (end: string) => fetchMock.mock.calls.filter(([u]) => u.endsWith(end))
    .map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)) as Record<string, unknown>);
  return { fetchMock, posted };
}
