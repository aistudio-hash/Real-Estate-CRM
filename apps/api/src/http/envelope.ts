import type { Context } from 'hono';
import type { ApiError } from './errors';

export const ok = <T>(c: Context, data: T, status: 200 | 201 = 200) => c.json({ success: true as const, data }, status);

export const fail = (c: Context, e: Pick<ApiError, 'status' | 'code' | 'message' | 'field'>) =>
  c.json({ success: false as const, error: { code: e.code, message: e.message, ...(e.field ? { field: e.field } : {}) } }, e.status);
