# Rules for AI coding agents (Claude Code, Codex and others)

Every agent working in this repository follows these rules, so that several agents and people can work at the same time
without breaking `main`, without merge conflicts and without losing anyone's work. This is the **canonical** instruction file;
`CLAUDE.md` only points here.

## 0. Start here

### 0.1 The system in a few lines

* **What:** an AI-powered real-estate funnel management system (FMS). The client owns it and is the Super Admin; AMUWA is the
  development partner. Repository: `aistudio-hash/Real-Estate-CRM`.
* **Phase:** the design (Phase 0, eight sprints) is done; backend phase 1 is under way, one plan per pull request. What is real,
  partly real and simulated right now is in `docs/STATUS.md`. Design history is in `docs/design/DESIGN_PROGRESS.md`; every screen
  is listed in `docs/design/SCREEN_INVENTORY.md`.
* **Admin app:** `apps/admin` (`@fms/admin`): Next.js 16 (App Router) + React + TypeScript, Tailwind v4 with the `--fms-*` tokens from
  `packages/design-tokens`, Radix-based components in `src/components/ui`, TanStack Table and Query, react-hook-form + zod, Recharts,
  Zustand. Each route is a small file in `app/` that picks a screen from `src/screens.tsx`; screens live in `src/views/` and use the
  routing helpers in `src/lib/router.tsx`. The Hono API (`apps/api`) is served by the same app under `/api/v1`.
* **Data:** screen → query hook (`src/data/queries.ts`) → repository. `NEXT_PUBLIC_DATA` picks the set: unset or `mock` is the
  demo (`src/data/repositories.ts` over the mock dataset in `src/data/mock/`, INR lakh/crore, BHK, Indian locations); `api` is
  real data (`src/data/api/`, built without the demo set). An area with no backend yet is listed in `src/data/connected.ts` and
  shows "not connected yet" in real-data mode; it must never fall back to demo records.
* **Backend:** Supabase (Postgres with row level security, Auth with two-step verification) and the Hono API in `apps/api`; how to
  run it is in `docs/backend/README.md`. Live AI calling, WhatsApp, SMS and e-mail sending and every paid integration are not built:
  in the demo they are **simulated and labelled as simulated** on screen.

### 0.2 What to read

| Task | Read |
| --- | --- |
| First time here | `README.md`, `docs/design/DESIGN_PROGRESS.md`, `docs/design/INFORMATION_ARCHITECTURE.md` |
| A screen | `docs/design/COMPONENT_LIBRARY.md`, `DESIGN_SYSTEM.md`, `RESPONSIVE_GUIDELINES.md`, `ACCESSIBILITY_GUIDELINES.md` |
| A design choice made earlier | `docs/design/DESIGN_DECISIONS.md` |
| Data, rules, validation | `src/data/types.ts`, `schemas.ts`, `repositories.ts` |

### 0.3 Never

These hold whatever the task says, unless the owner explicitly asks for that exact thing in that conversation:

1. Never push to `main`, force-push a shared branch, or merge your own pull request.
2. Never add a real integration, message sending or paid service outside the backend plan in
   `docs/superpowers/specs/2026-12-12-backend-design.md`, and never change production data or settings without the owner's yes.
3. Never send a real message or start a real call, from the app or from a test.
4. Never put a secret, key, token or real customer data in code, tests, logs, documents or chat. Integration screens show masked,
   simulated values only.
5. Never install untrusted third-party skills or packages, run unknown installation scripts, or sign up for paid tools without approval.
6. Never copy another product's branding, look or proprietary assets.
7. Never report something as working, tested or visually checked unless you saw it. Say what was not verified.

### 0.4 Backend

* Design: `docs/superpowers/specs/2026-12-12-backend-design.md`; build plans: `docs/superpowers/plans/`.
* How to run and test it locally: `docs/backend/README.md`.
* The database is the security boundary: every data rule has a pgTAP test in `supabase/tests/`.

## 1. Branches: everything reaches `main` through a pull request

* `main` is the one proper branch. It changes only by merging a reviewed pull request; **the owner reviews and merges**.
* Start every task from the latest `main`, on a new branch:

  ```bash
  git fetch origin main
  git checkout -b claude/<short-task-name> origin/main      # Codex: codex/...   Claude: claude/...
  ```

* One task = one branch = one pull request. Do not reuse a branch whose pull request is already merged.
* Push only your own branch: `git push -u origin claude/<short-task-name>`.
* Never force-push, rebase or rewrite history on a branch someone else created, and never delete other people's branches.
* Open the pull request **into `main`** and stop.
* There is no `staging` branch or testing environment for now (owner decision). When one is added, this section changes.

## 2. Before you push: get up to date with `main`

```bash
git fetch origin main
git merge origin/main       # a merge commit, not a rebase
```

If there are conflicts, keep **both sides' work** (section 3), run the checks (section 5) and push again.

## 3. Avoiding merge conflicts

These files are edited by almost every task. Add to them; do not reorder, reformat or rename what is there.

| File | How to add to it |
| --- | --- |
| `apps/admin/src/data/types.ts`, `schemas.ts`, `repositories.ts`, `queries.ts` | One block for your feature, with a heading comment. |
| `apps/admin/src/screens.tsx`, `apps/admin/app/**/page.tsx`, `components/shell/nav.ts` | Add your screen, its route file and nav item next to related ones. |
| `apps/admin/src/data/mock/*` | Add new records or a new file for your feature; do not rewrite existing records other screens rely on. |
| `docs/design/*.md` | Add a new section or rows for your feature; do not rewrite other sections. |

* Change only what the task needs: no unrelated refactors, renames, reformatting or clean-ups.
* Keep pull requests small and focused; split large tasks.
* Commit `package-lock.json` only when you add or remove a dependency on purpose.

## 4. Code conventions

* Reuse what exists before writing something new: the components in `src/components/ui` and `src/components/domain`, the helpers in
  `src/lib` (`formatINR`, `useViewport`, `langOf`...), the repository and query-hook pattern.
* One zod schema per form, used by the form and by the repository. Repositories throw `RepositoryError(message, field)`.
* Business rules live in pure functions next to the data (for example the follow-up cycle rules), not inside components.
* Every new screen handles loading, empty and error states, works at 360 px to 1920 px, and meets WCAG 2.2 AA: labels on inputs, clear
  button text or `aria-label`, keyboard use, visible focus, enough contrast. Hindi, Marathi and Gujarati text must render.
* Simulated behaviour is labelled on screen ("Simulated", "Demo data").
* TypeScript strict: no `any` in new code, no `@ts-ignore`. Comments say **why**, not what.

## 5. Checks to run before pushing

```bash
npm ci                 # once
npm run typecheck
npm run lint
npm run build
npm test               # unit tests (Vitest), fast
```

**Testing phase skipped for now (owner decision):** there is no testing environment and the full visual check (`npm run test:visual`,
Playwright screenshots + axe at every width) is not required on each pull request. Run it when a change reshapes layouts or before a
sprint is signed off, and say in the pull request whether it ran. Never push a branch that fails the checks above because of your change,
and never skip, delete or weaken a test to make it pass.

## 6. Commits and pull requests

* Commit message: a short summary line, a blank line, then what changed and why.
* Pull request description, in plain words (the owner does not write code): what changed screen by screen, the checks you ran with their
  real results, and what was not verified.
* If the pull request shows red checks or "This branch has conflicts", fix it on the **same branch** (section 2).

## 7. Plan before coding

1. Restate the request as a short list of requirements. If something is genuinely ambiguous (money, permissions, deleting data, who sees
   what, the sales flow), ask; otherwise choose the safest reasonable option and say so in the pull request.
2. Read the existing code for the same area and reuse it.
3. For a big change (new framework, deleting files, changing the flow), say what you plan and wait for the owner's yes.
4. Build in small steps; show a working result after each one.

## 8. Keep the knowledge current

* After a sprint or a significant change, update `docs/design/DESIGN_PROGRESS.md`, `SCREEN_INVENTORY.md` and, for a design choice,
  `DESIGN_DECISIONS.md`.
* **Stopping part-way:** commit and push to your branch and write in `DESIGN_PROGRESS.md` what is done, what is half done and the exact
  next step.
* When a document and the code disagree, the code is right; fix the document.
