# Next.js move and real sign-in (plan 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move `apps/admin` from Vite + React Router to Next.js 16 (App Router) with no visible change (PR A), then deliver plan 2: full sign-in lifecycle, TOTP two-step verification enforced in the database, recovery codes, demo/real-data separation, lead-form lookups, architecture notes and corrected docs (PR B).

**Architecture:** Pages stay client components; each route is a thin `app/**/page.tsx` rendering today's page component. The Hono API is mounted inside Next.js at `app/api/v1/[...route]/route.ts`, which reads the `httpOnly` Supabase session cookie, refreshes it, and forwards the access token as `Authorization: Bearer` to the unchanged Hono app. The database enforces two-step verification with restrictive row policies.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind v4 (`@tailwindcss/postcss`), `@supabase/ssr`, Supabase Auth TOTP, Hono, Vitest, pgTAP, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-12-nextjs-and-auth-design.md`

## Global Constraints

- No visible change to any approved screen in demo mode (PR A done-when: screenshots match at 1440 and 390 px).
- Env: `NEXT_PUBLIC_DATA` (`api` = real data, anything else = demo), `NEXT_PUBLIC_API_URL` (default `/api/v1`), `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Server-only: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `API_ALLOWED_ORIGINS`.
- No service key anywhere in app code. No secret in `NEXT_PUBLIC_*`.
- Session cookies: `httpOnly`, `Secure` (except on `http://localhost`/`127.0.0.1`), `SameSite=Lax`. Sessions last until sign-out (owner).
- Two-step required for `super_admin`, `business_admin`; also required for anyone with a verified factor.
- Recovery codes: 10 per set, ≥ 80 bits each, stored as SHA-256 hex, shown once; redeeming never yields `aal2`.
- Plain-English messages. Exact strings: "That email and password don’t match. Check both and try again.", "This email isn’t confirmed yet. Ask your admin to confirm it.", "This account is suspended. Ask your admin.", "This business is suspended. Contact support.", "Your session ended. Please sign in again.", "If that address has an account, we’ve sent a link to reset the password.", "Not connected yet".
- AGENTS.md: no new paid service, nothing against the hosted database, no real messages.

## Review Focus

1. A Super Admin/Business admin token at `aal1` calling PostgREST directly (`/rest/v1/leads`, `rpc/claim_lead`) must get nothing — pgTAP in Task B1.
2. A recovery code redeemed twice, or by a different user, must fail; redeeming must not touch other users' factors — pgTAP in Task B1.
3. A cookie-authenticated `POST` from another origin must be refused (CSRF) — unit test in Task B2.
4. In real-data mode, no screen may import mock records: build the real-data repositories and assert every non-connected area throws `NotConnectedError` — unit test in Task B4.
5. Signing out then signing in as someone else must not show the first person's cached leads — unit test in Task B3 (`queryClient` empty after sign-out).

---

## PR A — branch `claude/project-thread-tbfh22`

### Task A1: Next.js shell, config and providers

**Files:**
- Create: `apps/admin/next.config.ts`, `apps/admin/postcss.config.mjs`, `apps/admin/app/layout.tsx`, `apps/admin/app/providers.tsx`, `apps/admin/src/lib/env.ts`, `apps/admin/vitest.config.ts`, `apps/admin/next-env.d.ts`
- Modify: `apps/admin/package.json`, `apps/admin/tsconfig.json`, `apps/admin/eslint.config.js`, `apps/admin/src/styles/index.css` (only the Tailwind import if needed), `apps/admin/src/store/ui.ts` (no `document` at import time)
- Delete: `apps/admin/index.html`, `apps/admin/src/main.tsx`, `apps/admin/vite.config.ts`, `apps/admin/src/env.d.ts`

**Interfaces:**
- Produces: `env.data: 'api' | 'mock'`, `env.apiUrl: string`, `env.supabaseUrl`, `env.supabaseAnonKey` from `src/lib/env.ts`; `<Providers>` (QueryClient, Tooltip, Toaster) in `app/providers.tsx`; `useQueryClient()` available everywhere.

- [ ] Step 1: `package.json`: add `next@^16.5`, `@tailwindcss/postcss`; remove `vite`, `@tailwindcss/vite`, `react-router-dom`; keep `@vitejs/plugin-react` + `vitest` for tests. Scripts: `dev: next dev -p 5173 -H 127.0.0.1`, `build: next build`, `start: next start -p 4173 -H 127.0.0.1`, `typecheck: tsc --noEmit`, `lint: eslint .`, `test: vitest run`, `build:preview: NEXT_PUBLIC_EXPORT=1 next build`.
- [ ] Step 2: `next.config.ts`: `transpilePackages: ['@fms/shared','@fms/design-tokens','@fms/api']`; when `NEXT_PUBLIC_EXPORT=1`: `output: 'export'`, `basePath: process.env.PREVIEW_BASE_PATH ?? ''`, `images.unoptimized`.
- [ ] Step 3: `app/layout.tsx` imports fonts and `src/styles/index.css`, renders `<html lang="en" data-theme="light" suppressHydrationWarning>` with the theme `<script>` from `index.html` verbatim, title and meta from `index.html`, and `<Providers>`.
- [ ] Step 4: `vitest.config.ts` with the React plugin, alias `@` → `src`, jsdom, setup file, include `src/**/*.test.{ts,tsx}`.
- [ ] Step 5: Replace every `import.meta.env.*` with `env.*` from `src/lib/env.ts`.
- [ ] Step 6: `npm i`; `npm run typecheck -w @fms/admin` passes once Task A2/A3 land (verified at end of A3).

### Task A2: Router shim and import swap

**Files:**
- Create: `apps/admin/src/lib/router.tsx`, `apps/admin/src/lib/router.test.tsx`
- Modify: the 34 files importing `react-router-dom` (import line → `@/lib/router`), `apps/admin/src/test/setup.ts` (mock `next/navigation` for jsdom)

**Interfaces:**
- Produces from `@/lib/router`: `Link` (`to`, `replace?`, `state?` ignored, rest → anchor props), `NavLink` (`to`, `end?`, `className` as string or `({isActive}) => string`), `Navigate({to, replace?})`, `useNavigate(): (to: string | number, opts?: {replace?: boolean}) => void` (`-1` → back), `useParams<T>()`, `useLocation(): {pathname, search, state: null}`, `useSearchParams(): [URLSearchParams, (next: URLSearchParams | Record<string,string>) => void]`.

- [ ] Step 1: Test: `NavLink` sets `aria-current="page"` and active class when pathname matches (`end` exact); `useNavigate()(-1)` calls `router.back`; `useSearchParams` setter calls `router.replace` with `?a=1`.
- [ ] Step 2: Implement on `next/link` and `next/navigation`. `Navigate` calls `router.replace/push` in an effect and renders null.
- [ ] Step 3: Swap imports; where code reads `location.state.from`, read `?next=` instead (`LoginPage`, guards).
- [ ] Step 4: `npm test -w @fms/admin` passes.

### Task A3: App Router pages, guards and shell

**Files:**
- Create: `apps/admin/app/(auth)/…` (`login`, `login/verify`, `login/recovery`, `forgot-password`, `reset-password`), `apps/admin/app/site/[projectId]/page.tsx`, `apps/admin/app/(app)/layout.tsx`, one `page.tsx` per route in today's `App.tsx` under `app/(app)/`, `apps/admin/app/(app)/[...rest]/page.tsx` (placeholder), `apps/admin/app/not-found.tsx`, `apps/admin/src/lib/staticParams.ts`
- Modify: `apps/admin/src/components/shell/AppShell.tsx` (`children` instead of `<Outlet/>`), `guards.tsx` (redirect `/login?next=…`)
- Delete: `apps/admin/src/App.tsx`

**Interfaces:**
- Consumes: `@/lib/router`, `<Providers>`.
- Produces: `staticParams(kind: 'lead'|'project'|'thread'|'call'|'automation'|'business'|'site')` returning `{id}`/`{projectId}`/`{threadId}` lists from mock data, used by each dynamic page's `generateStaticParams` only when `NEXT_PUBLIC_EXPORT=1` (otherwise returns `[]`).

- [ ] Step 1: `(app)/layout.tsx` (client): `<RequireAuth><AppShell>{children}</AppShell></RequireAuth>`. Business pages wrap in `RequireBusiness`, admin pages in `RequireRole roles={['super_admin']}`, as `App.tsx` does today.
- [ ] Step 2: Pages render with `dynamic(() => import(...), { ssr: false, loading: Skeleton })` so browser-only stores never run on the server and code is split per route as today.
- [ ] Step 3: `npm run typecheck && npm run lint && npm run build && npm test` all pass.

### Task A4: API inside Next.js, Vercel build, visual check

**Files:**
- Create: `apps/admin/app/api/v1/[...route]/route.ts`, `apps/admin/vercel.json` (region `bom1`)
- Modify: `apps/admin/scripts/visual-check.mjs` (serve with `next start`), `.github/workflows/ci.yml` (secret scan over `.next/static`), `apps/api/package.json` (exports `./app`)
- Delete: `scripts/build-vercel.mjs`, `apps/api/src/vercel.ts`

**Interfaces:**
- Produces: `GET|POST|PATCH|DELETE /api/v1/*` served by `createApp().fetch(request, serverEnv)` where `serverEnv = { SUPABASE_URL, SUPABASE_ANON_KEY, API_ALLOWED_ORIGINS }` from `process.env`. `runtime = 'nodejs'`, `preferredRegion = 'bom1'`.

- [ ] Step 1: Route handler forwards the request unchanged to Hono (PR B adds cookie → Bearer).
- [ ] Step 2: Run API in dev: `curl /api/v1/health` (or `/api/v1/leads` → 401 envelope).
- [ ] Step 3: Visual check script runs against `next start`; run it in demo mode; compare key screenshots at 1440 and 390 with `main`'s.
- [ ] Step 4: Docs: README stack/run, `docs/backend/README.md` env table and Vercel section, `DESIGN_DECISIONS.md` new row (D-next: Next.js App Router, replaces D23 hash build with static export), `docs/deploy/nextjs-switch-over.md` (Vercel steps for both projects).
- [ ] Step 5: Full checks, push, open PR A.

## PR B — branch `claude/project-thread-tbfh22-plan2` (from PR A)

### Task B1: Database — two-step enforcement and recovery codes

**Files:**
- Create: `supabase/migrations/20261212000400_mfa.sql`, `supabase/tests/mfa.test.sql`
- Modify: `supabase/config.jsonc` (`totp.enroll_enabled/verify_enabled: true`; Mailpit stays excluded by `db:start` → remove `mailpit` from `-x` in root `package.json`)

**Interfaces:**
- Produces: `private.mfa_satisfied() returns boolean`; restrictive policy `<table>_mfa` (`as restrictive for all to authenticated using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()))`) on `businesses, profiles, projects, leads, timeline_events, lead_tasks, audit_events`; `api_session()` gains columns `aal text, mfa_required boolean, mfa_satisfied boolean` (drop + recreate); every existing `security definer` public function (`find_duplicate_lead, claim_lead, reveal_lead_phone, add_lead_note, add_lead_task, toggle_lead_task`) raises `insufficient_privilege` `'MFA_REQUIRED'` when not satisfied (via `private.visible_lead` / a guard call at the top); table `public.recovery_codes(id, user_id, code_hash, used_at, created_at)` with RLS, no grants; `public.generate_recovery_codes() returns setof text` (requires `aal2`); `public.redeem_recovery_code(p_code text) returns boolean`.
- Rule: `mfa_satisfied = aal = 'aal2' OR (role not in ('super_admin','business_admin') AND no verified factor in auth.mfa_factors for auth.uid())`.

- [ ] Step 1: pgTAP tests (set `request.jwt.claims` with `aal`): admin `aal1` sees 0 leads, 0 projects and `claim_lead` throws; admin `aal2` sees their business's leads; executive `aal1` without factor sees own leads; executive `aal1` with a verified factor sees 0; `api_session()` returns `mfa_satisfied=false` for admin `aal1`; `generate_recovery_codes()` at `aal1` throws, at `aal2` returns 10 distinct codes and stores 10 hashes; redeem a valid code → true and the user's factors are gone, other users' factors remain; same code again → false; another user's code → false; plan-1 cross-business tests still pass.
- [ ] Step 2: `npm run db:reset && npm run test:db` → FAIL on new tests.
- [ ] Step 3: Write the migration (header comment: what + rollback). Codes: `encode(extensions.gen_random_bytes(10),'hex')` formatted `xxxxx-xxxxx`, hashed with `encode(extensions.digest(code,'sha256'),'hex')`. Redeem: lowercase, strip spaces and dashes, `update … set used_at=now() where user_id=auth.uid() and used_at is null and code_hash=… returning`, then `delete from auth.mfa_factors where user_id=auth.uid()`, audit row `kind='recovery_code_used'`.
- [ ] Step 4: Existing plan-1 tests set `aal2` for admins where needed so they keep proving the same thing.
- [ ] Step 5: `npm run db:reset && npm run test:db` → PASS. Commit.

### Task B2: API — cookie sessions, MFA gate, recovery and lookups

**Files:**
- Modify: `apps/api/src/auth/authenticate.ts`, `apps/api/src/routes.ts`, `apps/admin/app/api/v1/[...route]/route.ts`
- Create: `apps/api/src/me/controller.ts`, `apps/api/src/lookups/controller.ts`, `apps/api/src/auth/recovery.ts`, `apps/admin/src/server/supabase.ts`, `apps/admin/src/server/csrf.ts` (+ `csrf.test.ts`), `apps/api/test/int/mfa.int.test.ts`

**Interfaces:**
- Produces: `Caller` gains `aal: 'aal1'|'aal2'`, `mfaRequired: boolean`, `mfaSatisfied: boolean`. `authenticate` throws 403 `MFA_REQUIRED` "Finish two-step verification to continue." unless path is `/api/v1/me` or starts with `/api/v1/auth/`. `GET /me` → `{ userId, businessId, role, name, email, aal, mfaRequired, mfaSatisfied, hasFactor }`. `POST /auth/recovery-codes` → `{ codes: string[] }`. `POST /auth/recovery-codes/redeem {code}` → `{ ok: true }` or 400 `INVALID_CODE` "That code didn’t work. Check it and try again.", rate-limited 5/15 min per user. `GET /projects` → `{id,name}[]`, `GET /team` → `{id,name,role,status}[]` (caller's business; Super Admin → `[]`).
- `apps/admin/src/server/supabase.ts`: `serverSupabase(): Promise<SupabaseClient>` via `createServerClient` + `cookies()` with cookie options from Global Constraints.
- `apps/admin/src/server/csrf.ts`: `isSameOrigin(req: Request, allowed: string[]): boolean`.

- [ ] Step 1: `csrf.test.ts`: GET always allowed; POST with `Origin` not in list → false; POST with matching `Origin` → true; POST with no `Origin` and no `Sec-Fetch-Site: same-origin` → false.
- [ ] Step 2: Route handler: if no `Authorization` header, get session from cookies (refreshing), set `Authorization: Bearer <access_token>`; for non-GET cookie requests require `isSameOrigin` else 403 `FORBIDDEN_ORIGIN`.
- [ ] Step 3: Int tests: admin `aal1` token → `/leads` 403 `MFA_REQUIRED`, `/me` 200 with `mfaSatisfied:false`; admin enrolled+verified (TOTP via `otpauth`-style HMAC computed in test from the enroll secret) → `/leads` 200; `/projects` and `/team` only return own business; recovery generate + redeem round trip; password reset request returns 200 for unknown email.
- [ ] Step 4: Implement; `npm run test:int -w @fms/api` passes. Commit.

### Task B3: Sign-in lifecycle on screens

**Files:**
- Create: `apps/admin/src/server/auth-actions.ts` (`'use server'`), `apps/admin/proxy.ts`, `apps/admin/app/auth/callback/route.ts`, `apps/admin/src/pages/auth/EnrollMfa.tsx`, `apps/admin/src/pages/auth/RecoveryCodes.tsx`, `apps/admin/src/data/api/auth.test.ts`, `apps/admin/src/data/session.test.ts`
- Modify: `apps/admin/src/data/api/auth.ts`, `apps/admin/src/data/repositories.ts` (`AuthRepository` gains `signOut(): Promise<void>`, `restore(): Promise<Session | null>`, `enrollMfa(): Promise<{qr: string; secret: string; factorId: string}>`, `confirmEnrollment(factorId: string, code: string): Promise<{session: Session; recoveryCodes: string[]}>`; mock implements all), `apps/admin/src/pages/auth/*.tsx`, `apps/admin/src/store/session.ts` (`signOut` also clears query cache via a registered `onSignOut` callback), `apps/admin/src/components/shell/guards.tsx`, `Topbar.tsx` (sign out calls repository), `apps/admin/src/data/api/client.ts` (401 → `sessionEnded()`, 403 suspended → sign out with message, 403 `MFA_REQUIRED` → `/login/verify`)

**Interfaces:**
- Server actions: `signInAction({email,password}) → {ok:true; next:'verify'|'enroll'|'home'} | {ok:false; message; field?}`, `signOutAction()`, `verifyMfaAction(code)`, `startEnrollAction()`, `confirmEnrollAction(factorId, code)`, `requestResetAction(email)`, `updatePasswordAction(password)`.
- `SignInResult` (existing type) gains `{ kind: 'enroll_mfa' }`.

- [ ] Step 1: Tests (mock `fetch`/actions): success → session set; wrong password message; unconfirmed message; suspended message; `restore()` with valid `/me` returns session, with 401 returns null; API 401 → store cleared and redirect `/login?expired=1`; `signOut` calls `signOutAction` and leaves `queryClient.getQueryCache().getAll()` empty; guard redirects to `/login?next=/leads` without session.
- [ ] Step 2: `proxy.ts` (api mode only): refresh session cookies; unauthenticated request for a protected path → redirect `/login?next=`; matcher excludes `/_next`, `/api`, static files, `/login*`, `/forgot-password`, `/reset-password`, `/auth/*`, `/site/*`.
- [ ] Step 3: Screens: verify page handles enroll (QR `<img src={qr}>` data URL from Supabase, secret text with copy button, 6-digit input), then recovery codes (copy, download `.txt`, "We won’t show these again", confirm checkbox before continuing); recovery mode posts to redeem then goes to enroll; login shows `?expired=1` and `?confirmed=1` notices; reset page only enabled after callback session.
- [ ] Step 4: Demo mode: mock repository unchanged behaviour (`demo1234` / `246810`).
- [ ] Step 5: `npm test -w @fms/admin` passes. Commit.

### Task B4: Demo/real-data separation

**Files:**
- Create: `apps/admin/src/data/api/index.ts` (`createApiRepositories(api): Repositories`), `apps/admin/src/data/api/notConnected.ts`, `apps/admin/src/components/domain/NotConnected.tsx`, `apps/admin/src/data/api/separation.test.ts`, `apps/admin/src/data/connected.ts`
- Modify: `apps/admin/src/data/repositories.ts` (export `repositories = env.data === 'api' ? createApiRepositories(...) : createMockRepositories()`; remove the patch block), `(app)` pages for unconnected areas, `Home.tsx`, `Customer360Page.tsx`, action buttons that message/call/publish

**Interfaces:**
- `class NotConnectedError extends RepositoryError { area: string; plan: string }`.
- `notConnected<T extends object>(area: string, plan: string): T` — a Proxy whose every method rejects with `NotConnectedError`.
- `CONNECTED: Record<keyof Repositories, boolean>` and `isConnected(area: keyof Repositories): boolean` (always true in demo).
- `<NotConnected area="Inbox" plan="phase 3" />` renders the existing empty-state component with "Not connected yet" title and "This arrives in {plan}." text.

- [ ] Step 1: `separation.test.ts`: every key of `createApiRepositories` except `auth, leads, lookups` rejects with `NotConnectedError`; the module graph of `data/api/index.ts` contains no `data/mock` import (static check by reading imports recursively).
- [ ] Step 2: Implement; unconnected route pages render `<NotConnected>` when `!isConnected(area)`; Home and Customer 360 swap only the unconnected panels; buttons get `disabled` + `title="Not connected yet"`.
- [ ] Step 3: Business switch (`enterBusiness`) clears query cache; test it.
- [ ] Step 4: Tests pass. Commit.

### Task B5: Lead form lookups

**Files:**
- Modify: `apps/admin/src/data/repositories.ts` (new `LookupRepository { projects(): Promise<{id: ID; name: string}[]>; team(): Promise<{id: ID; name: string; role: Role}[]> }`, mock built from existing mock projects/executives), `LeadFormSheet.tsx`, lead list/filters, `Customer360Page.tsx` (owner/project names from lookups; "Show number" → `leads.revealPhone(id)` in api mode)
- Create: `apps/admin/src/data/api/lookups.ts` (+ test)

- [ ] Step 1: Test: api lookups call `/projects` and `/team`; lead form in api mode lists only lookup results.
- [ ] Step 2: Implement; tests pass. Commit.

### Task B6: Documents

**Files:**
- Create: `docs/architecture/2026-12-12-architecture-review.md`, `docs/STATUS.md`, `docs/deploy/plan2-switch-over.md`
- Modify: `README.md`, `AGENTS.md` (§0.1 phase/stack/data lines only), `docs/backend/README.md`, `docs/design/DESIGN_PROGRESS.md` (append backend status section)

- [ ] Step 1: Write per spec §6.6–6.7. Commit.

### Task B7: Verification and PR

- [ ] Step 1: `npm run typecheck && npm run lint && npm run build && npm test && npm run test:db && npm run test:int -w @fms/api` — all pass, record counts.
- [ ] Step 2: Browser (Playwright, 1440 and 390): demo sign-in + MFA + leads; api mode: admin sign-in → enroll → codes → leads; executive sign-in; sign-out → back button shows login; refresh keeps session; unconnected screen shows "Not connected yet".
- [ ] Step 3: Push, open PR B into `main` with the completion report.
