import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import type { Env } from '../src/env';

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
