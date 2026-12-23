/**
 * Google Ads lead form webhook: Google posts its own JSON with the key typed into the form's webhook setting as `google_key`
 * (no Authorization header). This turns it into the capture payload and the secret. Anything else returns null.
 */
type Column = { column_id?: unknown; string_value?: unknown };
export function fromGoogleAds(body: unknown): { secret: string; test: boolean; payload: { name?: string; phone?: string; email?: string } } | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { google_key?: unknown; user_column_data?: unknown; is_test?: unknown };
  if (typeof b.google_key !== 'string' || !b.google_key || !Array.isArray(b.user_column_data)) return null;
  const col = (id: string) => {
    const v = (b.user_column_data as Column[]).find((c) => c?.column_id === id)?.string_value;
    return typeof v === 'string' && v.trim() ? v.trim() : undefined;
  };
  const name = col('FULL_NAME') ?? ([col('FIRST_NAME'), col('LAST_NAME')].filter(Boolean).join(' ') || undefined);
  return { secret: b.google_key, test: b.is_test === true, payload: { name, phone: col('PHONE_NUMBER') ?? col('WORK_PHONE'), email: col('EMAIL') ?? col('WORK_EMAIL') } };
}
