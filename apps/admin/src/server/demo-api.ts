/**
 * The demo's own answers for the public pages. The demo must never reach a database, whatever settings its host has: on 29 Dec 2026 a visit
 * booked on the demo's project page became a lead in the live CRM. So in demo mode the API route stops here. The pages look and answer as
 * usual, and nothing typed into them is read, saved or sent. The staff screens never call the API in the demo (data/mock).
 */
import type { LandingFacts } from '@/data/website';

export const isDemo = () => process.env.NEXT_PUBLIC_DATA !== 'api';

/** The four made-up projects, as their pages show them. */
const PROJECTS: Record<string, LandingFacts> = {
  'bab1ca97-da5e-40a0-be85-0cc1f3eec9e0': {
    name: 'Kharghar Horizon Residency', locality: 'Sector 35, Kharghar', city: 'Navi Mumbai', possession: 'Dec 2028', reraId: 'P52000048291',
    amenities: [], configurations: ['1 BHK', '2 BHK', '3 BHK'],
    unitTypes: [{ configuration: '1 BHK', carpetSqft: 450, price: 4800000, available: 40 }, { configuration: '2 BHK', carpetSqft: 700, price: 7500000, available: 50 }, { configuration: '3 BHK', carpetSqft: 1050, price: 11500000, available: 30 }],
  },
  '05b93133-03b2-4ef2-8ace-22bb27911dc2': {
    name: 'Saffron Square', locality: 'Sector 19, Ulwe', city: 'Navi Mumbai', possession: 'Jun 2029', reraId: 'P52000056733',
    amenities: [], configurations: ['1 BHK', '2 BHK', '3 BHK'],
    unitTypes: [{ configuration: '1 BHK', carpetSqft: 420, price: 5200000, available: 80 }, { configuration: '2 BHK', carpetSqft: 650, price: 8200000, available: 160 }, { configuration: '3 BHK', carpetSqft: 980, price: 12400000, available: 60 }],
  },
  '33030ba1-85f8-4a84-9f08-4a88d6a241dd': {
    name: 'Karnala Ridge Villas', locality: 'Nere, near Panvel', city: 'Navi Mumbai', possession: 'Mar 2028', reraId: 'P52000061902',
    amenities: [], configurations: ['Villa'],
    unitTypes: [{ configuration: 'Villa', carpetSqft: 3100, price: 34000000, available: 18 }, { configuration: 'Villa', carpetSqft: 4250, price: 49000000, available: 6 }],
  },
  'edb3a9a7-68d5-4dec-9626-295701124987': {
    name: 'Altair Sky Residences', locality: 'Palm Beach Road, Sector 17, Vashi', city: 'Navi Mumbai', possession: 'Dec 2029', reraId: 'P51700057240',
    amenities: [], configurations: ['4 BHK'],
    unitTypes: [{ configuration: '4 BHK', carpetSqft: 2650, price: 68000000, available: 16 }, { configuration: '4 BHK', carpetSqft: 4200, price: 125000000, available: 4 }],
  },
};

const IST = 5.5 * 3_600_000, DAY = 86_400_000;
const dayName = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });
/** The next three days at 10 AM, 12, 2 and 4 PM, India time. */
const freeTimes = (now: Date) => [1, 2, 3].flatMap((d) => [10, 12, 14, 16].map((hour) => {
  const at = new Date(Math.floor((now.getTime() + IST) / DAY + d) * DAY + hour * 3_600_000 - IST);
  return { id: at.toISOString(), label: `${dayName.format(at).replace(',', '')}, ${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}` };
}));

const ok = (data: unknown, status = 200) => Response.json({ success: true, data }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function demoApi(request: Request, now = new Date()): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/api\/v1\//, '');
  if (path === 'health') return ok({ status: 'ok', version: 'demo' });
  if (path === 'visit/open') return ok({ result: 'unknown' });
  const [, id, action] = path.match(/^landing\/([^/]+)(?:\/(slots|book))?$/) ?? [];
  const facts = id ? PROJECTS[id] : undefined;
  if (facts && request.method === 'GET' && action === 'slots') return ok({ result: 'slots', project: facts.name, slots: freeTimes(now), facts });
  if (facts && request.method === 'POST' && !action) return ok({ accepted: true }, 202);
  if (facts && request.method === 'POST' && action === 'book') {
    const wanted = (await request.json().catch(() => ({})) as { slot?: unknown }).slot;
    const slot = freeTimes(now).find((s) => s.id === wanted) ?? freeTimes(now)[0]!;
    return ok({ result: 'booked', slot, text: `Your visit to ${facts.name} is booked for ${slot.label}. See you there!` });
  }
  return Response.json({ success: false, error: { code: 'DEMO', message: 'This is the demo. Nothing is saved here.' } }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
}
