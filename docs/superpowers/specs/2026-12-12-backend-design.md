# Backend design: Real Estate FMS

- **Date:** 12 December 2026
- **Status:** Draft for the owner's review
- **Scope:** the whole backend (the map), with phase 1 (the core) designed in enough detail to plan from. Each later phase gets a short
  design of its own before it is built.

## 1. Intent and why

The prototype (Sprints 2 to 8) shows every screen of the product working on demo data in the browser. The owner wants all of it to
become real: real data kept safely, real sign-in, real leads arriving from portals, ads and the property websites, real WhatsApp, SMS
and e-mail, the follow-up cycle really sending, real AI calling, and reports on real numbers. The backend is "the heart": every screen
and every outside connection goes through it.

Success: a real business signs in, its leads arrive by themselves, its team works them through the funnel, follow-ups and calls go out on
time and within the law, and the owner (Super Admin) can see and govern every business, without anyone seeing data that is not theirs.

## 2. Goals, non-goals, anti-goals

**Goals**
- Everything the prototype does, done for real, delivered in phases (section 9), each phase live before the next starts.
- One business can never see or change another business's data, whatever bug the server has.
- The screens barely change: the backend implements the same contract the screens already use (`apps/admin/src/data/repositories.ts`).
- Grows from one pilot business to hundreds without a rewrite.
- Same stack and patterns as the AI CRM (`aistudio-hash/AI-CRM`), so the same team and the same lessons apply.

**Non-goals (for now)**
- A mobile app, a public API for third parties, billing of businesses, multi-currency or non-Indian markets.
- Self-hosting the database (decided: start on Supabase cloud, self-host later only if cost demands it).
- New infrastructure the AI CRM deliberately avoided (Redis, KV caches, queues, read replicas) without a measured need
  (AI CRM ADR-0003).

**Anti-goals: it fails, even if it "works", if**
- one business's leads, calls or messages are ever visible to another;
- a customer is called or messaged at night (21:00 to 09:00), after opting out, or on a Do Not Disturb number;
- a message is sent twice, or a real message goes out from a test or staging environment;
- the demo can no longer be shown (the mock data mode must keep working);
- a provider outage (WhatsApp, calling) blocks salespeople from working in the app.

## 3. Constraints

- **Contract:** the 18 repository interfaces in `repositories.ts`, the types in `types.ts` and the zod schemas in `schemas.ts`. Their
  rules (duplicate phone warning, "Not a fit" can't pass Qualifying, one open visit per lead, visits 09:00 to 18:30, quiet hours must
  cover 21:00 to 09:00, unapproved templates can't be switched on, WhatsApp 24-hour window) must be enforced on the server too.
- **India:** customer data stored in India (Supabase region Mumbai, `ap-south-1`); Digital Personal Data Protection Act (consent,
  purpose, deletion on request, breach notice); TRAI telemarketing rules (calling hours, DND, DLT registration for SMS templates);
  WhatsApp Business rules (templates outside the 24-hour window, opt-in).
- **Money:** INR, lakh/crore display stays a screen concern; the database stores whole rupees as integers.
- **Languages:** Hindi, Marathi, Gujarati and English text stored as UTF-8, never transliterated.
- **Repository rules:** `AGENTS.md` §0.3 rule 2 currently forbids a real backend. Phase 1 starts by changing that rule (owner's request
  in this thread). Rules 3 and 4 (no real messages from tests, no secrets in code) stay and are enforced by design (section 8).
- **Owner:** does not write code. Every pull request is explained in plain words; the owner approves each database change and each
  production deploy.

## 4. Approaches

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| **A. Own TypeScript API (Hono) + PostgreSQL via Supabase, on Cloudflare** | Rules live in our code, shared with the screens; full control of tenancy, schedules and webhooks; more setup | **Chosen** |
| B. Supabase alone (database rules + small edge functions) | Fastest start, but sales rules spread across database settings and scripts; hard to manage with calling, messaging and jobs | Rejected |
| C. Next.js for everything | Fits a public website, but means rebuilding the admin app that exists | Rejected |

Within A, where the database runs:

| Option | Trade-off | Verdict |
| --- | --- | --- |
| Supabase cloud, Mumbai | Monthly fee; backups, restores and upkeep handled; data in India | |
| Self-hosted on one server (as the AI CRM) | Cheaper; we run backups and upgrades; one machine is a single point of failure | |
| **Supabase cloud now, self-host later** | As cloud now; standard Postgres keeps the move open | **Owner's choice** |

Why Hono scales: the framework is rarely the bottleneck; the database, background work and data layout are. Hono runs on Cloudflare
Workers and on plain Node, so the same code can move to containers later if needed.

## 5. Architecture

```
Admin app (React, apps/admin)        Public property sites (/site/:projectId)
   │  Supabase Auth: sign-in, MFA → access token (JWT)
   │  fetch /api/v1/...  Authorization: Bearer <token>
   ▼
Cloudflare Worker  apps/api  (Hono)
   middleware: request id → JSON access log → secure headers → CORS → body limit → IP rate limit
               → authenticate (one DB call: profile, business, role, status) → user rate limit
   routes → controllers (HTTP only) → services (rules + zod, shared with the screens) → repositories (SQL as the caller)
   /webhooks/*  (portals, ads, WhatsApp, calling provider): signature checked, fail closed
   cron (every minute): job dispatcher, follow-up cycle at 09:00 IST, health checks
   ▼
Supabase (Mumbai)  PostgreSQL + Auth + Realtime        Cloudflare R2: files (brochures, floor plans, recordings), backups
   Row Level Security on every table, keyed by business_id
   audit triggers, outbox table for every outgoing action
```

### 5.1 Repository layout (monorepo, npm workspaces as today)

| Path | What |
| --- | --- |
| `apps/admin` | Unchanged screens. New `src/data/api/` implements `Repositories` over HTTP. `VITE_DATA=mock|api` picks mock or API; the demo and the visual tests keep using mock |
| `apps/api` | The Hono Worker: `app.ts`, `routes.ts`, `controllers/`, `services/`, `repositories/`, `jobs/`, `providers/`, `webhooks/` |
| `packages/shared` | Moved out of the admin app, so screens and server use one copy: `types.ts`, `schemas.ts`, pure rules (`flow.ts`, `stages.ts`, `visits.ts`, `website.ts`, `reports.ts`). The admin app re-exports them so screen imports don't change |
| `supabase/` | `migrations/` (one SQL file per change), `seed.sql` (demo data for local and staging only), `tests/` (database permission tests) |
| `packages/design-tokens` | Unchanged |

### 5.2 Security model (copied from the AI CRM, ADR-0001)

- The database is the security boundary. Every business table has `business_id` and RLS policies: a user reads and writes only rows of
  their own business, within their role's scope (table below).
- The API calls the database **with the user's own token**, so even an API bug cannot widen access. The service key (bypasses RLS) is
  used only by webhooks and jobs, which set `business_id` explicitly from a verified source, and by account creation.
- The UI hides what a role cannot do (cosmetic); the API gives early friendly errors; the database decides.
- Role scopes (owner, 12 Dec):

  | Role | Sees | Can do |
  | --- | --- | --- |
  | Super Admin | the platform and every business, read-only by default | govern businesses, users, platform settings; changes inside a business only after switching on **"act on behalf"**, and each such change is audited under the Super Admin's own name |
  | Business admin | everything in their business | everything in their business: invite people, team and lead-sharing settings, business settings, projects |
  | Sales manager | every lead, visit and conversation in their business | reassign leads, move stages, everything on leads; **not** invites, business settings or projects |
  | Sales executive | their own leads and the unassigned pool, their visits and conversations | take an unassigned lead, move stages and work their own leads |

- Full phone numbers (owner): shown in full to the lead's owner and to roles that manage it (sales manager, business admin, and the
  Super Admin when acting on behalf); masked for everyone else. Each "show number" by anyone who does not own the lead is audited.
- Suspended business or user: refused on the next request (status read on every request, no permission cache, AI CRM ADR-0002).

### 5.3 Sign-in

- Supabase Auth, e-mail and password; public sign-up closed; users are invited by an admin (invite e-mail through the e-mail provider).
- Two-step verification: Supabase TOTP (authenticator app), required for Super Admin and Business admins, optional for others
  (the prototype shows an e-mail code; switching to an authenticator app is the builder's call to confirm, section 11).
- Recovery codes: generated by the API, stored hashed, each usable once.
- Forgot / reset password: Supabase Auth recovery links sent through our e-mail provider.

### 5.4 API conventions

- REST under `/api/v1`, one route per repository method (e.g. `LeadRepository.moveStage` → `POST /leads/:id/stage`).
- Responses `{ success: true, data }`; errors `{ success: false, error: { code, message, field? } }`. The admin API adapter turns an
  error with `field` into `RepositoryError(message, field)`, so forms show it next to the right input exactly as today.
- Lists are paged by the database (ids of the page first, details after: AI CRM lesson L-02); exact totals.
- Every write that changes a lead writes a timeline event and an audit event in the same transaction.
- Request id on every response and log line; rate limits per IP and per user (AI CRM numbers as the starting point).

## 6. Data model (phase 1 tables; later phases add theirs)

`businesses`, `business_settings`, `profiles` (one per Auth user: name, role, business_id, status), `recovery_codes`, `projects`,
`towers`, `unit_types`, `leads` (with `phone_e164` stored in full, shown masked to roles that should not see it, section 5.2), `lead_requirements`,
`timeline_events`, `lead_tasks`, `team_settings`, `audit_events`, `platform_settings`, `jobs` (the outbox, section 7).

Rules: UUID ids; `created_at`/`updated_at` everywhere; money as integer rupees; phone numbers normalised to E.164 with a unique index per
business for the duplicate check; soft delete only where a screen needs "restore", otherwise real deletes for DPDP requests; foreign-key
indexes from day one (AI CRM lesson). Later phases add `threads`, `messages`, `templates`, `consents`, `ai_calls`, `call_transcripts`,
`agent_configs`, `automations`, `lead_flows`, `websites`, `site_visits`, `lead_sources`, `integrations`, `provider_events`.

## 7. Background work: the outbox

The database decides *when*, the server decides *how* (AI CRM's design, which works without extra infrastructure):

1. An action (a lead created, a stage moved, a follow-up due) inserts a row into `jobs` with `business_id`, `kind`, `run_at`, `payload`,
   and an **idempotency key** (e.g. `followup:<lead>:<stage>:day7`) with a unique index, so the same message can never be queued twice.
2. A Cloudflare cron every minute claims due jobs (`for update skip locked`, a lease that expires after 10 minutes if a run dies), and
   calls the provider.
3. Before sending, every job re-checks: quiet hours (never 21:00 to 09:00 India time, and the business's own hours), opt-out, DND,
   WhatsApp window or approved template, lead still in that stage. If not allowed now, it is moved to the next allowed time, not dropped.
4. Result: `sent` with the provider's id, or `failed` with retries at growing gaps (1, 5, 30 minutes, then a person is told on System
   health). Provider receipts (delivered, read, failed) arrive by webhook and update the message.
5. The follow-up cycle (`flow.ts` rules, unchanged) runs daily at 09:00 IST and on each reply or booking, and only ever queues jobs.

Each environment has a sending mode: `simulated` (nothing leaves, the prototype's behaviour), `test` (only to an allow-list of the
team's own numbers and addresses), `live`. Staging can never be `live`.

## 8. Engineering practices

- **Environments:** local (Supabase CLI in Docker, seeded demo data), staging (own Supabase project, own Worker, sending mode `test`),
  production. Staging and production never share a database.
- **Database changes:** one migration file per change in `supabase/migrations`, applied by the deploy pipeline with the Supabase CLI.
  Staging applies on merge; production applies only after the owner approves the release. Each migration works with the code before and
  after it (expand, then contract), so deploy order never breaks the app. This replaces the AI CRM's hand-pasted migrations.
- **Checks on every pull request (GitHub Actions):** typecheck, lint, build, unit tests (Vitest), database permission tests (each role
  of two businesses tries to read and write the other's data and must fail), API tests against a local stack, secret scan.
- **Performance rules from day one:** every list paged in the database; per-user checks in RLS written to run once per query, not per
  row; timing tests on 100,000 leads as a sales executive, not only as Super Admin (AI CRM lesson L-01).
- **Secrets:** Cloudflare Worker secrets and Supabase project settings only; never in code, `VITE_` variables or logs. Provider
  credentials per business are stored encrypted, shown masked.
- **Webhooks:** every inbound endpoint verifies the sender's signature or secret and refuses when it is not configured (AI CRM
  ADR-0009); raw payloads kept 30 days for replay.
- **Observability:** Sentry for errors (server and screens), one JSON log line per request with request id, `GET /api/v1/health`,
  and the System health screen fed by real job and provider numbers.
- **Backups:** Supabase daily backups (paid plan), plus a weekly encrypted `pg_dump` to R2 so a move to self-hosting or a restore
  elsewhere is always possible; a restore is tested before go-live and then monthly.
- **Data protection:** consent recorded per lead and channel; opt-out ("STOP") honoured across channels within one send cycle;
  export and delete a customer's data on request; audit log of every "show number" by someone who does not own the lead.

## 9. Phases

Each phase ends live on production for the pilot business, with the "Simulated" labels removed only for what became real.

| # | Phase | Delivers | Needs from the owner |
| --- | --- | --- | --- |
| 1 | **Core** | Repo setup (`apps/api`, `packages/shared`, `supabase/`), AGENTS.md update, Supabase projects, sign-in with MFA, businesses, users and roles, invites, projects, towers and units, leads, pipeline, tasks, notes, timeline, audit, platform and business settings, dashboard, team, **lead import** (spreadsheet or another CRM's export: phone clean-up to E.164, duplicate check, preview before saving, undo of a whole import), CI, staging and production | Supabase and Cloudflare accounts (paid Supabase plan), a domain, an e-mail provider for invites, the pilot business's existing leads file |
| 2 | **Lead capture** | Website enquiry forms, Meta Lead Ads, Google Ads lead forms, portal leads (99acres, MagicBricks, Housing.com: API or e-mail parsing, whichever each offers the business), automatic assignment (take turns, by project), lead sources numbers | Ad and portal accounts of the pilot business |
| 3 | **Messaging** | WhatsApp Business (templates, 24-hour window, receipts), SMS (DLT templates), e-mail; unified inbox live; opt-out | WhatsApp provider choice, verified business number, DLT registration |
| 4 | **Follow-ups and automations** | The follow-up cycle and the automation studio sending through phase 3 channels via the outbox | — |
| 5 | **AI calling** | Calling provider for voice, live transcript, captured details, handover to a person, recordings in R2, minutes usage | Calling provider choice and number |
| 6 | **Websites, visits, reports, health** | AI website copy (Claude API), published public sites on Cloudflare, AI assistant answering from project data, site visits, reports from real data, system health from real numbers | AI provider account |

Phases 2 and 3 can overlap once phase 1 is live. The order of 5 and 6 can swap if the pilot needs websites first.

## 10. Decided in the conversation

- Everything in the prototype becomes real (owner).
- Stack: Hono on Cloudflare Workers, Supabase (PostgreSQL, Auth, Realtime), Cloudflare R2, Sentry, as in the AI CRM (owner agreed to
  match the AI CRM).
- Database on Supabase cloud in Mumbai now, self-host later if cost demands it (owner).
- Role scopes, full phone numbers, Super Admin "act on behalf", and lead import in phase 1 (owner, section 5.2 and 9).

## 11. Left to the builder (Claude's calls, owner can overrule)

- Repository layout and `VITE_DATA` switch (5.1); migrations through the pipeline instead of by hand (8); outbox design and sending
  modes (7); integer rupees, E.164 phones, UUIDs (6).
- Authenticator-app MFA instead of the prototype's e-mail code; recovery codes in the API.
- **The contract may change where the real system needs it** (builder check): lead lists gain paging and totals; leads carry the
  full phone number for roles allowed to see it and the duplicate check compares full numbers on the server; `AuthRepository` is
  reshaped around Supabase Auth (no `challengeId`, no `simulated` session); the acting user comes from the token, never from the
  browser; times travel as ISO timestamps and the screens format "Just now". Screens and the mock change with it in the same pull
  request, so the demo keeps working.
- **Screens whose phase is not live yet:** inside a real business they show an empty state ("Not connected yet: arrives in phase N"),
  never demo data, so staff can't mistake demo records for real ones. Demo businesses keep the mock.
- Provider choices inside each phase come back to the owner as a short comparison when that phase starts.
