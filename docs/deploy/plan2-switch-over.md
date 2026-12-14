# Turning on plan 2 (sign-in and two-step verification) on the live app

Do these in order, after the pull request "Plan 2: sign-in, two-step verification, real-data mode" is merged. Nothing here
deletes data. Each step says how to undo it.

## 1. Supabase dashboard (live project)

1. **Authentication → Multi-Factor → TOTP (authenticator app):** enrolment and verification **on**.
   Undo: turn it off (admins can then not sign in until it is back on, because the database requires it).
2. **Authentication → URL Configuration:**
   - Site URL: the live app's address, e.g. `https://<live-domain>`.
   - Redirect URLs: add `https://<live-domain>/auth/callback`.
3. **Authentication → Emails → SMTP:** the built-in sender is limited to a few e-mails an hour and only to team addresses.
   Password reset for real users needs your own sender (any SMTP provider). **Pending: the owner picks the provider.**
4. **Authentication → Email Templates → Reset password** (optional, recommended): the default link only works in the browser
   that asked for it. To make it work from any device, change the link to
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery`. The app accepts both.

## 2. Database

Apply `supabase/migrations/20261212000400_mfa.sql` with the Supabase CLI (`supabase link` to the live project, then `supabase db push`,
by the person who holds the database password). Plan 1 was pasted into the SQL editor, but that script recorded its three
migrations in `supabase_migrations.schema_migrations`, so `db push` starts at `000400`. Run `supabase migration list` first: it must
show `000100` to `000300` as applied on the remote side and nothing else. `db push` applies **every** pending file in order, so
to go one plan at a time, use the SQL editor for one file and record it the same way, or push only once you mean to apply them all. It adds:

- the rule that business admins and the Super Admin can read nothing until their session is verified with the authenticator;
- the `recovery_codes` table (hashes only) and the two functions that create and use codes.

Before it runs, every business admin who already uses the app should know they will be asked to set up an authenticator at
their next sign-in (it takes a minute: scan a QR code, type a code, save 10 recovery codes).

Undo: a new migration that restores `private.is_active()` to its plan 1 body and drops the `*_mfa` policies. Do not edit the
applied file.

## 3. Vercel (live project)

No new variables. Check that `API_ALLOWED_ORIGINS` lists the live address exactly (`https://<live-domain>`), because the API now
refuses writes from any other site. Redeploy.

## 4. Check after deploying

- Open the live address in a private window: it goes to the sign-in page.
- Sign in as a business admin: the authenticator setup appears; finish it and save the codes.
- Sign out, sign in again: it asks for the 6-digit code.
- Open Inbox or Reports: "not connected yet", no demo names or numbers.
- Ask for a password reset with your own e-mail and follow the link.

If something goes wrong, Vercel's **Instant Rollback** returns the screens to the previous deployment; the database change
stays and is safe with the old screens for executives and managers (admins need the new screens to verify).

## Plan 3 (after plan 2 is live)

Apply `supabase/migrations/20261212000500_platform.sql` the same way, **before** deploying the plan 3 screens and API (the API reads
the new fields at every request). It adds business details (legal name, plan, owner,
languages, suspension reason), the Super Admin lists, and acting on behalf. Existing businesses get plan "Standard" and the
languages English and Hindi; edit them from the Businesses page afterwards. Nothing else needs changing in Vercel or Supabase.

Check: sign in as the Super Admin, open Businesses (real names and counts), open a business (banner says "read-only"), start
"Act on behalf" with a reason, then stop it; both appear in the audit log.

## Plan 4 (after plan 3 is live)

Apply `supabase/migrations/20261212000600_projects_team.sql` the same way, **before** deploying the plan 4 screens and API. It adds
project details (status, RERA number, possession, PIN code), unit types with prices, and the team's lead-sharing setting.
Existing projects keep their names and get status "selling" with no unit types: open each one and its price shows "—" until unit
types are added (editing a project arrives later; for now add the project again through "New project" if prices are needed).
Nothing else needs changing in Vercel or Supabase.

Check: sign in as a business admin, add a project with two unit types, open it (prices and units shown), then open Team and save
"Take turns"; both are recorded in the Super Admin's audit log.

## Plan 5 (after plan 4 is live)

Apply `supabase/migrations/20261212000700_settings_dashboard.sql` the same way, **before** deploying the plan 5 screens and API. It
adds the business settings (GSTIN, support number, office and quiet hours, notification switches) and the Home numbers. Existing
businesses get office hours 10:00–19:00 and quiet hours 21:00–09:00; the business admin fills in GSTIN and the support number
from Settings. Nothing else needs changing in Vercel or Supabase.

Check: sign in as a business admin, open Home (real counts, "not connected yet" for site visits and AI calling), then open
Settings, add the GSTIN and save.

## Phase 2: lead capture (after plan 5 is live)

Apply `supabase/migrations/20261212000800_lead_capture.sql` the same way, **before** deploying. It adds lead sources with their
private addresses, the capture function (callable without signing in, but useless without a source's secret) and the 30-day store
of raw enquiries. Nothing else needs changing in Vercel or Supabase: the address is the app's own domain,
`https://<app domain>/api/v1/capture/<source id>`.

Check: sign in as a business admin, open Lead sources, connect "99acres" and copy the address and secret, then send a test enquiry:

```bash
curl -X POST "<address>" -H "Authorization: Bearer <secret>" -H "Content-Type: application/json" \
  -d '{"name":"Test Enquiry","phone":"9000000000","message":"Test from the switch-over"}'
```

The answer is `202` (the same for a new or an already known number) and the lead appears under Leads with source 99acres.
If a secret leaks, use "Turn off" on the source and connect it again for a new secret. Delete the test lead afterwards. Raw enquiries older than
30 days are removed by `private.purge_capture_events()`; until background jobs exist, run it monthly from the SQL editor.


## Follow-up cycle, tracking only (after phase 2 is live)

Apply `supabase/migrations/20261212000900_followups.sql` the same way, **before** deploying. It adds each lead's place in the
follow-up cycle (existing leads start at the stage matching their funnel step, counted from the day they were added), the
check and the reopen action. Nothing is sent and nothing changes in Vercel.

Check: sign in as a business admin or sales manager, open Follow-up cycle and press "Check replies and bookings now". Old silent
leads may close (each gets one history line saying why); reopen one from its lead page to see it start again at Day 1.

## Site visits (after the follow-up cycle is live)

Apply `supabase/migrations/20261212001000_site_visits.sql` the same way, **before** deploying. It adds the visits table and the
book, confirm/cancel/no-show and outcome actions. Nothing changes in Vercel and no reminder is sent.

Check: open Site visits, book a visit for a test lead tomorrow, confirm it, then record the visit. The lead shows Site visit as its
stage and the three steps in its history. Delete the test lead afterwards (its visits go with it).

## Reports (after site visits are live)

Apply `supabase/migrations/20261212001100_reports.sql` the same way, **before** deploying. It adds one read-only function that
counts the reports. Check: open Reports as a business admin and switch between 30 days, 90 days and 12 months.

## Team invites (after reports are live)

1. Apply `supabase/migrations/20261212001200_invites.sql` the same way, **before** deploying.
2. **Supabase → Authentication → Email Templates → Invite user (required):** change the link to
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite` (the local copy is `supabase/templates/invite.html`).
   Without this the link does not reach the set-password page.
3. **SMTP (step 1.3):** invites to real addresses need your own sender.
4. **Running the job:** it is a one-shot command that needs the service key, so it runs on a scheduler, never in the web app:
   `SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… APP_URL=https://<live-domain> npm run job:invites -w @fms/api`.
   Until the owner picks where background jobs run, run it by hand after inviting someone.

Check: as a business admin, invite a test address you can read, run the job, open the e-mail, set a password and sign in.
Then remove the test person in Supabase → Authentication → Users.

## Crocodial staff calls (after the AI calling provider step is live)

1. Apply `supabase/migrations/20261214000100_crocodial.sql` the same way, **before** deploying. It switches on three Supabase
   extensions (pg_net for web requests, pg_cron for the every-minute run, Vault for the token) and schedules the job
   `crocodial-sync`. If the SQL Editor refuses an extension, switch it on under **Database → Extensions** and run the file again.
2. In Crocodial: **Setup → Outbound API**, create the token and leave **Allow changes off**.
3. In the FMS, as the business admin: **Lead sources → Crocodial staff calls**, paste the token, press Connect.

Check: within a few minutes the card says "Last synced …" and lists the Crocodial staff; match anyone the e-mail didn't. Open a
lead someone called from Crocodial: the call is in its history. To see the job itself: `select * from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'crocodial-sync') order by start_time desc limit 5;`.

To stop it: press Disconnect on the card (the token is deleted at once). To remove it completely:
`select cron.unschedule('crocodial-sync');`.

## Staff calls report (after Crocodial is live)

Apply `supabase/migrations/20261214000200_crocodial_report.sql` the same way, **before** deploying. It adds one read-only
function. Check: open Reports; under the usual tables, "Staff calls" lists each Crocodial staff member for Today, 7 and 30 days.
