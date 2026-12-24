import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import type { Env } from '../src/env';
import { toLead, type LeadRow } from '../src/leads/mappers';

const env: Env = { SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_ANON_KEY: 'anon', API_ALLOWED_ORIGINS: 'http://localhost:5173' };

function appWithBoom() {
  const app = createApp();
  app.get('/boom', () => { throw new Error('db password=hunter2 refused'); });
  return app;
}

describe('API skeleton', () => {
  it('answers health with the envelope and a request id', async () => {
    const res = await createApp().request('/api/v1/health', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ success: true, data: { status: 'ok' } });
    expect(res.headers.get('X-Request-Id')).toBeTruthy();
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('echoes an incoming request id', async () => {
    const res = await createApp().request('/api/v1/health', { headers: { 'X-Request-Id': 'abc-123' } }, env);
    expect(res.headers.get('X-Request-Id')).toBe('abc-123');
  });

  it('answers unknown routes with a NOT_FOUND envelope', async () => {
    const res = await createApp().request('/nope', {}, env);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ success: false, error: { code: 'NOT_FOUND' } });
  });

  it('refuses bodies over 1 MB', async () => {
    const res = await createApp().request('/api/v1/anything', { method: 'POST', body: 'x'.repeat(1024 * 1024 + 1), headers: { 'Content-Type': 'text/plain' } }, env);
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ success: false, error: { code: 'PAYLOAD_TOO_LARGE' } });
  });

  it('hides internal error details', async () => {
    const res = await appWithBoom().request('/boom', {}, env);
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ success: false, error: { code: 'INTERNAL', message: 'Something went wrong' } });
    expect(text).not.toContain('password');
  });

  it('allows only configured origins', async () => {
    const ok = await createApp().request('/api/v1/health', { headers: { Origin: 'http://localhost:5173' } }, env);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    const bad = await createApp().request('/api/v1/health', { headers: { Origin: 'https://evil.example' } }, env);
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('passes a landing page enquiry to the database, and refuses a bad one before it', async () => {
    const bad = await createApp().request('/api/v1/landing/nope', { method: 'POST', body: '{"name":"A"}' }, env);
    expect(bad.status).toBe(422);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ result: 'created', lead_id: 'x' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const res = await createApp().request('/api/v1/landing/00000000-0000-0000-0000-000000000001',
        { method: 'POST', body: JSON.stringify({ name: 'Asha Rao', phone: '9830000021', message: 'Home: 2 BHK' }) }, env);
      expect(res.status).toBe(202);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toContain('/rpc/capture_landing_lead');
      expect(JSON.parse(String(init.body))).toMatchObject({ p_project: '00000000-0000-0000-0000-000000000001', p_payload: { name: 'Asha Rao', phone: '9830000021' } });
    } finally { vi.unstubAllGlobals(); }
  });
  it('lets a page builder set the project website with the source secret', async () => {
    const noSecret = await createApp().request('/api/v1/capture/00000000-0000-0000-0000-000000000001/website', { method: 'PUT', body: '{"url":"https://x.example"}' }, env);
    expect(noSecret.status).toBe(401);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify('saved'), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const res = await createApp().request('/api/v1/capture/00000000-0000-0000-0000-000000000001/website',
        { method: 'PUT', body: JSON.stringify({ url: 'https://x.example/horizon' }), headers: { Authorization: 'Bearer s3cret' } }, env);
      expect(res.status).toBe(200);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toContain('/rpc/set_project_website');
      expect(JSON.parse(String(init.body))).toEqual({ p_source: '00000000-0000-0000-0000-000000000001', p_secret: 's3cret', p_url: 'https://x.example/horizon' });
    } finally { vi.unstubAllGlobals(); }
  });
  it('refuses a Bolify report without a valid address or secret, before reaching the database', async () => {
    const noSecret = await createApp().request('/api/v1/hooks/bolify/00000000-0000-0000-0000-000000000001', { method: 'POST', body: '{}' }, env);
    expect(noSecret.status).toBe(401);
    const badId = await createApp().request('/api/v1/hooks/bolify/nope', { method: 'POST', body: '{}', headers: { Authorization: 'Bearer x' } }, env);
    expect(badId.status).toBe(401);
  });

  it('passes the customer\'s answers from a Bolify report on to the database', async () => {
    let sent: { p_payload?: Record<string, unknown> } = {};
    const fetchMock = vi.fn(async (_url: unknown, init?: RequestInit) => {
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify('applied'), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const res = await createApp().request('/api/v1/hooks/bolify/00000000-0000-0000-0000-000000000001', {
        method: 'POST', headers: { Authorization: 'Bearer s3cret', 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone_number: '9876543210', call_outcome: 'interested', property_type: '2 BHK', budget_max_lakh: 90, site_visit_time: 'Saturday 11 AM', junk: 'x' }),
      }, env);
      expect(res.status).toBe(200);
      expect(sent.p_payload).toEqual({ phone_number: '9876543210', call_outcome: 'interested', property_type: '2 BHK', budget_max_lakh: '90', site_visit_time: 'Saturday 11 AM' });
    } finally { vi.unstubAllGlobals(); }
  });

  it('echoes the WhatsApp platform challenge and refuses events without a valid secret', async () => {
    const verify = await createApp().request('/api/v1/hooks/whatsapp/00000000-0000-0000-0000-000000000001/x?challange=abc123', {}, env);
    expect(await verify.text()).toBe('abc123');
    const bad = await createApp().request('/api/v1/hooks/whatsapp/00000000-0000-0000-0000-000000000001/short', { method: 'POST', body: '{}' }, env);
    expect(bad.status).toBe(401);
  });
});

describe('the limit on a public form', () => {
  // An address without a project is refused before the database, but it counts. (With a length header Hono passes the request on as it is;
  // without one it makes a copy, and Node's copy, unlike Cloudflare's, has no `cf`.)
  const post = async (app: ReturnType<typeof createApp>, i: number, headers: Record<string, string>, cf?: object) => {
    const req = new Request('http://app/api/v1/landing/nope', { method: 'POST', body: '{}', headers: { 'Content-Length': '2', 'CF-Connecting-IP': `10.0.0.${i}`, ...headers } });
    return (await app.fetch(cf ? Object.assign(req, { cf }) : req, env)).status;
  };
  const six = [1, 2, 3, 4, 5, 6];

  it('is not reset by a CF-Connecting-IP header the caller makes up', async () => {
    const app = createApp();
    const all = []; for (const i of six) all.push(await post(app, i, { 'X-Forwarded-For': '203.0.113.7, 10.1.1.1' }));
    expect(all).toEqual([422, 422, 422, 422, 422, 429]);
    expect(await post(app, 1, { 'X-Forwarded-For': '203.0.113.8' })).toBe(422);
  });

  it('believes that header when the request really came through Cloudflare', async () => {
    const app = createApp();
    const all = []; for (const i of six) all.push(await post(app, i, { 'X-Forwarded-For': '203.0.113.7' }, { colo: 'BOM' }));
    expect(all).toEqual([422, 422, 422, 422, 422, 422]);
    for (let i = 0; i < 4; i++) await post(app, 1, {}, { colo: 'BOM' });
    expect(await post(app, 1, {}, { colo: 'BOM' })).toBe(429);
  });
});

describe('the personal visit link', () => {
  const code = 'a'.repeat(32);
  const post = (path: string, body: unknown) => createApp().request(`/api/v1/visit/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env);

  it('passes only a well-formed code and time to the database', async () => {
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify({ result: 'booked' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      for (const bad of [{}, null, { code: 'x' }, { code: ['a'] }]) expect(await (await post('open', bad)).json()).toMatchObject({ data: { result: 'unknown' } });
      for (const bad of [{ code }, { code, slot: 'soon' }, { slot: '2026-12-27T05:30:00+00:00' }]) expect((await post('book', bad)).status).toBe(422);
      expect(fetchMock).not.toHaveBeenCalled();
      expect((await post('open', { code, name: 'x' })).status).toBe(200);
      expect((await post('book', { code, slot: '2026-12-27T05:30:00+00:00' })).status).toBe(200);
      expect(fetchMock.mock.calls.map(([, i]) => JSON.parse(String(i!.body)))).toEqual([{ p_code: code }, { p_code: code, p_slot: '2026-12-27T05:30:00+00:00' }]);
    } finally { vi.unstubAllGlobals(); }
  });

  it('says when the link has stopped working while the page was open', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ result: 'refused' }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    try { expect((await post('book', { code, slot: '2026-12-27T05:30:00+00:00' })).status).toBe(404); } finally { vi.unstubAllGlobals(); }
  });
});

describe('one odd field never loses the enquiry or the report', () => {
  const ID = '00000000-0000-0000-0000-000000000001';
  /** Posts to a public address and gives back what reached the database. */
  async function reaches(path: string, body: unknown, answer: unknown) {
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const res = await createApp().request(`/api/v1${path}`, { method: 'POST', headers: { Authorization: 'Bearer s3cret', 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env);
      const init = fetchMock.mock.calls[0]?.[1];
      return { status: res.status, json: await res.json(), payload: init && JSON.parse(String(init.body)).p_payload as Record<string, unknown> };
    } finally { vi.unstubAllGlobals(); }
  }
  const created = { result: 'created', lead_id: 'x' };

  it('a portal lead with an empty e-mail, a list, a long message and a broken character', async () => {
    const r = await reaches(`/capture/${ID}`, { name: 'Asha\u0000 Rao', phone: 9830000021, email: null, project: ['Horizon'], message: 'm'.repeat(5000), junk: 'x' }, created);
    expect(r.status).toBe(202);
    expect(r.payload).toEqual({ name: 'Asha Rao', phone: '9830000021', message: 'm'.repeat(2000) });
  });

  it('a name over 200 letters is cut, never in the middle of an emoji', async () => {
    const r = await reaches(`/landing/${ID}`, { name: `${'a'.repeat(199)}😀`, phone: '9830000021', email: {} }, created);
    expect(r.status).toBe(202);
    expect(r.payload).toEqual({ name: 'a'.repeat(199), phone: '9830000021' });
  });

  it('a visit booked in the chat or on a landing page; without a time it is still an error', async () => {
    const chat = await reaches(`/hooks/whatsapp/${ID}/${'0'.repeat(64)}/book`, { phone: '9830000021', name: null, slot: '2026-12-27T05:30:00Z', note: ['a'] }, { result: 'booked' });
    expect(chat.status).toBe(200);
    expect(chat.payload).toEqual({ phone: '9830000021', slot: '2026-12-27T05:30:00Z' });
    const page = await reaches(`/landing/${ID}/book`, { name: 'Asha Rao', phone: '9830000021', email: null, home: null, slot: '2026-12-27T05:30:00Z' }, { result: 'booked' });
    expect(page.status).toBe(200);
    expect(page.payload).toEqual({ name: 'Asha Rao', phone: '9830000021', slot: '2026-12-27T05:30:00Z' });
    for (const slot of [undefined, null, '', {}]) {
      const none = await reaches(`/landing/${ID}/book`, { name: 'Asha Rao', phone: '9830000021', slot }, { result: 'booked' });
      expect(none).toMatchObject({ status: 422, payload: undefined, json: { error: { message: 'Enter your name and mobile number, and pick a time' } } });
    }
  });

  it('an AI call report keeps its empty fields: their presence says that the call has ended', async () => {
    const r = await reaches(`/hooks/bolify/${ID}`, { phone_number: '9830000021', call_outcome: null, call_summary: 's'.repeat(3000), call_duration: 42, home_loan: null }, 'applied');
    expect(r.status).toBe(200);
    expect(r.payload).toEqual({ phone_number: '9830000021', call_outcome: '', call_summary: 's'.repeat(2000), call_duration: '42', home_loan: '' });
  });

  it('an AI call report brings a budget said in words whole', async () => {
    const budget = { budget_min_lakh: '1 crore 20 lakh', budget_max_lakh: '1 crore 45 lakh, maybe 1 crore 50' };
    expect((await reaches(`/hooks/bolify/${ID}`, budget, 'applied')).payload).toEqual(budget);
  });

  it('a portal lead without a usable number says what is missing', async () => {
    const r = await reaches(`/capture/${ID}`, { name: 'Asha Rao' }, { result: 'invalid', lead_id: null });
    expect(r).toMatchObject({ status: 422, json: { error: { message: 'A mobile number is needed (with its country code if outside India)' } } });
  });
});

describe('a change the database refuses on a lead that nobody has', () => {
  const ID = '00000000-0000-0000-0000-000000000001';
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  /** A signed-in salesperson; the database hides the lead (NOT_FOUND) from the change, and the list shows it with this owner. */
  async function change(owner: string | null, method: string, path: string, body: unknown = {}, refusal: object = { code: 'P0001', message: 'Lead not found', hint: 'NOT_FOUND', details: null }) {
    vi.stubGlobal('fetch', vi.fn(async (url: unknown) => {
      if (String(url).includes('/rpc/api_session')) return json([{ user_id: ID, business_id: ID, role: 'sales_executive', real_role: 'sales_executive', full_name: 'Asha', user_status: 'active', business_status: 'active', mfa_satisfied: true }]);
      if (String(url).includes('/rpc/')) return json(refusal, 400);
      return json([{ id: ID, lead_id: ID, owner_id: owner }]);
    }));
    try {
      const res = await createApp().request(`/api/v1${path}`, { method, headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' }, body: method === 'DELETE' ? undefined : JSON.stringify(body) }, env);
      const { error } = (await res.json()) as { error: { code: string; message: string } };
      return [res.status, error.code, error.message];
    } finally { vi.unstubAllGlobals(); }
  }
  const visit = { leadId: ID, projectId: ID, date: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), time: '11:00' };
  const mark = { value: 'not_qualified', reason: 'Budget too low' };
  const came = { interest: 'hot', note: 'Liked the 2 BHK on the 9th floor', nextStep: 'Send the price list' };
  it.each([['DELETE', `/leads/${ID}`, undefined], ['POST', `/leads/${ID}/flow/reopen`, {}], ['POST', '/site-visits', visit], ['POST', `/leads/${ID}/ai-calls`, {}],
    ['POST', `/leads/${ID}/qualification`, mark], ['POST', `/site-visits/${ID}/status`, { status: 'confirmed' }], ['POST', `/site-visits/${ID}/outcome`, came],
    ['POST', `/ai-calls/${ID}/outcome`, { outcome: 'interested' }]] as const)('%s %s says to take the lead first, and hides a colleague’s', async (method, path, body) => {
    expect(await change(null, method, path, body)).toEqual([409, 'UNASSIGNED', 'Take this lead first, then you can change it.']);
    expect(await change('00000000-0000-0000-0000-000000000002', method, path, body)).toEqual([404, 'NOT_FOUND', 'Lead not found']);
  });

  it('says in plain words when a lead cannot be marked: a wrong value, and a database without the function', async () => {
    const answer = (body: unknown, refusal?: object) => change(ID, 'POST', `/leads/${ID}/qualification`, body, refusal);
    expect(await answer({ value: 'maybe' })).toEqual([422, 'INVALID', 'Pick Qualified or Not a fit']);
    expect(await answer({ ...mark, reason: 'x'.repeat(121) })).toEqual([422, 'INVALID', 'Keep the reason under 120 characters']);
    expect(await answer(mark, { code: '22023', message: 'Pick Qualified or Not a fit', hint: null, details: null })).toEqual([422, 'INVALID', 'Pick Qualified or Not a fit']);
    expect(await answer(mark, { code: 'PGRST202', message: 'Could not find the function public.set_lead_qualification in the schema cache', hint: null, details: null }))
      .toEqual([409, 'NOT_READY', 'This is not ready yet. Run the latest database update first.']);
  });
});

describe('the lead list', () => {
  const uuid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
  const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  /** A database with this many leads that answers at most 1,000 rows per request, as the real one does. */
  async function list(total: number, rowOf = (n: number) => n) {
    const reads: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/rpc/api_session')) return json([{ user_id: uuid(1), business_id: uuid(1), role: 'sales_manager', real_role: 'sales_manager', full_name: 'Asha', user_status: 'active', business_status: 'active', mfa_satisfied: true }]);
      const from = Number(url.searchParams.get('offset') ?? 0), rows = Math.min(Number(url.searchParams.get('limit') ?? 1000), 1000, Math.max(0, total - from));
      reads.push(url.searchParams.get('order') ?? '');
      return json(Array.from({ length: rows }, (_, i) => ({ id: uuid(rowOf(from + i)), phone: '+91 98•• ••0000', created_at: '2026-12-01T06:00:00Z', last_activity_at: '2026-12-01T06:00:00Z' })));
    }));
    try {
      const res = await createApp().request('/api/v1/leads', { headers: { Authorization: 'Bearer t' } }, env);
      return { ids: ((await res.json()) as { data: { id: string }[] }).data.map((l) => l.id), reads };
    } finally { vi.unstubAllGlobals(); }
  }

  it.each([[400, 400, 1], [2500, 2500, 3], [20730, 3000, 3]])('of a business with %i leads has %i of them, after %i reads', async (total, shown, reads) => {
    const r = await list(total);
    expect(r.ids).toHaveLength(shown);
    expect(r.ids.at(-1)).toBe(uuid(shown - 1));
    expect(r.reads).toEqual(Array(reads).fill('last_activity_at.desc,created_at.desc,id.asc')); // the same order every time, or a page would miss leads
  });

  it.each([['2026-12-23T18:29:59Z', '2026-12-23'], ['2026-12-23T20:00:00Z', '2026-12-24'], ['2026-12-24T01:30:00+05:30', '2026-12-24']])('dates a lead added at %s by the day in India: %s', (at, day) => {
    expect(toLead({ phone: '+91 98•• ••0000', created_at: at } as LeadRow).createdAt).toBe(day);
  });

  it('counts a lead once when it moved between two reads', async () => {
    expect((await list(1500, (n) => (n === 1000 ? 999 : n))).ids).toHaveLength(1499);
  });
});
