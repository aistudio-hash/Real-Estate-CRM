# Real Estate FMS — Funnel Management System

Client-owned, AI-assisted funnel management for real estate developers. **Phase 0: product design and interactive prototype.** All data is fictional, and sign-in, AI calling, WhatsApp and every other integration is simulated.

## See it
- **Run locally**
  ```bash
  npm install && npm run dev
  ```
  Then open http://127.0.0.1:5173 and pick a demo account on the sign-in screen (password `demo1234`, MFA code `246810`).
- **Screenshots** of every screen at 7 widths in light and dark: `docs/design/design-preview/`.

## Stack
Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 · Radix UI (shadcn pattern) · TanStack Query & Table · react-hook-form + zod · Zustand · Recharts · Hono API · Supabase · Vitest · Playwright + axe-core.

## Layout
- `apps/admin`: the admin web app (Super Admin and business workspaces)
- `packages/design-tokens`: design tokens (CSS variables + TS)
- `docs/design`: design docs, decisions, QA reports and screenshots

## Checks
```bash
npm run typecheck && npm run lint && npm run test && npm run build && npm run test:visual
```
