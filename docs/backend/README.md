# Backend: run and test it locally

The design is `docs/superpowers/specs/2026-12-12-backend-design.md`; build plans are in `docs/superpowers/plans/`.

| Part | Where | What it is |
| --- | --- | --- |
| API | `apps/api` | Hono, served by the Next.js app under `/api/v1` (and still runnable as a Cloudflare Worker): routes → controllers → services (rules, zod) → repositories (database calls as the caller) |
| Database | `supabase/` | Migrations, local demo seed, pgTAP permission tests |
| Shared rules | `packages/shared` | Types, zod schemas and pure rules used by both the screens and the API |
| Screens | `apps/admin` | Next.js 16 (App Router). `NEXT_PUBLIC_DATA=api` is real data for the areas listed as complete in `docs/STATUS.md` (one list in `src/data/connected.ts`); every other area says "not connected yet" and never shows demo records. Anything else is the demo |

## Prerequisites

Node 22 and Docker (running). Everything else comes from `npm ci`.

## Run it

```bash
npm ci
npm run db:start        # local Supabase in Docker (database, sign-in, API gateway)
npm run db:reset        # apply every migration and load the demo seed
npx supabase status     # prints the local URL and keys
```

Then:

```bash
cp apps/admin/.env.example apps/admin/.env.local      # paste ANON_KEY from `supabase status` (twice)
npm run dev                                           # screens and API on http://127.0.0.1:5173 (API under /api/v1)
```

The API can still run on its own as a Cloudflare Worker (`cp apps/api/.dev.vars.example apps/api/.dev.vars`, then
`npm run dev -w @fms/api` on http://localhost:8787); the API integration tests use that copy.

Sign-in e-mails (password reset, confirmation) land in the local mail catcher at http://127.0.0.1:54324; nothing is sent
outside your machine.

Demo accounts (local stack only), all with the password `demo-pass-2026`: `super@demo.local`, `admin.a@demo.local`,
`manager.a@demo.local`, `exec1.a@demo.local`, `exec2.a@demo.local` (business A) and `exec.b@demo.local` (business B).

Business admins and the Super Admin must turn on two-step verification (an authenticator app) at first sign-in; the
screen shows a QR code and then 10 one-time recovery codes. Executives and managers may turn it on but don't have to.

## How sign-in works

- The browser never holds the sign-in token. Sign-in, sign-out, two-step verification and password changes are Next.js
  server actions; the session lives in httpOnly cookies, refreshed by `apps/admin/proxy.ts` on each page request.
- Screens call `/api/v1/...` on the same site. The route handler checks the request comes from this site (`Origin`), turns the
  cookie into a `Bearer` token and hands the request to the Hono API, which checks it exactly as before.
- Sign-out ends the session on the server (Supabase `signOut`), clears the cookies and empties every cached screen.
- Two-step verification is enforced by the database, not the screens: for a business admin or Super Admin, every table policy
  requires a verified session (`aal2`), and the API answers `403 MFA_REQUIRED` before that.
- A recovery code removes the lost authenticator and signs in at the lower level, which can only re-enrol: it never reaches data.
  Codes are stored as SHA-256 hashes, each works once, and 5 wrong tries in 15 minutes lock redemption for a while.
- Password reset links come back to `/auth/callback` in the same browser; an admin with an authenticator is asked for its code
  before the new password is saved, and every other session of that person is ended.

The Super Admin (`super@demo.local`) also sets up an authenticator. Inside a business they only read, until they choose
"Act on behalf" with a reason: then, for one hour, the database treats them as that business's admin, and every change
carries their own name.

## Environment variables

| Where | Variable | Local value |
| --- | --- | --- |
| Screens (browser) | `NEXT_PUBLIC_DATA` | `api` (or leave unset for the demo) |
| Screens (browser) | `NEXT_PUBLIC_API_URL` | `/api/v1` (the default) |
| Screens (browser) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `http://127.0.0.1:54321`, `ANON_KEY` from `supabase status` |
| API (server only) | `SUPABASE_URL`, `SUPABASE_ANON_KEY` | as above |
| API (server only) | `API_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` (add `:4173` for `npm start`) |

The anon key is public by design. **The service key never goes in browser code, in a `NEXT_PUBLIC_` variable, or in the path of a
user's request.** Integration tests use it only to set up and clean up, and refuse to run against anything but a local stack.

## Tests

| Command | What it proves |
| --- | --- |
| `npm test` | Unit tests of every workspace (rules, schemas, API skeleton, screen adapters) |
| `npm run test:db` | pgTAP: each role of two businesses can read and change only what it should, and admins without two-step verification can read nothing |
| `npm run test:int -w @fms/api` | The API against the local stack: sign-in, suspension, two-step verification, recovery codes, lookups, leads, duplicates, claiming races |

CI (`.github/workflows/ci.yml`) runs all three on every push and pull request.

## Adding a database change

1. `npx supabase migration new <what_it_does>` creates `supabase/migrations/<timestamp>_<what_it_does>.sql`.
2. Start the file with a comment: what it does and how to roll it back. Every business table gets `business_id`, row level
   security, an index on each foreign key, and policies that wrap helper calls in `(select …)` so they run once per query.
3. Add or extend a pgTAP test in `supabase/tests/` that proves who can and cannot read and change the new data.
4. `npm run db:reset && npm run test:db`.

Never edit a migration that has been applied to staging or production; add a new one.

## Live app on Vercel (MVP)

The live app is a separate Vercel project from the MD demo (`real-estate-fms-demo`, which keeps the demo data). Both are
now ordinary Next.js projects with the root directory `apps/admin`: Vercel builds the screens and serves the API
(`apps/admin/app/api/v1/[...route]/route.ts`, Node.js in Mumbai, `bom1`) from the same deployment. The live project sets
`NEXT_PUBLIC_DATA=api`; the demo project leaves it unset. How to switch the two projects over from the old Vite build:
`docs/deploy/nextjs-switch-over.md`.

The API reads `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `API_ALLOWED_ORIGINS` from the Vercel project's environment
variables. Never add the service_role key or the database password there.
The first database setup was pasted into the Supabase SQL editor from the three migrations, and it records them in
`supabase_migrations.schema_migrations`, so later changes can go through `supabase db push` as usual.
