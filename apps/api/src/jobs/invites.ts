import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Background job: sends queued team invites through Supabase Auth (its e-mail sender, or the SMTP provider set there)
 * and adds each person to their business. Runs with the service role, from a scheduler, never from a person's request.
 * The link lands on /auth/callback and then the set-password page.
 */
export async function sendQueuedInvites(service: SupabaseClient, appUrl: string, limit = 20): Promise<{ sent: number; failed: number }> {
  const { data, error } = await service.rpc('claim_invites', { p_limit: limit });
  if (error) throw new Error(`claim invites failed: ${error.code}`);
  let sent = 0, failed = 0;
  for (const i of data as { id: string; email: string; full_name: string }[]) {
    const r = await service.auth.admin.inviteUserByEmail(i.email, { redirectTo: `${appUrl}/auth/callback?next=/reset-password`, data: { full_name: i.full_name } });
    const { error: finishError } = await service.rpc('finish_invite', { p_invite: i.id, p_user: r.data.user?.id ?? null, p_error: r.error ? r.error.message : null });
    // Not recorded: the invite stays 'sending' and is picked up again in 15 minutes; carry on with the others.
    if (r.error || finishError) failed++; else sent++;
  }
  return { sent, failed };
}
