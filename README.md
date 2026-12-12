# Real Estate FMS — Funnel Management System

Client-owned, AI-assisted funnel management for real estate developers. **A finished interactive design (every screen, demo data) with a real backend arriving area by area.** Sign-in, two-step verification and leads are real; everything else runs on demo data in the demo and says "not connected yet" with real data. What is real right now: [`docs/STATUS.md`](docs/STATUS.md).

## See it
- **Run locally**
  ```bash
  npm install && npm run dev
  ```
  Then open http://127.0.0.1:5173 and pick a demo account on the sign-in screen (password `demo1234`, MFA code `246810`).
- **Run with the real backend** (local database in Docker): `docs/backend/README.md`.
- **Screenshots** of every screen at 7 widths in light and dark: `docs/design/design-preview/`.

## Stack
Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Radix UI (shadcn pattern) · TanStack Query & Table · react-hook-form + zod · Zustand · Recharts · Hono API · Supabase · Vitest · Playwright + axe-core.

## Layout
- `apps/admin`: the admin web app (Super Admin and business workspaces), which also serves the API
- `apps/api`: the API (Hono)
- `packages/shared`: types, rules and checks shared by the screens and the API
- `supabase`: database changes, demo seed and permission tests
- `packages/design-tokens`: design tokens (CSS variables + TS)
- `docs/design`: design docs, decisions, QA reports and screenshots
- `docs/backend`, `docs/deploy`, `docs/architecture`: running the backend, going live, open architecture decisions

## Checks
```bash
npm run typecheck && npm run lint && npm run test && npm run build && npm run test:visual
npm run test:db && npm run test:int -w @fms/api     # need the local database (docs/backend/README.md)
```
