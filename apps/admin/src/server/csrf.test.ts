import { describe, expect, it } from 'vitest';
import { isSameOrigin } from './csrf';

const req = (method: string, headers: Record<string, string> = {}) => new Request('http://127.0.0.1:5173/api/v1/leads', { method, headers });
const allowed = ['http://127.0.0.1:5173'];

describe('cookie-signed API writes only from our own pages', () => {
  it('lets reads through', () => expect(isSameOrigin(req('GET'), allowed)).toBe(true));
  it('refuses a write from another site', () => expect(isSameOrigin(req('POST', { Origin: 'https://evil.example' }), allowed)).toBe(false));
  it('accepts a write from our own page', () => expect(isSameOrigin(req('POST', { Origin: 'http://127.0.0.1:5173' }), allowed)).toBe(true));
  it('accepts a write from the same origin as the request even if not listed', () => expect(isSameOrigin(req('PATCH', { Origin: 'http://127.0.0.1:5173' }), [])).toBe(true));
  it('refuses a write with no origin information', () => expect(isSameOrigin(req('POST'), allowed)).toBe(false));
  it('accepts a write the browser marks same-origin', () => expect(isSameOrigin(req('POST', { 'Sec-Fetch-Site': 'same-origin' }), allowed)).toBe(true));
});
