# Status

Last updated: 12 December 2026, at the end of backend phase 1, plan 3. Update this file in every pull request that changes
what is real.

The app runs in one of two modes, chosen by `NEXT_PUBLIC_DATA`:

- **Demo** (unset or `mock`): every screen works with made-up data; anything that would contact the outside world is
  simulated and labelled so. This is what the design demo and the screenshot tests use.
- **Real data** (`api`): only what is listed as complete below. Every other area shows "not connected yet" and never shows
  demo records, demo counts or demo history.

## Complete (real in real-data mode)

- Sign-in with e-mail and password; the session survives reloads and new tabs, refreshes itself, and ends on the server at sign-out.
- Two-step verification with an authenticator app: required for business admins and the Super Admin and enforced by the database;
  QR setup, 6-digit check, 10 one-time recovery codes.
- Forgot password, reset link, new password (asks for the authenticator code when the person has one).
- Account suspended and business suspended: signed out with a clear message, mid-session too.
- Leads: list, search, filters, add (with duplicate check), edit, stage moves, assignment, notes, tasks, history.
- Pipeline board.
- Project and team names for the lead form and lead pages (read-only).
- Full phone number: the lead's owner sees it; a manager or admin can ask for it, and each look is recorded.
- Super Admin: every business with its people, projects and this month's leads; add a business; suspend (with a reason) and
  reactivate; every person on the platform; the audit log; platform numbers (businesses, people, leads this month).
- Super Admin inside a business: read-only by default; "Act on behalf" (with a reason) allows changes for one hour, each
  recorded under the Super Admin's own name; starting and stopping are audited.

## Partly connected

- Customer 360: details, stage, notes, tasks and history are real; calling and WhatsApp say "not connected yet".
- Lead form: real projects and team; the project list shows names only (details arrive with plan 4).
- Platform overview: AI minutes, the monthly trend and system status say "not connected yet".

## Simulated (demo mode only; "not connected yet" in real-data mode)

Home dashboard numbers, projects and project websites, team management, business and platform settings, platform
integrations, invites, lead sources, inbox (WhatsApp, SMS, e-mail), follow-up cycle and automations, AI calling, site visits, reports,
system health, notifications.

## Known issues

- Password reset links work only in the browser that asked for them until the e-mail template is changed
  (`docs/deploy/plan2-switch-over.md`, step 1.4).
- Supabase's built-in e-mail sender is limited to a few messages an hour; real users need an SMTP provider.
- People are still added by hand in Supabase until invites are built (waiting on the owner's choice of how invite e-mails are sent).

## Pending from the owner

- Apply plans 2 and 3 on the live project (`docs/deploy/plan2-switch-over.md`, then the plan 3 migration) and switch the Vercel projects to the Next.js build
  (`docs/deploy/nextjs-switch-over.md`).
- An e-mail (SMTP) provider for password resets and invites.
- The decisions in `docs/architecture/2026-12-12-architecture-review.md`: customer and opportunity model, default follow-up
  schedule, n8n website path, where background jobs run.

## Current plan and next milestone

Backend phase 1 (core), in plans:

| Plan | What | State |
| --- | --- | --- |
| 1 | Foundation and real leads | Merged (PR #6) |
| — | Move the admin app to Next.js | Pull request open |
| 2 | Sign-in, two-step verification, real-data mode | Pull request open (#8) |
| 3 | Super Admin: businesses, people, acting for a business (invites pending a decision) | Pull request open |
| 4 | Projects (towers, units) and team management | After plan 3 |
| 5 | Settings, dashboard numbers, lead import | After plan 4 |

**Next milestone:** plan 4, projects (towers, units) and team management, so a business can set itself up without help.
