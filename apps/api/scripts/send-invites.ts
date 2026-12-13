/**
 * Sends queued team invites once, then exits. Run it from a scheduler (where background jobs run is the owner's choice),
 * or by hand: SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… APP_URL=https://<app domain> npm run job:invites -w @fms/api
 * The service key stays in the scheduler's secrets: never in the web app, a NEXT_PUBLIC_ variable or a person's request.
 */
import { createClient } from '@supabase/supabase-js';
import { sendQueuedInvites } from '../src/jobs/invites.ts';

const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, APP_URL: appUrl } = process.env;
if (!url || !key || !appUrl) { console.error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and APP_URL'); process.exit(1); }
const service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const result = await sendQueuedInvites(service, appUrl.replace(/\/$/, ''));
console.log(`Invites sent: ${result.sent}, failed (will retry): ${result.failed}`);
