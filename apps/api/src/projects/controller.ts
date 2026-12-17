import type { Context } from 'hono';
import { projectSchema } from '@fms/shared/schemas';
import type { AppEnv } from '../app';
import { userDb } from '../db';
import { ok } from '../http/envelope';
import { ApiError } from '../http/errors';

type C = Context<AppEnv>;
const db = (c: C) => userDb(c.env, c.get('caller').token);

type UnitRow = { id: string; configuration: string; carpet_sqft: number; price: number; total: number; available: number };
type ProjectRow = {
  id: string; business_id: string; name: string; locality: string; city: string; status: string; rera_id: string; possession: string;
  amenities: string[]; description: string; website_url: string | null; unit_types: UnitRow[];
};
const COLUMNS = 'id, business_id, name, locality, city, status, rera_id, possession, amenities, description, website_url, unit_types(id, configuration, carpet_sqft, price, total, available)';
const ORDER = ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot'];

/** In the shape the screens already use (ProjectDetail). Site visits, towers and the website come with later plans. */
function toProject(p: ProjectRow, counts: { leads: number; bookings: number }) {
  const units = p.unit_types.map((u) => ({ id: u.id, configuration: u.configuration, carpetSqft: u.carpet_sqft, price: Number(u.price), total: u.total, available: u.available }));
  const sqft = units.map((u) => u.carpetSqft);
  return {
    id: p.id, businessId: p.business_id, name: p.name, locality: p.locality, city: p.city, status: p.status, reraId: p.rera_id, possession: p.possession,
    configurations: [...new Set(units.map((u) => u.configuration))].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)),
    carpetSqft: units.length ? [Math.min(...sqft), Math.max(...sqft)] : [0, 0], startingPrice: units.length ? Math.min(...units.map((u) => u.price)) : 0,
    websiteStatus: p.website_url ? 'published' : 'draft', websiteUrl: p.website_url, developerNote: p.description, amenities: p.amenities, towers: [], unitTypes: units,
    leads: counts.leads, siteVisits: 0, bookings: counts.bookings, hue: parseInt(p.id.slice(0, 6), 16) % 360,
  };
}

/** Lead and booking counts per project, over every lead of the business (the database counts, so no row limit applies). */
async function countsFor(c: C, projectIds: string[]) {
  const counts = new Map(projectIds.map((id) => [id, { leads: 0, bookings: 0 }]));
  if (!projectIds.length) return counts;
  const { data, error } = await db(c).rpc('project_counts', { p_ids: projectIds });
  if (error) throw new Error(`project counts failed: ${error.code}`);
  for (const r of data as { project_id: string; leads: number; bookings: number }[]) counts.set(r.project_id, { leads: r.leads, bookings: r.bookings });
  return counts;
}

const businessOf = (c: C) => { const caller = c.get('caller'); return caller.businessId ?? caller.viewBusinessId; };

/** Projects of the caller's business. Row level security decides again who sees and adds what. */
export const projectsController = {
  /** Short list for the lead form; ?detail=1 gives the full project cards. */
  list: async (c: C) => {
    const businessId = businessOf(c);
    if (!businessId) return ok(c, []);
    if (c.req.query('detail') !== '1') {
      const { data, error } = await db(c).from('projects').select('id, name, locality, city').eq('business_id', businessId).order('name');
      if (error) throw new Error(`projects lookup failed: ${error.code}`);
      return ok(c, data);
    }
    const { data, error } = await db(c).from('projects').select(COLUMNS).eq('business_id', businessId).order('name').returns<ProjectRow[]>();
    if (error) throw new Error(`projects list failed: ${error.code}`);
    const counts = await countsFor(c, data.map((p) => p.id));
    return ok(c, data.map((p) => toProject(p, counts.get(p.id)!)));
  },
  get: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
    // A Super Admin looking at one business opens only that business's projects.
    const viewing = c.get('caller').viewBusinessId;
    let query = db(c).from('projects').select(COLUMNS).eq('id', id);
    if (viewing) query = query.eq('business_id', viewing);
    const { data, error } = await query.maybeSingle<ProjectRow>();
    if (error) throw new Error(`project read failed: ${error.code}`);
    if (!data) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
    return ok(c, toProject(data, (await countsFor(c, [id])).get(id)!));
  },
  /** A business admin types the website link in (row level security allows only them); empty removes it. */
  setWebsite: async (c: C) => {
    const id = c.req.param('id') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, 'NOT_FOUND', 'Project not found');
    const body = (await c.req.json().catch(() => ({}))) as { url?: unknown };
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    if (url && (!/^https?:\/\/\S+$/.test(url) || url.length > 500)) throw new ApiError(422, 'INVALID', 'Enter a link that starts with https://', 'url');
    const { data, error } = await db(c).from('projects').update({ website_url: url || null }).eq('id', id).select('id');
    if (error) throw new Error(`project website failed: ${error.code}`);
    if (!data.length) throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can change the website link');
    return ok(c, { websiteUrl: url || null });
  },
  create: async (c: C) => {
    const r = projectSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!r.success) {
      const issue = r.error.issues[0]!;
      throw new ApiError(422, 'INVALID', issue.message, issue.path.length ? String(issue.path[0]) : undefined);
    }
    const i = r.data;
    const { data, error } = await db(c).rpc('create_project', { p_name: i.name, p_status: i.status, p_rera_id: i.reraId, p_possession: i.possession,
      p_locality: i.locality, p_city: i.city, p_pincode: i.pincode, p_unit_types: i.unitTypes }).single<{ id: string }>();
    if (error) {
      if (error.code === '42501') throw new ApiError(403, 'FORBIDDEN', 'Only a business admin can add projects');
      if (error.code === '22023' || error.code === '23514') throw new ApiError(422, 'INVALID', error.message);
      throw new Error(`create project failed: ${error.code}`);
    }
    const { data: row, error: readError } = await db(c).from('projects').select(COLUMNS).eq('id', data.id).single<ProjectRow>();
    if (readError) throw new Error(`project read failed: ${readError.code}`);
    return ok(c, toProject(row, { leads: 0, bookings: 0 }), 201);
  },
};
