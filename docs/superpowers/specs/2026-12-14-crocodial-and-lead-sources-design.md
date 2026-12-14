# Plan: connect Crocodial and the ad and portal lead sources

14 December 2026 · for review before any building starts

## What you get

1. **Every staff call from Crocodial shows up in the FMS.** Each call lands on the lead's history: who called, when,
   how long, connected or missed, with a "Play recording" link when there is one. Remarks and follow-ups written in the
   Crocodial app land there too.
2. **A staff calling report.** Per person, per day: calls made, connected calls, talk time, and leads not called yet.
   It sits in Reports next to the existing per-person numbers.
3. **Meta (Facebook and Instagram) lead forms, Google Ads lead forms and the property portals send leads straight
   into the FMS**, through the private addresses the Lead sources page already creates.

## How Crocodial connects

Crocodial only lets other systems **read** from it (its "Outbound API"). It can't push calls to us, so the FMS asks
it for anything new every 10 minutes.

- **Setup (business admin, once):** in Crocodial, open Setup → Outbound API, create the token, leave "Allow changes"
  **off**, and paste the token into a new "Crocodial" card on the FMS Lead sources page. The FMS stores it locked away
  in the database's secret store (Supabase Vault). Nobody can read it back, not even admins. The screen only shows
  "Connected · last synced 11:40".
- **Matching staff:** each Crocodial employee is matched to an FMS team member by e-mail. Anyone left unmatched is
  listed on that card so the admin can pick the right person once.
- **Matching calls to leads:** by phone number, cleaned the same way lead capture already cleans numbers. A call to a
  number that isn't a lead in the FMS is counted in the staff report but isn't added to any lead's history.
- **Every 10 minutes** the FMS fetches call logs, remarks, follow-ups and recordings changed since the last run
  (Crocodial's `updated_since`). The first run pulls the last 30 days. That's well under Crocodial's limit of 60
  requests a minute.
- **Nothing is written back to Crocodial.** The FMS never creates, edits or deletes Crocodial branches or employees.
- **Leads created in the Crocodial app** come into the FMS as new leads with source "Crocodial". They go through the
  same path as other captured leads, so a known phone number is added to the existing lead instead of making a copy.
- **Turning it off:** a "Disconnect" button deletes the stored token. If the token leaks, regenerate it in Crocodial,
  and the old one stops working at once.

### Where the 10-minute sync runs (your decision)

| Option | Good | Less good |
| --- | --- | --- |
| **Supabase Cron, inside the database (recommended)** | Free and already included. No new account. The token never leaves the database. Matches the "jobs that only touch data run in Supabase" part of the stabilization plan. | Database code is a little harder to change later. |
| Cloudflare Worker | The general job runner the stabilization plan proposed for WhatsApp and AI calls too | One more account and deployment to maintain. It's a bigger first step. |
| Vercel Cron | Same place as the app | Puts the master database key in the web app, which the earlier plan ruled out |

## How the other lead sources connect

| Source | How | What's needed from the client |
| --- | --- | --- |
| **Meta (Facebook and Instagram) lead forms** | **Now:** an n8n workflow (Facebook Lead Ads trigger, then an HTTP request) posts each lead to the "Meta Ads" capture address. No code needed, and it works this week. **Later, optional:** a direct Meta connection, once a Meta app passes Meta's review for lead access. | Admin access to the Facebook Page and ad account, and the existing n8n |
| **Google Ads lead forms** | Small change: the capture address learns Google's own lead format, so Google Ads posts to it directly (paste the address and key into the form's webhook setting). | Google Ads account access |
| **99acres, MagicBricks, Housing.com** | Ask each portal's account manager for "CRM lead push" to the capture address. If a portal only offers e-mail alerts, it goes through n8n e-mail parsing into the same address. | The client's portal accounts and account managers |
| **Website and website chat** | Already supported. They post from the website's server. | Nothing new |

## Build order (one pull request each, you merge)

1. **Crocodial calls:** connect card, token in Vault, staff matching, the 10-minute sync, calls, remarks, follow-ups
   and recordings on lead history, and leads created in Crocodial. Database tests (pgTAP) use recorded sample replies.
   No real Crocodial account is touched in tests.
2. **Staff calling report** in Reports.
3. **Google Ads format** on the capture address, plus a step-by-step guide for Meta through n8n and for the portals.

## What isn't in this plan

- Clicking "Call" in the FMS to dial through Crocodial: its API has no way to start a call.
- Copying recordings into our own storage. We only link to Crocodial's copy, so if Crocodial deletes one, the link stops working.
- Deleted rows: Crocodial's API can't report deletions, so a call deleted there stays in the FMS.
- Changing Crocodial staff or branches from the FMS.

## Risks

- The recording links come from Crocodial's storage. If they're public links, anyone holding a link can play the
  recording. The FMS only shows them to people allowed to see that lead.
- Calls are matched to leads by phone number only. A shared family number goes to whichever lead has that number.
