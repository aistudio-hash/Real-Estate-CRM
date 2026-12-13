# Architecture review (document only, nothing here is built yet)

Written during backend phase 1, plan 2, at the owner's request. Each section says how things work today, what the
long-term FMS needs, and a proposal. **Every proposal waits for the owner's yes**; none of it is in the code.

## 1. One customer, many opportunities

**Today.** A row in `leads` is both the person and their interest: name, phone, e-mail and language sit next to the project,
stage, owner and requirements. Each lead belongs to one business (`business_id`, protected by row level security). A second
enquiry from the same number is caught by the duplicate check (`find_duplicate_lead`, the last 10 digits of the E.164 phone)
and the person chooses to open the existing lead or save a second one.

**What the FMS needs.** One person (a *customer*) can be interested in several projects of the same business over time, and
each enquiry arrives from somewhere (a portal, an ad, a walk-in). Sales work happens per project, so the stage, owner and
follow-up cycle belong to the interest, not to the person.

**Proposed model** (all tables keyed by `business_id`, same row level security pattern as today):

| Table | What one row is | Key columns |
| --- | --- | --- |
| `customers` | One person, per business | name, `phone_e164` (unique per business), e-mail, language, consent and opt-out |
| `opportunities` | That person's interest in one project | `customer_id`, `project_id`, stage, qualification, owner, requirements, score, follow-up cycle state |
| `acquisition_events` | Each time they reached us | `opportunity_id`, source, campaign, portal reference, raw payload, received at |

**Migration, without losing or duplicating anything:**

1. Add the three tables next to `leads`; nothing is removed.
2. One customer per distinct `(business_id, phone)`. Group existing leads by that key; the newest lead's name, e-mail and language
   win, and the others are kept on the timeline as "Also known as". Leads whose phone is missing or not a valid Indian number get
   their own customer, flagged for review, never merged by name.
3. Each existing lead becomes one opportunity with the same id, so every link, note, task, timeline event and audit row keeps
   pointing at the right thing. Its `source` and `created_at` become its first acquisition event.
4. Two leads of one customer for the *same* project are kept as two opportunities and listed on a "Possible duplicates" page for a
   person to merge (merging moves notes, tasks and timeline, and is recorded in the audit log).
5. A database view named `leads` (opportunity + customer) keeps the current API and screens working during the switch; the API
   moves to the new tables one route at a time, then the view is dropped.
6. Rehearse on a copy of production, compare counts (leads = opportunities; customers = distinct phones), then run it in one
   transaction during a quiet hour.

**Decisions for the owner:** whether a customer is shared across businesses (proposed: no, each business owns its customers);
whether merging is automatic for an exact phone match (proposed: automatic for the customer, never for opportunities).

## 2. Follow-up schedule

**Two requirements that differ:**

| Source | Days | Notes |
| --- | --- | --- |
| Original FMS plan | 1, 3, 5, 7, 10 (AI call), 15, 21 | One sequence, with an AI call on day 10 |
| Approved prototype (`packages/shared/src/flow.ts`, `FLOW_DAYS`) | 1, 3, 7, 15, 21 | Restarts for each stage: Awareness, Conversation, Conversion, each with its own message per day |

The approved sales flow stays as it is until the owner decides.

**Proposal: a schedule is data, not code.** A `follow_up_schedules` table per business (and a platform default) holds the steps:
`stage`, `day`, `channel` (WhatsApp, SMS, e-mail, AI call, task for a person), `template`, and conditions ("skip if they replied in
the last 2 days"). The daily 09:00 IST run reads the business's schedule and queues jobs through the outbox exactly as the backend
design already says (idempotency key `followup:<opportunity>:<stage>:day<n>`, quiet hours, opt-out, DND, WhatsApp window).

- Today's behaviour becomes the default schedule: days 1, 3, 7, 15 and 21 for each of the three stages.
- The original plan is a second ready-made schedule: days 1, 3, 5, 7, 10 (channel "AI call"), 15 and 21.
- A business picks one, or edits its own in the automation studio, which already shows steps by day.
- An "AI call" step only queues a call when AI calling is live (phase 5); before that it creates a task for a person.

**Decision for the owner:** which schedule is the default for new businesses.

## 3. Website generation

**Today.** The property website (`/site/:projectId`, `/projects/:id/website`) is a prototype with a CSS 3D building and copy from
the demo data. Nothing is generated or published.

**Proposed path, in three steps:**

1. **Content from the existing n8n workflow.** The FMS sends a project's facts (towers, unit types, prices, amenities, RERA id,
   location) to the n8n workflow by a signed webhook. n8n returns structured content (sections, headings, copy, image prompts or
   picked images) as JSON that matches a schema in `packages/shared`. The FMS stores it in `websites` as a draft version; it never
   accepts HTML. A person reviews and publishes; every version is kept for rollback. n8n is called through the outbox, so a slow or
   failed run retries and shows on System health.
2. **Rendering.** The public page renders that JSON with the existing design system. The 3D part moves from CSS 3D to Three.js
   through React Three Fiber, loaded only on the public site and only on devices that can handle it, with the current static
   view as the fallback (phones, slow connections, reduced motion). Models (glTF) and textures live in file storage (R2 or
   Supabase Storage), not in the repository.
3. **Publishing.** Published pages are static (built once per published version) and served from a CDN; enquiry forms post to
   `/api/v1/public/enquiries` with a rate limit and spam check.

**Decisions for the owner:** where the n8n instance runs and who maintains it; whether the AI copy step stays in n8n or moves
into the FMS later (the backend design's phase 6 assumes the Claude API).

## 4. Deployment

**Today.**

- The admin app is a Next.js app. The Hono API (`apps/api`) is served by the same Next.js app under `/api/v1`
  (`app/api/v1/[...route]/route.ts`), so on Vercel it runs as a Node.js function next to the screens. Sign-in cookies are
  httpOnly and never readable by page scripts.
- The demo (`real-estate-fms-demo`) is the same Next.js build with `NEXT_PUBLIC_DATA` unset (`docs/deploy/nextjs-switch-over.md`);
  `npm run build:preview -w @fms/admin` can also make a static export of the demo for plain file hosting.
- `apps/api/wrangler.jsonc` still lets the API run on its own as a Cloudflare Worker; nothing is deployed there today.
- The database is Supabase. No cron, webhook or background job runs anywhere yet.

**Proposal for what comes next** (needs the owner's yes before anything is created):

| Work | Where | Why |
| --- | --- | --- |
| Screens, API, sign-in | Vercel (as today) | One deployment; cookies stay same-site |
| Every-minute job runner (outbox) and the 09:00 IST follow-up run | Supabase `pg_cron` calling a protected `/api/v1/jobs/run` route, or Vercel Cron if the plan allows per-minute runs | No new service; the database already holds the jobs |
| Webhooks (portals, ads, WhatsApp, calling provider, n8n) | `/api/v1/webhooks/*` on Vercel | Signature checked, fail closed, written to `provider_events` and handled through the outbox |
| Long work (imports, AI calls, website builds) | Queued jobs, each step short; n8n for website content | Keeps each function call inside its time limit |
| Published property websites | Static pages on a CDN (Vercel or Cloudflare Pages) | Fast, cheap, separate from the admin app |
| Files (brochures, recordings, 3D models) | Supabase Storage now; R2 if volume makes it cheaper | One provider until there is a reason for two |

Cloudflare Workers stays an option for the API if Vercel's limits or costs become a problem; the API code does not depend on Node.js
features, so the move would be configuration, not a rewrite.
