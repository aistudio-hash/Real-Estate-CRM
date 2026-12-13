# Design: move the admin app to Next.js, then real sign-in (Backend phase 1, plan 2)

- **Date:** 12 December 2026
- **Status:** Draft for the owner's review
- **Builds on:** `2026-12-12-backend-design.md` (the backend map) and plan 1 (`plans/2026-12-12-backend-phase1-foundation.md`, merged in PR #6)

## 1. Intent and why

The owner wants the FMS on a production-grade stack and wants real sign-in that a business can rely on: staying signed in safely,
signing out for real, resetting a password, two-step verification for admins that cannot be bypassed, and suspended people locked out.
The owner also wants the app to be honest: in real-data mode a screen either shows real records or says "Not connected yet", never demo
records mixed with real ones.

The owner chose (this conversation, 12 Dec):

1. **Next.js first, then plan 2.** The admin app moves to Next.js before the sign-in work, so the session code is written once, in its
   final form. This replaces approach C's rejection in the backend design (section 4) for the admin app.
2. **Page-by-page port on the App Router.** Each screen gets its own Next.js page that reuses today's components; no redesign.

Success: the demo looks and behaves exactly as today; in real-data mode a person signs in, an admin must pass an authenticator-app check,
the session survives a refresh and expires safely, sign-out ends the real session, and nothing on screen pretends to be real when it is not.

## 2. Goals, non-goals, anti-goals

**Goals**
- Two pull requests into `main`, each reviewed separately:
  - **PR A, the move:** the admin app runs on Next.js 16 (App Router) with every screen, the demo, the checks and the Vercel build working.
    No visible change.
  - **PR B, plan 2:** the full sign-in lifecycle, TOTP two-step verification enforced in the database, recovery codes, demo/real-data
    separation, read-only project and team lookups for the lead form, the architecture notes, and corrected docs.
- Every rule enforced on the server and in the database, not only on screen.

**Non-goals**
- Rewriting screens to load data on the server (server components fetching data). Pages stay client components for now.
- Project and team management (plan 4), invites and e-mail sending (needs an e-mail provider), "act on behalf" (plan 3).
- Applying the customer/opportunity data migration, changing the follow-up cycle, building the website engine, moving hosting.

**Anti-goals: it fails, even if it "works", if**
- any approved screen looks or behaves differently in the demo;
- a Super Admin or Business admin can read or change business data with only a password, through the app, the API or the database directly;
- a recovery code yields access without a working authenticator;
- a real-data screen shows a demo project, team member, call, message or chart as if it were real;
- signing out leaves a usable session behind, or one person's cached data is shown to the next.

## 3. Constraints

- Keep React 19, TypeScript, Tailwind v4 with the `--fms-*` tokens, Radix components, TanStack Query and Table, react-hook-form + zod,
  Zustand, Recharts, Vitest, Hono, Supabase, npm workspaces. Next.js replaces Vite and React Router only.
- No paid infrastructure. TOTP two-step verification is included in Supabase's free tier.
- No secret in browser code or `NEXT_PUBLIC_` variables; the service key is not used anywhere in this work.
- `AGENTS.md` rules: branch per task, PR into `main`, owner merges, no real messages or calls from tests, nothing destructive against the
  hosted database.

## 4. Approaches

**The move (owner picked 1):**

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| 1. Page-by-page port on the App Router | One Next.js page per screen, reusing components; server-checked sign-in before a page loads; ~35 files get link edits | **Chosen** |
| 2. Wrap the existing app in one Next.js page | Smallest change, but no server-side protection: Next.js in name only | Rejected |
| 3. Rewrite to server-rendered data loading | Most "Next.js", but weeks of work and risks changing approved screens | Rejected |

**Where the session lives (builder's call, owner can overrule):**

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| a. Session in `httpOnly` cookies, all sign-in steps run on the server (Server Actions), the API reads the cookie on the same site | Page scripts can never read the token, so an injected script can't steal it; needs a CSRF check on API writes | **Chosen** |
| b. `@supabase/ssr` default cookies readable by the browser, browser calls Supabase directly | Simplest; the token is readable by any script on the page | Rejected |
| c. Keep `sessionStorage` (today) | No server-side route protection; sign-in lost per tab | Rejected |

**Recovery codes (builder's call, reviewed here as the plan requires):**

| Approach | Trade-off | Verdict |
| --- | --- | --- |
| i. A code only removes the lost authenticator; the person must then set up a new one before seeing any data | Never grants the higher check level by itself; needs a small database function | **Chosen** |
| ii. A code counts as the second step and grants full access | Supabase can't issue that level for a custom code without forging tokens | Rejected: would bypass the required level |
| iii. No codes; an admin resets the person's authenticator | Simple, but a locked-out Business admin depends on someone else | Kept as the fallback for lost codes (plan 3, with user management) |

## 5. PR A: the move to Next.js

- `apps/admin` becomes a Next.js 16 app (App Router, Turbopack). `app/` holds one thin `page.tsx` per route in `App.tsx` today, each
  rendering the existing page component (`'use client'`). The `(app)` route group wraps the shell (`AppShell`) and the guards; `site/[projectId]`
  stays outside it (public). Unknown paths keep today's behaviour (placeholder inside the shell, `/login` outside).
- React Router is removed. A small module `src/lib/router.ts` gives the few things screens use (`Link`, `NavLink`, `useNavigate`,
  `useParams`, `useLocation`, `useSearchParams`, `Navigate`) on top of `next/link` and `next/navigation`, so screens change their import
  line and little else. `Navigate`'s "remember where I was going" moves to a `?next=` parameter.
- Browser-only code (theme from `document`, `sessionStorage` stores) runs only in the browser; the root layout sets the theme before paint as
  `index.html` does today, so there is no flash.
- Fonts, global CSS and Tailwind move to the root layout unchanged (`@tailwindcss/postcss` replaces the Vite plugin).
- Environment variables: `VITE_DATA`, `VITE_API_URL`, `VITE_SUPABASE_*` become `NEXT_PUBLIC_DATA`, `NEXT_PUBLIC_API_URL`,
  `NEXT_PUBLIC_SUPABASE_*`. Default stays the demo.
- **The API inside Next.js:** `app/api/v1/[...route]/route.ts` hands every request to the existing Hono app (`apps/api`), so on Vercel the
  screens and the API are one deployment on one domain. `apps/api` keeps its Cloudflare Worker and plain-Node entry points; nothing about
  hosting changes. `scripts/build-vercel.mjs` is replaced by Vercel's normal Next.js build (region `bom1`).
- Tests: Vitest keeps running the unit tests (with the React plugin, outside Next); the visual check runs against `next start`. The
  hash-routed preview build (decision D23) is replaced by a static export of the demo (`output: 'export'`, demo mode only), with a
  build-time `basePath` for sub-path hosting and every demo id's page generated at build time (`generateStaticParams` over the mock data),
  so deep links and refreshes keep working. *(Builder's call.)*
- **Switch-over (owner's step, not automatic):** both Vercel projects (the live app and `real-estate-fms-demo`) need their build switched
  to Next.js and their `VITE_*` variables renamed. PR A carries a short step-by-step guide; merge PR A and switch settings together.
- Done when: typecheck, lint, build, unit tests and the visual check pass, and screenshots match today's at 1440 and 390 px.

## 6. PR B: plan 2

### 6.1 Sign-in lifecycle (real-data mode)

| Step | Behaviour |
| --- | --- |
| Sign in | Server Action calls Supabase `signInWithPassword`; session written to `httpOnly`, `Secure`, `SameSite=Lax` cookies. Clear errors: wrong email or password (one message for both), email not confirmed, account suspended, business suspended, too many tries |
| After password | `GET /api/v1/me` returns who the person is, their check level (`aal1`/`aal2`) and whether two-step is required. Required and not enrolled → enrolment screen; enrolled → code screen; otherwise → their home page |
| Route protection | `proxy.ts` (Next.js 16's middleware) refreshes the session on every page request and sends anyone without one to `/login?next=…`. Pages that need two-step send an `aal1` admin to the code or enrolment screen. The API and the database enforce the same rules (6.2) |
| Refresh / restore | Cookies survive a page refresh and a new tab; Supabase refreshes the access token in `proxy.ts` before it expires |
| Session length | **Owner's choice:** everyone stays signed in until they sign out (Supabase's default: the session renews itself). It ends earlier only when the person is suspended, signs out, resets their password, or the session is revoked. No idle or maximum timeout is built |
| Expiry | An expired or revoked session (refresh fails, or the API answers 401) clears local state and lands on `/login?expired=1` with "Your session ended. Please sign in again." |
| Sign out | Server Action calls Supabase `signOut` (ends the session on Supabase's side), deletes the cookies, clears the TanStack Query cache and the Zustand session, goes to `/login` |
| Forgot password | Supabase `resetPasswordForEmail` with a link back to `/auth/callback`; always answers "If that address has an account, we've sent a link", so it never reveals who has an account |
| Reset password | `/auth/callback` exchanges the link's code for a session and sends the person to `/reset-password`; saving calls `updateUser({ password })`, then signs out everywhere else. An admin with two-step must pass the code check first (Supabase requires `aal2` to change the password when a factor exists) |
| Email confirmation | The same `/auth/callback` handles a confirmation link; then "Email confirmed. Please sign in." Public sign-up stays closed |
| Suspended | Already refused on every API request (plan 1). Now also: sign-in shows the suspended message, and any 403 `ACCOUNT_SUSPENDED`/`BUSINESS_SUSPENDED` signs the person out with that message |
| Switching business | A Super Admin entering or leaving a business clears the query cache before the next screen loads. In real-data mode a Super Admin has no business data yet (the API refuses them on business routes until plan 3), so the platform screens show "Not connected yet: plan 3" and the switcher is disabled there; the cache rule is still built and tested, and applies to the demo now. *(Builder's call.)* |
| E-mail delivery | Password-reset and confirmation e-mails are sent by Supabase. Locally they land in the local mail viewer (Mailpit, switched on in `db:start`) and are tested there. In production, Supabase's built-in sender only reaches the project's own team at a few e-mails an hour, so real delivery needs an e-mail sender (SMTP) set up in Supabase: a pending dependency for the owner, not added in this work. *(Builder's call.)* |

The API keeps accepting `Authorization: Bearer` (Cloudflare Worker, tests) and also reads the session cookie when called on the same site.
For cookie-authenticated writes it requires the request's `Origin` to be an allowed origin (CSRF protection).

The demo keeps its own simulated sign-in (`demo1234`, code `246810`) unchanged; `proxy.ts` does nothing in demo mode.

### 6.2 Two-step verification (TOTP)

- **Policy (backend design 5.3, owner-approved):** required for Super Admin and Business admin; optional for others. Builder's rule on
  top: anyone who has set up an authenticator must also pass it, otherwise a stolen password would skip their own protection.
- **Screens:** the existing verify screen gains an enrolment step: a QR code from Supabase `mfa.enroll`, the secret as text for manual
  entry, and a code to confirm. Then the code screen (`mfa.challengeAndVerify`) on every sign-in. Optional users enrol from their profile.
- **Enforced in the database:** a helper `private.mfa_satisfied()` is true when the token's `aal` is `aal2`, or the person's role does not
  require two-step and they have no verified factor. Every business table gets a **restrictive** policy `using ((select private.mfa_satisfied()))`
  so direct database access with an `aal1` token reads and changes nothing. Every `security definer` function that touches business data
  (`api_session` and the lead functions) checks it too, because those skip row policies.
- **Enforced in the API:** `api_session` returns `mfa_satisfied`; `authenticate` answers 403 `MFA_REQUIRED` when it is false, except on
  `/me` and the recovery-code route, which the sign-in screens need.
- Supabase local config turns TOTP enrolment and verification on.
- **Existing live admins are not locked out:** after the database change goes live, an admin without an authenticator who signs in is sent
  straight to enrolment (allowed at `aal1`) and reaches data once it is set up. The live database change and dashboard settings (TOTP on,
  `/auth/callback` in the allowed redirect URLs, site URL) are applied by the owner, or with the owner's yes, from a guide in PR B.
  *(Builder's call.)*

### 6.3 Recovery codes

- **Generate:** after enrolment, and only at `aal2`, `POST /api/v1/auth/recovery-codes` calls a database function that creates 10 random
  codes (≥ 80 bits each), stores only their SHA-256 hashes in `recovery_codes`, replaces any earlier set, writes an audit event, and returns
  the codes once. The screen shows them with copy and download buttons and "We won't show these again".
- **Use:** on the code screen, "Use a recovery code". At `aal1`, `POST /api/v1/auth/recovery-codes/redeem` calls a database function that,
  in one transaction, marks one matching unused code as used and removes that person's TOTP factors, and writes an audit event. It
  never raises the session to `aal2`: the person is sent straight to enrolment and sees no data until a new authenticator is set up.
- **Limits:** redemption is rate-limited per user and per IP; wrong codes are audited; used codes can't be reused. Codes are never logged.
- **Security note for review:** the redeem function deletes rows in Supabase's `auth.mfa_factors` table from a `security definer` function.
  That avoids putting the service key in the API, but it depends on Supabase's internal table; a pgTAP test guards it, and the fallback is
  calling Supabase's admin API with the service key from a server-only setting.
- **No e-mail notice yet** ("a recovery code was used") because there is no e-mail provider; it is listed as a pending dependency.

### 6.4 Demo and real-data separation

- `NEXT_PUBLIC_DATA=mock` keeps the whole demo exactly as today.
- In real-data mode the repositories are built from scratch, not by patching the demo set: connected areas (sign-in, leads, the two
  lookups below) use the API; every other repository is a "not connected" stub that throws `NotConnectedError(area, plan)`. No demo
  record can reach a real-data screen.
- Screens for areas that aren't connected (inbox, AI calling, automations, follow-ups, sources, site visits, reports, system health,
  websites, Super Admin platform screens, settings) show one shared empty state: "Not connected yet. This arrives in plan N." Navigation
  and layout stay as approved.
- Mixed screens: Home shows the real lead counts it can and "Not connected yet" cards for analytics; Customer 360 shows real details,
  notes, tasks and history, and "Not connected yet" for messages, calls and visits; buttons that would message, call or publish are
  disabled with that reason as their label.
- Query cache cleared on sign-out and on business switch (6.1). A unit test builds the real-data repositories and proves no
  demo module is used.

### 6.5 Lead form lookups

The minimum read-only part, which fits cleanly: `GET /api/v1/projects` (id, name) and `GET /api/v1/team` (id, name, role, active)
for the caller's business, read under existing row policies (`projects_read`, `profiles_read`). The lead form, filters, lead list and
Customer 360 use them, so real leads can be created and show the right project and owner. Customer 360's "show number" uses the existing
`POST /leads/:id/phone` (audited). Creating and editing projects and people stays in plan 4.

### 6.6 Documents only (no code)

`docs/architecture/2026-12-12-architecture-review.md`:
- **Customers and opportunities:** today a lead holds the customer's details. Proposal: `customers` (one per business and E.164 phone),
  `opportunities` (customer × project, carrying stage and owner), `acquisition_events` (each enquiry and its source). Migration: create a
  customer per distinct phone per business, turn each lead into an opportunity, keep the `leads` id as the opportunity id so links and
  history survive, merge only on exact phone match, and flag near-matches for a person to review. Expand-then-contract, with rollback.
- **Follow-up schedule:** document both (original FMS: Days 1, 3, 5, 7, 10 AI call, 15, 21; current approved cycle: Days 1, 3, 7, 15, 21
  across Awareness, Conversation, Conversion). Propose cycle templates stored per business (steps with day, channel, stage), today's cycle
  as the default; switching needs the owner's yes.
- **Websites:** the n8n generation workflow posts content to a signed webhook; the FMS stores it as a site version; a Next.js public route
  renders it, with React Three Fiber replacing the CSS 3D view later.
- **Deployment:** today Vercel (screens and API) plus a Cloudflare Worker entry; where cron, webhooks, background jobs and publishing would
  run on each, with no change made.

### 6.7 Documentation

`README.md` and `AGENTS.md` describe the real state (hybrid prototype with a real backend for sign-in and leads, Next.js). A new
`docs/STATUS.md` lists completed, partially connected and simulated features, known issues, pending dependencies, the current plan and
the next milestone. `docs/backend/README.md` gets the new variables and auth set-up. Design history stays untouched.

### 6.8 Tests

Unit: sign-in success, wrong password, unconfirmed email, suspended user, session restore, expiry → login, sign-out clears cache, route
guard redirects, real-data repositories use no demo data. pgTAP: an `aal1` admin reads and writes nothing, an `aal2` admin can, an
executive without a factor can, an executive with a factor at `aal1` cannot; recovery redeem never raises the level, a code works once;
cross-business isolation still holds. API integration: `MFA_REQUIRED` on data routes for an `aal1` admin, password reset, lookups scoped to
the business. Browser: demo mode and real-data mode at 1440 and 390 px. All six required commands run, results reported as seen.

## 7. Left to the builder

File layout inside `app/`, the router shim's exact shape, wording of messages (plain English, matching today's), code length and format
of recovery codes, rate-limit numbers (plan 1's as a start), which "Not connected yet" card each mixed screen shows.

## 8. Decisions for the owner later (not blocking)

The customer/opportunity migration, any change to the follow-up schedule, the website engine, and any hosting change, each after reading
the architecture review.
