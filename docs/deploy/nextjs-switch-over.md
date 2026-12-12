# Switching the Vercel projects to the Next.js build

The admin app moved from Vite to Next.js (pull request "Move the admin app to Next.js"). Vercel does not change a project's
build settings by itself, so after that pull request is merged, change both projects **in the same sitting**, otherwise the next
deploy of each project fails or serves the old build. Nothing here touches the database.

## Both projects (live app and `real-estate-fms-demo`)

In Vercel → the project → **Settings**:

1. **Build and Deployment → Framework Preset:** `Next.js`.
2. **Root Directory:** `apps/admin`, with "Include files outside the root directory" switched **on** (the app uses `packages/` and `apps/api`).
3. **Build Command / Output Directory / Install Command:** leave the defaults (clear any custom value that mentions `vite`,
   `build-vercel.mjs` or `.vercel/output`).
4. **Node.js version:** 22.x.

## Live app only: environment variables

Rename the screen variables (same values):

| Old name | New name |
| --- | --- |
| `VITE_DATA` | `NEXT_PUBLIC_DATA` (value `api`) |
| `VITE_SUPABASE_URL` | `NEXT_PUBLIC_SUPABASE_URL` |
| `VITE_SUPABASE_ANON_KEY` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| `VITE_API_URL` | not needed (defaults to `/api/v1`) |

Keep `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `API_ALLOWED_ORIGINS` as they are. Never add the service_role key.

## Demo project only

No variables are needed: without `NEXT_PUBLIC_DATA` the app runs the demo.

## Check after the first deploy

- Live app: `/api/v1/health` answers `{"success":true,...}` and `/login` shows the sign-in page.
- Demo: sign in with a demo account (password `demo1234`, code `246810`) and open Leads.
- If a deploy fails, Vercel's **Instant Rollback** returns to the previous deployment while the settings are fixed.
