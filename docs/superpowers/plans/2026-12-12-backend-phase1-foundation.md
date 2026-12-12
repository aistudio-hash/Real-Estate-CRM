# Backend phase 1, plan 1: foundation and leads — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Hono API on a local Supabase that signs people in and serves leads for real (list, create, edit, stage moves, assignment,
claiming, notes, tasks, timeline, phone reveal), enforced by database security per business and role, with the admin app able to run
against it (`VITE_DATA=api`) while the demo keeps running on mock data.

**Architecture:** npm workspace `apps/api` (Hono, Cloudflare Worker) → controllers → services (zod schemas from the new
`packages/shared`) → repositories calling Supabase PostgREST **with the caller's token**. Every rule that guards data lives in
PostgreSQL (RLS policies and `security definer` functions in `supabase/migrations`). The admin app gets an HTTP implementation of
`LeadRepository` and a Supabase sign-in, picked by `VITE_DATA`.

**Tech Stack:** Node 22, TypeScript 5.9 strict, Hono 4, Wrangler 4, `@supabase/supabase-js` 2, zod 4 (already in the admin app),
Vitest, Supabase CLI (local stack in Docker), pgTAP (`supabase test db`), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-12-backend-design.md` (sections 5, 6, 8, 9 phase 1). Executors read both.

**This plan is the first of phase 1.** It deliberately leaves out (each becomes its own plan, in this order): (2) sign-in done fully:
TOTP two-step, recovery codes, invites, password reset, reshaped `AuthRepository`; (3) businesses, users, Super Admin "act on behalf",
platform and business settings, audit screen; (4) projects, towers and units, team and lead-sharing settings, dashboard; (5) lead
import; (6) leads screen paging, "Not connected yet" states for later phases, per-user rate limits; (7) staging and production on
Supabase cloud (Mumbai) and Cloudflare, with migrations applied by the pipeline after the owner's approval.

## Global Constraints

- Branch per `AGENTS.md`: work on `claude/project-thread-egb9uy`, pull request into `main`, never merge it yourself.
- "One business can never see or change another business's data, whatever bug the server has" (spec §2): every business table has
  `business_id` and RLS; the API never uses the service key for a user's request.
- Role scopes exactly as spec §5.2's table. Full phone number: in the lead read model only for the lead's owner; managers, business
  admins (and later the Super Admin acting on behalf) get it through `reveal_lead_phone`, which writes an audit event.
- Money as integer rupees; phones stored E.164 (`+91XXXXXXXXXX`); ids UUID; `created_at`/`updated_at` on every table; foreign-key
  indexes on every foreign key.
- Response envelope `{ success: true, data }` / `{ success: false, error: { code, message, field? } }`.
- Hindi, Marathi, Gujarati text stored and returned unchanged (UTF-8).
- No secret in code, `VITE_` variables, logs or tests. The local Supabase demo keys printed by `supabase start` are read from the
  environment, not committed.
- No real message, call or e-mail from anything in this plan.
- TypeScript strict, no `any`, no `@ts-ignore`; comments say why. `npm run typecheck`, `npm run lint`, `npm run build`, `npm test` pass at
  the root after every task.
- Existing files listed in `AGENTS.md` §3 are added to, not reordered or reformatted.

## Review Focus

1. **The same mobile typed differently** (`98765 43210`, `+91-98765-43210`, `+919876543210`) must hit the duplicate check as one
   number → Task 1 (`toE164` test) and Task 5 (duplicate test with a spaced number).
2. **Two executives claiming the same unassigned lead at once** must leave exactly one owner, and the loser gets a clear "already
   taken" error → Task 6 (`claim race` test).
3. **A suspended user or a user of a suspended business whose token is still valid** must be refused on the next request (403) →
   Task 4 (`suspended` tests).
4. **A lead id belonging to another business** must answer 404, not 403, so ids don't reveal that a record exists → Task 5 test.
5. **Devanagari and Gujarati customer names and notes** must round-trip byte for byte → Task 5 (create) and Task 6 (note) tests.

---

## File structure

| Path | Responsibility |
| --- | --- |
| `AGENTS.md` | Rule 0.3.2 updated; new short section "Backend" pointing to the spec and `docs/backend/README.md` |
| `packages/shared/` (`@fms/shared`) | `src/types.ts`, `src/schemas.ts`, `src/stages.ts`, `src/flow.ts` moved from `apps/admin/src/data/`; new `src/phone.ts` |
| `apps/admin/src/data/{types,schemas,stages,flow}.ts` | One line each: `export * from '@fms/shared/…'`, so no screen import changes |
| `supabase/config.toml` | Created by `supabase init`; project id `fms` |
| `supabase/migrations/20261212000100_core_tenancy.sql` | `businesses`, `profiles`, `projects` (minimal), helpers in schema `private`, RLS |
| `supabase/migrations/20261212000300_leads.sql` | `leads`, `timeline_events`, `lead_tasks`, `audit_events`, view `lead_list`, lead functions, RLS |
| `supabase/migrations/20261212000200_api_session.sql` | `public.api_session()` |
| `supabase/seed.sql` | Two demo businesses, one project each (profiles come from the seed script) |
| `supabase/tests/*.test.sql` | pgTAP permission tests |
| `scripts/seed-local-users.mjs` | Creates the local demo Auth users and profiles with the local service key |
| `apps/api/` (`@fms/api`) | `wrangler.jsonc`, `src/index.ts` (Worker entry), `src/app.ts`, `src/routes.ts`, `src/env.ts`, `src/http/` (envelope, errors, middleware), `src/auth/authenticate.ts`, `src/leads/` (`controller.ts`, `service.ts`, `repository.ts`, `mappers.ts`), `test/` |
| `apps/admin/src/data/api/` | `supabase.ts` (browser client), `client.ts` (fetch + envelope → `RepositoryError`), `leads.ts` (`LeadRepository`), `auth.ts` (minimal sign-in) |
| `apps/admin/src/data/repositories.ts` | New block at the end: `VITE_DATA=api` swaps `leads` and `auth` |
| `.github/workflows/ci.yml` | `checks` job and `database` job |
| `docs/backend/README.md` | Run it locally, environment variables, how tests are organised |

---

### Task 1: Rule change and the shared package

**Files:**
- Modify: `AGENTS.md`, root `package.json` (workspace scripts), `apps/admin/package.json` (dependency `@fms/shared`)
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/src/phone.ts`, `packages/shared/src/phone.test.ts`
- Move: `apps/admin/src/data/{types,schemas,stages,flow}.ts` → `packages/shared/src/` (`git mv`), then recreate the four admin files as re-exports
- Test: existing `apps/admin/src/data/*.test.ts` stay where they are and must pass unchanged

**Interfaces:**
- Produces: package `@fms/shared` with exports `./types`, `./schemas`, `./stages`, `./flow`, `./phone`; `toE164(input: string): string | null`, `maskPhone(e164: string): string`

- [ ] **Step 1: Update `AGENTS.md`.** Rule 0.3.2 becomes: "Never add a real integration, message sending or paid service outside the
  backend plan in `docs/superpowers/specs/2026-12-12-backend-design.md`, and never change production data or settings without the
  owner's yes." Add §0.4 "Backend" with three lines: where the spec and plans are, `docs/backend/README.md`, and "the database is the
  security boundary: every data rule has a pgTAP test".

- [ ] **Step 2: Write the failing test `packages/shared/src/phone.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { maskPhone, toE164 } from './phone';
describe('toE164', () => {
  it.each(['9876543210', '98765 43210', '+91-98765-43210', '+919876543210', '919876543210'])('normalises %s', (v) =>
    expect(toE164(v)).toBe('+919876543210'));
  it.each(['12345', '5876543210', '+14155550100', ''])('rejects %s', (v) => expect(toE164(v)).toBeNull());
});
describe('maskPhone', () => {
  it('keeps the first two and last four digits, as the prototype shows', () =>
    expect(maskPhone('+919876543210')).toBe('+91 98•• ••3210'));
});
```

- [ ] **Step 3: Run it** — `npm test -w @fms/shared` → FAIL, module `./phone` not found.

- [ ] **Step 4: Implement `packages/shared/src/phone.ts`.** Accept exactly what `indianMobile` in `schemas.ts` accepts, plus a bare
  `91` prefix; Indian mobiles start 6–9. `maskPhone` output format must equal the mock's `phoneMasked` (`repositories.ts` create).

- [ ] **Step 5: `git mv` the four files, add re-exports, wire the package.** `packages/shared/package.json`: name `@fms/shared`,
  `"type": "module"`, `exports` mapping each subpath to its `.ts` file (same style as `packages/design-tokens`), dependency `zod` at
  the admin app's version, scripts `test` (`vitest run`) and `typecheck` (`tsc --noEmit`). Root scripts `typecheck` and `test` run all
  workspaces that define them (`npm run <x> --workspaces --if-present`).

- [ ] **Step 6: Run everything** — `npm ci && npm run typecheck && npm run lint && npm run build && npm test` → all pass, admin
  test count unchanged (59) plus the new phone tests.

- [ ] **Step 7: Commit** — `git commit -m "Shared package for types, schemas and rules; AGENTS.md backend rule"`

---

### Task 2: Local Supabase, tenancy tables and their permission tests

**Files:**
- Create: `supabase/config.toml` (`npx supabase init`), `supabase/migrations/20261212000100_core_tenancy.sql`, `supabase/seed.sql`, `supabase/tests/tenancy.test.sql`, `scripts/seed-local-users.mjs`
- Modify: root `package.json` (scripts `db:start` = `supabase start`, `db:reset` = `supabase db reset && node scripts/seed-local-users.mjs`, `test:db` = `supabase test db`; devDependency `supabase`)

**Interfaces:**
- Produces (SQL):
  - `businesses(id uuid pk, name text, city text, status text check in ('active','suspended'), created_at, updated_at)`
  - `profiles(id uuid pk references auth.users on delete cascade, business_id uuid null references businesses, full_name text, role text check in ('super_admin','business_admin','sales_manager','sales_executive'), status text check in ('active','suspended'), created_at, updated_at)`; check: `business_id is null` exactly when `role = 'super_admin'`
  - `projects(id uuid pk, business_id uuid not null references businesses, name text, locality text, city text, created_at, updated_at)` — minimal; plan 4 adds the rest
  - `private.my_role() returns text`, `private.my_business_id() returns uuid`, `private.is_active() returns boolean` (user and business both active) — `stable security definer`, `search_path = ''`
- Seed ids (fixed, used by every later test): business A `00000000-0000-0000-0000-0000000000a1`, business B `…b1`; project A `…a2`, project B `…b2`; users: `super@demo.local` (super admin), `admin.a@`, `manager.a@`, `exec1.a@`, `exec2.a@`, `exec.b@` (all `@demo.local`, password from env `SEED_PASSWORD`, default only for local)

- [ ] **Step 1: Write the failing pgTAP test `supabase/tests/tenancy.test.sql`.** Helper at the top sets the caller with
  `set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid>","role":"authenticated"}'`. Assertions:
  - `exec.b` selecting `projects` sees only project B (`results_eq` on ids);
  - `manager.a` sees only project A; `super` sees both;
  - `exec1.a` cannot read `profiles` of business B (count 0) but reads all profiles of A;
  - nobody but `super` can insert into `businesses` (`throws_ok` with `42501` for `admin.a`);
  - a user cannot update their own `role` or `business_id` (`throws_ok` or 0 rows changed);
  - after `update profiles set status='suspended'` for `exec1.a` (as postgres), `private.is_active()` as `exec1.a` is false, and the same after suspending business A for `manager.a`.

- [ ] **Step 2: Run it** — `npm run db:start && npm run db:reset && npm run test:db` → FAIL (tables missing).

- [ ] **Step 3: Write the migration.** RLS on every table. Policies: select where `business_id = (select private.my_business_id())`
  or `(select private.my_role()) = 'super_admin'`, and `(select private.is_active())`; write `projects` only for `business_admin` of
  that business (plan 3 adds Super Admin acting on behalf). `profiles` updates go through functions only (no update policy).
  Wrap helper calls in `(select …)` so they run once per query, not per row (spec §8, AI CRM lesson L-01). Header comment: what it
  does and how to roll it back.

- [ ] **Step 4: Write `seed.sql` and `scripts/seed-local-users.mjs`.** The script uses `SUPABASE_URL` and
  `SUPABASE_SERVICE_ROLE_KEY` from the environment (printed by `supabase status`), refuses to run when the URL is not
  `http://127.0.0.1` or `localhost`, creates the six users with fixed UUIDs via `auth.admin.createUser`, and inserts their profiles.

- [ ] **Step 5: Run it** — `npm run db:reset && npm run test:db` → PASS.

- [ ] **Step 6: Commit** — `git commit -m "Local Supabase with businesses, profiles and projects under row level security"`

---

### Task 3: Hono API skeleton

**Files:**
- Create: `apps/api/package.json` (`@fms/api`; deps `hono`, `@supabase/supabase-js`, `@fms/shared`; devDeps `wrangler`, `vitest`, `@cloudflare/workers-types`), `apps/api/tsconfig.json`, `apps/api/wrangler.jsonc`, `apps/api/src/index.ts`, `apps/api/src/app.ts`, `apps/api/src/env.ts`, `apps/api/src/http/envelope.ts`, `apps/api/src/http/errors.ts`, `apps/api/src/http/middleware.ts`, `apps/api/test/app.test.ts`, `apps/api/.dev.vars.example`

**Interfaces:**
- Produces:
  - `type Env = { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; API_ALLOWED_ORIGINS: string }` (`env.ts`)
  - `class ApiError extends Error { constructor(status: 400|401|403|404|409|422|429|500, code: string, message: string, field?: string) }`
  - `ok<T>(c: Context, data: T, status?: 200|201)`; error handler turning `ApiError` into the envelope and anything else into 500 `INTERNAL` with a generic message (details only in the log)
  - `createApp(): Hono<{ Bindings: Env; Variables: { requestId: string; caller?: Caller } }>`
  - Routes: `GET /api/v1/health` → `{ status: 'ok', version }`

- [ ] **Step 1: Write the failing tests `apps/api/test/app.test.ts`** (Hono `app.request`, no network):
  - health returns 200 `{ success: true, data: { status: 'ok' } }` and an `X-Request-Id` header;
  - an incoming `X-Request-Id` is echoed back;
  - unknown route → 404 `{ success: false, error: { code: 'NOT_FOUND' } }`;
  - a body over 1 MB → 413 envelope;
  - a route that throws `new Error('db password=…')` → 500 with message `Something went wrong` and the body does **not** contain `password`;
  - `Cache-Control: no-store` on API responses; CORS allows only origins listed in `API_ALLOWED_ORIGINS`.

- [ ] **Step 2: Run** — `npm test -w @fms/api` → FAIL.

- [ ] **Step 3: Implement.** Middleware order exactly as spec §5: request id → one JSON access-log line (`level, method, path,
  status, ms, requestId, userId?`) → `secureHeaders` → CORS → `bodyLimit` 1 MB → IP rate limit (in memory, 600/min, 429 with
  `Retry-After`; `// shortcut: per instance only, per-user limits in Postgres come in plan 6`). `index.ts` exports
  `{ fetch: createApp().fetch }`.

- [ ] **Step 4: Run** — `npm test -w @fms/api` → PASS; `npx wrangler dev` in `apps/api` serves `/api/v1/health`.

- [ ] **Step 5: Commit** — `git commit -m "Hono API skeleton: envelope, errors, request ids, logging, limits"`

---

### Task 4: Authentication and `api_session`

**Files:**
- Create: `supabase/migrations/20261212000200_api_session.sql`, `supabase/tests/api_session.test.sql`, `apps/api/src/auth/authenticate.ts`, `apps/api/src/db.ts`, `apps/api/test/auth.int.test.ts`, `apps/api/vitest.int.config.ts`
- Modify: `apps/api/src/app.ts` (mount `authenticate` on `/api/v1/*` except `health`; add `GET /api/v1/me`), `apps/api/package.json` (script `test:int`)

**Interfaces:**
- Consumes: Task 2 helpers, Task 3 `ApiError`, `createApp`
- Produces:
  - SQL `public.api_session() returns table(user_id uuid, business_id uuid, role text, full_name text, user_status text, business_status text)` — `security definer`, granted to `authenticated` only
  - `type Caller = { userId: string; businessId: string | null; role: Role; name: string; token: string }` (`Role` from `@fms/shared/types`)
  - `userDb(env: Env, token: string): SupabaseClient` — a client that sends the caller's token on every request (`db.ts`)
  - `GET /api/v1/me` → `Caller` without `token`
- Integration tests (`*.int.test.ts`) run against the local stack; a helper `signIn(email)` gets a real token from local Supabase Auth.

- [ ] **Step 1: Write the failing tests.** pgTAP: `api_session()` as `exec1.a` returns one row with role `sales_executive` and
  business A; as anon it raises. Integration (`auth.int.test.ts`):
  - no `Authorization` header → 401 `UNAUTHENTICATED`; a garbage token → 401;
  - `exec1.a` token → `GET /me` 200 with role and business A;
  - **suspended**: set `exec1.a` status to `suspended` with the service key in the test's setup, same token → 403 `ACCOUNT_SUSPENDED`; restore after;
  - **suspended business**: suspend business A, `manager.a` token → 403 `BUSINESS_SUSPENDED`; restore after.

- [ ] **Step 2: Run** — `npm run test:db` and `npm run test:int -w @fms/api` → FAIL.

- [ ] **Step 3: Implement.** One database call per request: `userDb(...).rpc('api_session')` (PostgREST verifies the token's
  signature and expiry). No permission cache (spec §5.2).

- [ ] **Step 4: Run both** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "Sign each API request in with one database call; refuse suspended users and businesses"`

---

### Task 5: Leads: list, read, create, edit

**Files:**
- Create: `supabase/migrations/20261212000300_leads.sql` (tables and read model; functions for Task 6 go in the same file in Task 6), `supabase/tests/leads_read.test.sql`, `apps/api/src/leads/{controller,service,repository,mappers}.ts`, `apps/api/src/routes.ts`, `apps/api/test/leads.int.test.ts`
- Modify: `apps/api/src/app.ts` (register routes)

**Interfaces:**
- Consumes: `Caller`, `userDb`, `ApiError`; from `@fms/shared`: `Lead`, `LeadQuery`, `leadSchema`, `leadEditSchema`, `toE164`, `maskPhone`
- Produces:
  - SQL tables: `leads(id uuid pk, business_id, project_id → projects, customer_name text, phone_e164 text not null, email text, language text, source text, stage text, qualification text, automation text default 'not_enrolled', communication text default 'none', owner_id uuid null → profiles, score int default 40, requirements jsonb default '{}', next_step text, last_activity_at timestamptz, created_at, updated_at)`, unique `(business_id, phone_e164)` is **not** used (duplicates may be saved on purpose); index on `(business_id, phone_e164)`; `timeline_events(id, business_id, lead_id, kind, actor_id, actor_name, title, body, meta jsonb, at)`; `lead_tasks(id, business_id, lead_id, title, due date, done bool, owner_id)`; `audit_events(id, business_id null, actor_id, action, target, severity, at)`
  - View `lead_list` (`security_invoker = on`): every `leads` column except `phone_e164`, plus `phone` = full number when `owner_id = auth.uid()`, else `maskPhone` equivalent in SQL
  - RLS on `leads`: executives select rows where `owner_id = auth.uid() or owner_id is null`; managers and business admins all rows of their business; super admin all rows read-only
  - SQL `public.find_duplicate_lead(p_phone text) returns table(id uuid, customer_name text)` — `security definer`, searches the caller's whole business (an executive must be warned about a number owned by a colleague; only id and name are returned)
  - HTTP: `GET /api/v1/leads?search&qualification&stage&projectId&ownerId&pageSize` → `Lead[]`; `GET /api/v1/leads/:id` → `Lead`; `POST /api/v1/leads?allowDuplicate=1` body `LeadInput` → 201 `Lead`; `PATCH /api/v1/leads/:id` body `LeadEditInput` → `Lead`
  - `toLead(row): Lead` in `mappers.ts`: always sets `phoneMasked`; sets the optional `phone` (full number) only when the read model returned it unmasked; `lastActivity` is the ISO `last_activity_at` (the screens' "· just now" text is formatted in the admin adapter, Task 7)

- [ ] **Step 1: Write the failing tests.** pgTAP `leads_read.test.sql`: `exec1.a` sees own and unassigned leads of A but not
  `exec2.a`'s; `manager.a` sees all of A; `exec.b` sees none of A; `lead_list.phone` is full for the owner and masked for
  `manager.a`; `find_duplicate_lead` as `exec1.a` finds `exec2.a`'s lead (id and name only). Integration `leads.int.test.ts`:
  - create as `exec1.a` with name `रोहन शर्मा` and phone `98765 43210` → 201, stage `acquisition`, qualification `new`; reading it back returns the name byte for byte;
  - creating again with `+91-98765-43210` → 409 `{ code: 'DUPLICATE', field: 'phone', message: 'This number may belong to रोहन शर्मा (…)' }`; with `allowDuplicate=1` → 201;
  - invalid body (phone `12345`) → 422 with `field: 'phone'` and the zod message `Enter a 10-digit Indian mobile number`;
  - `exec.b` `GET /leads/<A's lead id>` → **404** `NOT_FOUND` (Review Focus 4); `PATCH` → 404;
  - `exec1.a` `PATCH` of `exec2.a`'s lead → 404; `manager.a` `PATCH` of it → 200;
  - list filters: `stage=acquisition` returns only that stage; `search` matches name case-insensitively.

- [ ] **Step 2: Run** — `npm run db:reset && npm run test:db && npm run test:int -w @fms/api` → FAIL.

- [ ] **Step 3: Implement migration, repository, service, controller.** Service validates with the shared schemas, converts lakh to
  rupees (`× 100000`, integer), normalises the phone with `toE164`, calls `find_duplicate_lead` unless `allowDuplicate`, and maps
  database "no rows" to 404. Writes record `timeline_events` (`created`, `edit`) and `audit_events` in the same database function
  (`create_lead(jsonb)`, `update_lead(uuid, jsonb)`, `security invoker` so RLS still applies) so they happen in one transaction.
  `pageSize` defaults to 500, max 500 (`// shortcut: no paging in the screens yet, plan 6 adds page + total`); order by
  `last_activity_at desc nulls last, created_at desc`.

- [ ] **Step 4: Run** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "Leads API: list, read, create with duplicate check, edit; database scopes per role"`

---

### Task 6: Leads: stage moves, assignment, claiming, phone reveal, notes, tasks, timeline

**Files:**
- Modify: `supabase/migrations/20261212000300_leads.sql` (append functions; not yet applied anywhere but local, so editing it is safe), `apps/api/src/leads/*`, `apps/api/src/routes.ts`
- Create: `supabase/tests/leads_write.test.sql`, `apps/api/test/leads-actions.int.test.ts`

**Interfaces:**
- Consumes: Task 5 tables and mappers
- Produces (SQL, all `security invoker` unless stated, each writing its timeline and audit rows in the same transaction):
  - `move_lead_stage(p_lead uuid, p_to text) returns leads` — refuses past `qualification` when `qualification = 'not_qualified'` with message `<name> is marked “Not a fit”. Requalify before moving past Qualifying.` (copied from the mock)
  - `assign_leads(p_ids uuid[], p_owner uuid null) returns setof leads` — managers and business admins only; owner must be an active member of the same business
  - `claim_lead(p_lead uuid) returns leads` — `update … where id = p_lead and owner_id is null`; zero rows → raises `ALREADY_TAKEN`
  - `reveal_lead_phone(p_lead uuid) returns text` — `security definer`; allowed for the owner, managers and business admins of that business; writes audit `Viewed phone number` unless the caller owns the lead
  - `add_lead_note(p_lead uuid, p_body text)`, `add_lead_task(p_lead uuid, p_title text, p_due date)`, `toggle_lead_task(p_task uuid)`
- HTTP: `POST /leads/:id/stage {to}`, `POST /leads/assign {ids, ownerId}`, `POST /leads/:id/claim`, `POST /leads/:id/phone` → `{ phone }`, `GET /leads/:id/timeline` → `TimelineEvent[]`, `POST /leads/:id/notes {body}`, `GET /leads/:id/tasks`, `POST /leads/:id/tasks {title, due}`, `POST /tasks/:id/toggle`. Bodies validated with `noteSchema`, `taskSchema` and a new `stageMoveSchema = z.object({ to: z.enum(STAGES ids) })` and `assignSchema = z.object({ ids: z.array(z.string().uuid()).min(1, 'Pick at least one lead'), ownerId: z.string().uuid().nullable() })` added to `@fms/shared/schemas` in a block headed `/* ---------- Backend phase 1 ---------- */`.
- The acting user always comes from the token; the `actor` parameters of `LeadRepository` are ignored by the API adapter.

- [ ] **Step 1: Write the failing tests.** pgTAP: `exec1.a` cannot `assign_leads` (`42501`); `manager.a` can; assigning to
  `exec.b` (other business) raises; `move_lead_stage` on a not-a-fit lead to `site_visit` raises the exact message; `reveal_lead_phone`
  by `manager.a` returns the full number and adds one audit row, by `exec1.a` on their own lead adds none, by `exec1.a` on an
  unassigned lead raises. Integration:
  - **claim race** (Review Focus 2): `exec1.a` and `exec2.a` claim the same unassigned lead with `Promise.all` → one 200, one 409 `ALREADY_TAKEN` `This lead was just taken by someone else`; owner is the winner;
  - stage move writes a `stage` timeline event with `meta: { from, to }` and the caller's name as actor;
  - note `नमस्ते, શુભ સવાર` round-trips byte for byte (Review Focus 5); a 1001-character note → 422 `Keep notes under 1000 characters`;
  - task toggle flips `done`; another business's task id → 404.

- [ ] **Step 2: Run** → FAIL.  **Step 3: Implement.**  **Step 4: Run** → PASS.

- [ ] **Step 5: Commit** — `git commit -m "Leads API: stage moves, assignment, claiming, audited phone reveal, notes, tasks, timeline"`

---

### Task 7: Admin app talks to the API (`VITE_DATA=api`)

**Files:**
- Create: `apps/admin/src/data/api/{supabase,client,leads,auth}.ts`, `apps/admin/src/data/api/leads.test.ts`, `apps/admin/.env.example`
- Modify: `apps/admin/src/data/repositories.ts` (new block at the end), `packages/shared/src/types.ts` (`Session.simulated: boolean` instead of `true`; `Lead.phone?: string`), `apps/admin/package.json` (dependency `@supabase/supabase-js`)

**Interfaces:**
- Consumes: Task 5 and 6 HTTP routes; `LeadRepository`, `AuthRepository`, `RepositoryError`
- Produces:
  - `apiFetch<T>(path: string, init?: RequestInit): Promise<T>` — adds `Authorization: Bearer <session access token>`, unwraps the envelope, throws `RepositoryError(error.message, error.field)`
  - `createApiLeadRepository(): LeadRepository`, `createApiAuthRepository(): AuthRepository` (`signIn` with `supabase.auth.signInWithPassword`, then `GET /me` → `{ kind: 'signed_in', session: { …, simulated: false } }`; the MFA and reset methods throw `RepositoryError('Not available yet')` until plan 2)
  - In `repositories.ts`: when `import.meta.env.VITE_DATA === 'api'`, `repositories.leads` and `repositories.auth` come from the API; everything else stays mock (`// shortcut: other areas stay demo data until their plans`)
  - Env: `VITE_DATA`, `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the anon key is public by design; the service key never goes here)

- [ ] **Step 1: Write the failing test `apps/admin/src/data/api/leads.test.ts`** with `fetch` stubbed (`vi.stubGlobal`):
  - a 409 envelope with `field: 'phone'` rejects with `RepositoryError` whose `field` is `phone` and message unchanged;
  - `list({ stage: 'booking' })` calls `GET …/leads?stage=booking`;
  - a returned `lastActivity` ISO time from 30 seconds ago is shown as `just now` (reuse the admin's existing relative-time helper if one exists in `src/lib`, otherwise add `relativeTime(iso: string, now?: Date): string` to `src/lib/format.ts` with its own test);
  - `moveStage(id, 'booking', 'Someone')` sends body `{ to: 'booking' }` and no actor.

- [ ] **Step 2: Run** — `npm test -w @fms/admin` → FAIL.  **Step 3: Implement.**  **Step 4: Run** → PASS, and all earlier admin tests still pass with the default (mock) mode.

- [ ] **Step 5: Manual check against the local stack.** `npm run db:reset`, `npx wrangler dev` in `apps/api`, `VITE_DATA=api npm run dev`;
  sign in as `exec1.a@demo.local`; Leads shows only own and unassigned leads; add a lead; move it on the Pipeline; add a note on
  Customer 360°. Sign in as `exec.b@demo.local`: none of those leads appear. Write down in the pull request what was seen; do not claim
  screens beyond these were checked.

- [ ] **Step 6: Commit** — `git commit -m "Admin app can run on the real API for sign-in and leads (VITE_DATA=api)"`

---

### Task 8: Continuous checks and the developer guide

**Files:**
- Create: `.github/workflows/ci.yml`, `docs/backend/README.md`
- Modify: `docs/design/DESIGN_PROGRESS.md` (new section "Backend phase 1, plan 1"), `docs/design/DESIGN_DECISIONS.md` (rows for: Hono + Cloudflare + Supabase Mumbai; database as security boundary; owner-only full phone; outbox design deferred to phase 3)

**Interfaces:**
- Produces: CI job `checks` (`npm ci`, `typecheck`, `lint`, `build`, `test`) and job `database` (`supabase/setup-cli` action, `supabase start`, `npm run db:reset`, `npm run test:db`, `npm run test:int -w @fms/api`), both on `push` and `pull_request`; a secret scan step that fails if `service_role` or a JWT-shaped string appears in `apps/admin/dist` or in tracked files

- [ ] **Step 1: Write the workflow and push the branch.** Expected: both jobs green on the pull request. If GitHub Actions is
  unavailable on the account, say so in the pull request and paste the local run of the same commands instead.

- [ ] **Step 2: Write `docs/backend/README.md`**: prerequisites (Node 22, Docker), the four commands to run everything locally, the
  environment variables of each app and where their local values come from (`supabase status`), how to add a migration and its
  pgTAP test, and the rule "no service key in browser code or in a user's request path".

- [ ] **Step 3: Run the full local suite once** — `npm run typecheck && npm run lint && npm run build && npm test && npm run test:db && npm run test:int -w @fms/api` → all pass. Record the counts in `DESIGN_PROGRESS.md`.

- [ ] **Step 4: Commit and open the pull request into `main`** with the plain-language description `AGENTS.md` §6 asks for.
