# Design system: overview (Sprint 2)

Direction D, "Simplified", is approved. It now exists as working code, and **the code app is the source of truth**. The Sprint 1 canvas boards stay as historical concepts.

## Where things live
| Layer | Path |
|---|---|
| Tokens | `packages/design-tokens/` (`tokens.css`, `tokens.ts`) |
| Tailwind mapping | `apps/admin/src/styles/index.css` |
| UI primitives (shadcn-style: Radix + cva) | `apps/admin/src/components/ui/` |
| App shell (sidebar, hamburger, top bar, ⌘K) | `apps/admin/src/components/shell/` |
| Domain components (status pills, pipeline, live-call parts) | `apps/admin/src/components/domain/` |
| Data contracts, mock data, repositories | `apps/admin/src/data/` |
| Living reference | `/design-system` route in the admin app |
| Visual and accessibility QA | `apps/admin/scripts/visual-check.mjs` → `docs/design/design-preview/sprint-2/` |

## Principles
1. **One question per screen.** Home answers "what needs me today?". Analytics live in Reports.
2. **Plain language.** Stage labels are New → Booked. The formal brief names appear as tooltips and in docs.
3. **Status never by colour alone.** Every pill has a glyph and text.
4. **AI is always blue and always labelled.** The accent (green) means "you"; blue means "the AI".
5. **Simulated means labelled.** Demo data and simulated integrations carry a visible badge, and toasts confirm that nothing real was sent.
6. **Mobile is a first-class layout, not a squeeze.** Tables become cards, tasks move above the overview, and a bottom tab bar holds the four daily destinations.
7. **Data access is behind repositories.** Pages call `repositories.*` (async, with simulated latency). API adapters replace the mock implementation later without UI changes.

## Stack
React 19 · TypeScript 5.9 (strict) · Vite 8 · Tailwind CSS v4 · Radix UI primitives (shadcn pattern) · TanStack Query (server state) · TanStack Table · react-hook-form + zod (forms and validation) · Zustand (UI and session state) · React Router 7 · Recharts · Lucide icons · Vitest + Testing Library · Playwright + axe-core.

## Running it
```bash
npm install
npm run dev            # http://127.0.0.1:5173 — sign in with a demo account shown on the login screen
npm run typecheck && npm run lint && npm run test && npm run build
npm run test:visual    # builds, then screenshots, shell behaviour, end-to-end flows and axe
npm run build:preview -w @fms/admin   # static export of the demo for static hosting (PREVIEW_BASE_PATH=/sub/path for a sub-path)
```

## Notes
- The shadcn CLI couldn't reach its registry from this environment, so components were hand-written in the shadcn pattern: Radix primitive, `cva` variants, `cn()` merge, and code owned in-repo. This matches how shadcn components are meant to be owned.
- Recharts/ECharts are not added yet. The Home pipeline is a token-driven bar list that is readable at 360 px. Charts arrive with Analytics (Sprint 7).
