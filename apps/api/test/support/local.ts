import { createClient } from '@supabase/supabase-js';
import { inject } from 'vitest';
import { createApp } from '../../src/app';
import type { Env } from '../../src/env';

const sb = inject('supabase');
export const env: Env = { SUPABASE_URL: sb.url, SUPABASE_ANON_KEY: sb.anon, API_ALLOWED_ORIGINS: 'http://localhost:5173' };
/** Test set-up only (suspending accounts, cleaning up): never used by the code under test. */
export const admin = createClient(sb.url, sb.service, { auth: { persistSession: false } });

export const IDS = {
  businessA: '00000000-0000-0000-0000-0000000000a1', businessB: '00000000-0000-0000-0000-0000000000b1',
  projectA: '00000000-0000-0000-0000-0000000000a2', projectB: '00000000-0000-0000-0000-0000000000b2',
  super: '00000000-0000-0000-0000-000000000001', adminA: '00000000-0000-0000-0000-0000000000a3',
  managerA: '00000000-0000-0000-0000-0000000000a4', exec1A: '00000000-0000-0000-0000-0000000000a5',
  exec2A: '00000000-0000-0000-0000-0000000000a6', execB: '00000000-0000-0000-0000-0000000000b5',
} as const;

const tokens = new Map<string, string>();
export async function tokenFor(email: string): Promise<string> {
  const cached = tokens.get(email);
  if (cached) return cached;
  const client = createClient(sb.url, sb.anon, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email: `${email}@demo.local`, password: 'demo-pass-2026' });
  if (error || !data.session) throw new Error(`Could not sign in ${email}: ${error?.message}`);
  tokens.set(email, data.session.access_token);
  return data.session.access_token;
}

const app = createApp();
/** Calls the API in-process as the given demo user (or anonymously when `as` is null). */
export async function call(as: string | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (as) headers.Authorization = `Bearer ${await tokenFor(as)}`;
  const res = await app.request(`/api/v1${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, env);
  return { status: res.status, json: (await res.json()) as { success: boolean; data?: any; error?: { code: string; message: string; field?: string } } };
}

/** A fresh, valid Indian mobile so tests never collide with each other's duplicate checks. */
export const freshMobile = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

export const leadInput = (over: Record<string, unknown> = {}) => ({
  customerName: 'Test Lead', phone: freshMobile(), email: '', language: 'Hindi', projectId: IDS.projectA,
  source: 'Walk-in', ownerId: '', propertyType: '3 BHK', budgetMinLakh: 90, budgetMaxLakh: 120, notes: '', ...over,
});

/** Removes every lead the tests created (fixture leads in seed.sql are untouched: tests only create in projects A and B). */
export async function cleanLeads() {
  await admin.from('leads').delete().like('customer_name', 'Test%');
  await admin.from('leads').delete().like('customer_name', 'रोहन%');
}
