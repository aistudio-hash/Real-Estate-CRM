# Backend: run and test it locally

The design is `docs/superpowers/specs/2026-12-12-backend-design.md`; build plans are in `docs/superpowers/plans/`.

| Part | Where | What it is |
| --- | --- | --- |
| API | `apps/api` | Hono on a Cloudflare Worker: routes → controllers → services (rules, zod) → repositories (database calls as the caller) |
| Database | `supabase/` | Migrations, local demo seed, pgTAP permission tests |
| Shared rules | `packages/shared` | Types, zod schemas and pure rules used by both the screens and the API |
| Screens | `apps/admin` | `VITE_DATA=api` uses the API for sign-in and leads; anything else is the demo |

## Prerequisites

Node 22 and Docker (running). Everything else comes from `npm ci`.

## Run it

```bash
npm ci
npm run db:start        # local Supabase in Docker (database, sign-in, API gateway)
npm run db:reset        # apply every migration and load the demo seed
npx supabase status     # prints the local URL and keys
```

Then, in two terminals:

```bash
cp apps/api/.dev.vars.example apps/api/.dev.vars     # paste ANON_KEY from `supabase status`
npm run dev -w @fms/api                               # API on http://localhost:8787

cp apps/admin/.env.example apps/admin/.env.local      # paste the same ANON_KEY
npm run dev                                           # screens on http://127.0.0.1:5173
```

Demo accounts (local stack only), all with the password `demo-pass-2026`: `super@demo.local`, `admin.a@demo.local`,
`manager.a@demo.local`, `exec1.a@demo.local`, `exec2.a@demo.local` (business A) and `exec.b@demo.local` (business B).

## Environment variables

| App | Variable | Local value |
| --- | --- | --- |
| API | `SUPABASE_URL` | `http://127.0.0.1:54321` |
| API | `SUPABASE_ANON_KEY` | `ANON_KEY` from `supabase status` |
| API | `API_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` |
| Screens | `VITE_DATA` | `api` (or leave unset for the demo) |
| Screens | `VITE_API_URL` | `http://localhost:8787/api/v1` |
| Screens | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | as above |

The anon key is public by design. **The service key never goes in browser code, in a `VITE_` variable, or in the path of a
user's request.** Integration tests use it only to set up and clean up, and refuse to run against anything but a local stack.

## Tests

| Command | What it proves |
| --- | --- |
| `npm test` | Unit tests of every workspace (rules, schemas, API skeleton, screen adapters) |
| `npm run test:db` | pgTAP: each role of two businesses can read and change only what it should |
| `npm run test:int -w @fms/api` | The API against the local stack: sign-in, suspension, leads, duplicates, claiming races |

CI (`.github/workflows/ci.yml`) runs all three on every push and pull request.

## Adding a database change

1. `npx supabase migration new <what_it_does>` creates `supabase/migrations/<timestamp>_<what_it_does>.sql`.
2. Start the file with a comment: what it does and how to roll it back. Every business table gets `business_id`, row level
   security, an index on each foreign key, and policies that wrap helper calls in `(select …)` so they run once per query.
3. Add or extend a pgTAP test in `supabase/tests/` that proves who can and cannot read and change the new data.
4. `npm run db:reset && npm run test:db`.

Never edit a migration that has been applied to staging or production; add a new one.

## Live app on Vercel (MVP)

The live app is a separate Vercel project from the MD demo (`real-estate-fms-demo`, which keeps the demo data).
`scripts/build-vercel.mjs` builds it in Vercel's Build Output format: the admin screens in real-data mode, and the API
(`apps/api/src/vercel.ts`) as one Node.js function in Mumbai (`bom1`) under `/api/v1`.

```bash
VITE_SUPABASE_URL=https://<project>.supabase.co VITE_SUPABASE_ANON_KEY=<anon or publishable key> node scripts/build-vercel.mjs
vercel deploy --prebuilt --prod
```

The function reads `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `API_ALLOWED_ORIGINS` from the Vercel project's
environment variables. Never add the service_role key or the database password there.
The first database setup was pasted into the Supabase SQL editor from the three migrations, and it records them in
`supabase_migrations.schema_migrations`, so later changes can go through `supabase db push` as usual.
