# Design progress

## Sprint 1 — Research and visual direction · complete, approved
- [x] Repository inspected — empty on branch `claude/zen-fermi-rqecdm`; nothing to preserve
- [x] Skills and tools discovered (below)
- [x] Brief, research lessons, IA and user journeys documented
- [x] Three directions built as interactive screens: dashboard, leads, live AI qualification
- [x] Mobile live-qualification preview (Direction A)
- [x] Comparison gallery with direction switcher
- [x] Rendered in the real viewer, screenshots saved, one review-and-fix pass
- [x] Recommendation made
- [x] Review round 1: client asked for a redesign, new font and simpler dashboard → Direction D built (dashboard, leads, live call) and rendered
- [x] **Direction D approved by client**, with a hamburger to hide the side panel and a mobile/tablet-first requirement

## Skills and tools record
| Capability | Found | Used |
|---|---|---|
| Design canvas artifact type (with its format, craft and tables references) | Yes | Yes — all concept boards |
| `dataviz` skill | Yes | Yes — chart form, single-hue encoding, hover titles, table alternatives |
| `artifact-emulator` skill (real-viewer rendering + screenshots) | Yes | Yes — visual QA |
| Playwright + Chromium | Yes (pre-installed) | Yes — Sprint 2 `visual-check.mjs` (screenshots, shell behaviour, overflow) |
| axe-core (`@axe-core/playwright`, npm) | Installed in Sprint 2 | Yes — WCAG 2.2 AA automated scan |
| Anthropic Frontend Design skill | **Not installed** in this session | Principles applied manually (bold committed aesthetic, no generic tropes) |
| UI UX Pro Max, Figma, design-review agents | Not installed | — |
| Design System artifact type | Yes | Not yet — Sprint 2 candidate for the token/component reference |
| superpowers process skills (brainstorming etc.) | Yes | Not used; the brief already specified the process |

## Sprint 2 — Design system · complete, awaiting review
- [x] npm workspaces: `packages/design-tokens`, `apps/admin` (Vite 8 + React 19 + TS 5.9 + Tailwind v4)
- [x] Direction D tokens (light + dark) as CSS variables + TS, mapped to Tailwind utilities
- [x] Data contracts, one demo dataset, async repository layer (swap point for real APIs)
- [x] Responsive app shell with hamburger (desktop rail toggle, tablet overlay, mobile drawer + bottom tabs), ⌘K search, theme toggle
- [x] UI primitives + domain components (see COMPONENT_LIBRARY.md); `/design-system` living reference
- [x] Reference screens: Home (Direction D) and Leads (table → cards on mobile, record drawer)
- [x] Typecheck, lint, build pass; Playwright: 32 screenshots, 0 overflow, 5/5 shell checks, 12/12 axe runs clean
- [x] Docs: DESIGN_SYSTEM, COMPONENT_LIBRARY, DESIGN_TOKENS (D), RESPONSIVE / MOTION / ACCESSIBILITY guidelines
- [ ] Client review of the running app ← next step

## Sprint 3 — Platform, auth & projects · complete, awaiting review
- [x] Stack upgraded to production patterns: TanStack Query (server state), react-hook-form + zod (forms and validation shared with the data layer), Recharts (charts), Vitest + Testing Library (unit and component tests)
- [x] Simulated authentication: sign in, two-step verification, recovery codes, forgot and reset password; role guards; Super Admin ↔ business workspace switcher; sign-out
- [x] Super Admin: platform overview, businesses (list, create, detail, suspend/reactivate with reason), users & roles, integrations (all simulated), audit log, platform settings
- [x] Projects: gallery/table, project workspace (units & pricing, overview, website), 4-step create wizard
- [x] QA: 20/20 unit tests; Playwright 17 routes × 7 widths, 0 overflow, 5/5 shell, 6/6 end-to-end flows, 68/68 axe runs clean, 0 console errors
- [x] Live preview published (private link, demo data)
- [ ] Client review ← next step

## Sprint 4 — Customer 360° and live funnel workspace · complete, awaiting review
- [x] Customer 360° (`/leads/:id`): header actions (simulated call and WhatsApp, edit, move stage), stage stepper, activity timeline with filters and notes, lead score explanation, requirements with Heard/Confirmed certainty, tasks, details and owner
- [x] Pipeline (`/pipeline`): drag-and-drop board (dnd-kit) with optimistic moves and rollback, "Move to…" menu on every card, owner/project/search filters, phone stage list
- [x] Add / edit lead sheet (react-hook-form + zod), duplicate-number warning, budget validation, opened from Home, Leads and Pipeline
- [x] Leads: bulk assignment bar, selection on phone cards, "Open full profile" link
- [x] Lead sources (`/sources`): volume, quality and cost per source, simulated "Connect a source" flow
- [x] QA: 32/32 unit tests; Playwright 20 routes × 7 widths, 0 overflow, 5/5 shell, 13/13 end-to-end flows, 80/80 axe runs clean, 0 console errors
- [ ] Client review ← next step

## Sprint 5 — AI calling, automation and unified inbox · complete, awaiting review
- [x] Unified inbox (`/inbox`, `/inbox/:id`): WhatsApp, SMS, email and website chat; three panes on desktop, two on tablet, list then thread on phones; 24-hour WhatsApp window; approved templates; Hindi, Marathi and Gujarati messages with translations; AI-suggested replies; assignment and done
- [x] AI calling (`/ai-calling`): today's numbers, minutes used, live calls, recent calls with AI summaries
- [x] Live call view (`/ai-calling/calls/:id`): real-time transcript replay with translations, captured details going from Heard to Confirmed, Pause, Take over and End (all simulated)
- [x] Agent settings (`/ai-calling/agent`): identity, voice, languages, AI disclosure, greeting, ordered question script, handover rules, calling hours, attempts, Do Not Disturb, recording, live preview
- [x] Automations (`/automations`, `/automations/:id`): list with on/off and stats; studio with trigger, in-place step editing, insert, reorder, remove, plain-language summary and a simulated test run
- [x] QA: 40/40 unit tests; Playwright 28 routes × 7 widths, 0 overflow, 5/5 shell, 20/20 end-to-end flows, 112/112 axe runs clean, 0 console errors
- [ ] Client review ← next step

## Sprint 6 — Stage-by-stage follow-up cycle · complete, awaiting review
Owner decision (12 Dec): Sprint 6 brings in the stage-by-stage cycle from the Sales Admin project; the website studio, public site and site visits move to Sprint 7.
- [x] Rules (`src/data/flow.ts`): three cycle stages over the seven funnel steps — Awareness (New, Contacted), Conversation (Qualifying → Negotiation), Conversion (Booked); each sends Day 1, 3, 7, 15, 21 at 09:00 India time; a reply or booking (the funnel stage) moves the lead on and starts the new stage's Day 1; silence after Awareness or Conversation Day 21 closes the lead 3 days later; Conversion never closes; "Not a fit" closes
- [x] Follow-up cycle screen (`/follow-ups`): the 15-message plan, cycle steps with counts (each stage and its follow-up step, Closed), leads with where they are and what is next, "Check replies and bookings now" (simulated), Reopen
- [x] Customer 360°: cycle badge in the header, "Reopen follow-ups" for a closed lead, cycle changes written to the activity timeline
- [x] Checks: typecheck, lint, build, 47/47 unit tests (7 new for the cycle); spot check of `/follow-ups` at 1440 and 390 and the lead page at 1440: no sideways scroll, axe clean, no console errors. The full visual run was not repeated (testing phase skipped for now, see `AGENTS.md`)
- [ ] Client review ← next step

## Sprint 7 — AI website studio, public property site and site visits · complete, awaiting review
- [x] Website studio (`/projects/:id/website`): pick who the site is for (Family, Premium, Investor), simulated AI draft written only from the project record, edit headline, tagline, sections and languages, preview, publish; opened from the project's Website tab
- [x] Public property website (`/site/:projectId`, no sign-in): banner, homes and prices, 3D building view (turn, tower and floor picker, homes available per floor), amenities, location, AI assistant that answers only from project data and hands the rest to the team, enquiry and visit booking form that creates a lead (source "3D website") and a site visit
- [x] Site visits (`/site-visits`): today, upcoming and past; confirm, no-show, cancel, record the outcome (hot, warm, cold, note, next step); schedule a visit (refused for "Not a fit" leads, a second open visit, or outside 09:00–18:30); next-7-days, show-up rate and visit → booking numbers; booking a visit moves the lead to Site visit
- [x] Decision: the 3D view is a light CSS 3D model inside the admin app, not Next.js + Three.js; adding a second framework needs the owner's yes and belongs to the build phase (see DESIGN_DECISIONS.md)
- [x] Checks: typecheck, lint, build, 54/54 unit tests (7 new); spot check of the three new screens at 1440, 768 and 390: no sideways scroll, axe clean, no console errors; 3 end-to-end flows (generate and publish, assistant + enquiry with visit, record outcome + schedule). Full visual run not repeated
- [ ] Client review ← next step

## Sprint 8 — Analytics, team, system health, business settings · complete, awaiting review
- [x] Reports (`/reports`): last 30 days, 90 days or 12 months; leads, bookings, booking value, ad spend per booking; where leads drop off (each step against the one before); leads over time (chart or table); lead sources by quality and cost with CSV export; team visits, bookings and first-reply time
- [x] Team (`/team`): people with role, status, two-step verification and open leads against the limit; how new leads are shared (take turns, by project, manually) and the limit; invite with duplicate check (simulated, no e-mail)
- [x] System health (`/system-health`): each service (messaging, AI calling, lead sources, websites) with a plain status, message delivery and failures, AI minutes used, recent incidents (all simulated)
- [x] Business settings (`/settings`): business details with GSTIN check, office hours, quiet hours that must cover 21:00 to 09:00, customer languages, notifications; save bar like platform settings
- [x] Team, System health and Settings sit in the business secondary nav; Reports stays in the main eight
- [x] Checks: typecheck, lint, build, 59/59 unit tests (5 new); spot check of the four new screens at 1440, 768 and 390: no sideways scroll, axe clean, no console errors; 3 end-to-end flows (period + CSV export, invite + lead sharing, settings validation + save). Full visual run not repeated
- [ ] Client review ← next step

Phase 0 screen list is now complete; the next step is the client's review of Sprints 2 to 8.

## Backend phase 1, plan 1 — Foundation and leads · complete, awaiting review
Owner decisions (12 Dec): everything in the prototype becomes real; Hono on Cloudflare + Supabase (Mumbai) as in the AI CRM; Supabase cloud now, self-host later; role scopes, full phone numbers, Super Admin "act on behalf" and lead import as in the design.
- [x] `AGENTS.md` rule changed to allow the backend plan; `packages/shared` holds types, schemas and rules for screens and API
- [x] Local Supabase: businesses, profiles, projects (minimal), leads, timeline, tasks, audit; row level security per business and role
- [x] API (`apps/api`, Hono): request ids, JSON logs, secure headers, CORS, body and rate limits, one-call sign-in check that refuses suspended users and businesses
- [x] Leads API: list and filters, read, add with duplicate check across the business, edit, stage moves ("Not a fit" rule in the database), manager assignment, claiming the unassigned pool (race-safe), full number only for the owner and an audited "show number" for managers, notes, tasks, timeline
- [x] Screens can run on the API for sign-in and leads (`VITE_DATA=api`); the demo stays the default
- [x] CI workflow (checks + database job); `docs/backend/README.md`
- [x] Local run, 12 Dec: typecheck, lint, build pass; unit tests 10 shared + 63 admin + 6 API; 32 pgTAP permission checks; 18 API integration tests; browser check of sign-in, lead list per role, note and stage move in API mode
- [ ] Next plans: (2) full sign-in, (3) businesses and Super Admin, (4) projects and team, (5) lead import, (6) paging and "Not connected yet", (7) staging and production

## Admin app moved to Next.js · merged (PR #7)
- [x] Owner decision (12 Dec): Next.js instead of Vite, page by page on the App Router, screens unchanged; then plan 2
- [x] Every screen kept as it was; screenshots of 12 screens at 1440 and 390 match the Vite build pixel for pixel

## Backend phase 1, plan 2 — Sign-in, two-step verification, real-data mode · merged (PR #8)
Owner decision (12 Dec): people stay signed in until they sign out.
- [x] Real sign-in, session that survives reloads and new tabs, refresh, sign-out that ends the session on the server
- [x] Two-step verification with an authenticator app, required for business admins and the Super Admin and enforced by the database; QR setup and 10 recovery codes
- [x] Forgot password, reset link, new password; suspended person or business signed out with a message
- [x] Real-data mode shows no demo record, count or badge; areas without a backend say "not connected yet"
- [x] Lead form uses the real project and team lists; managers can ask for a full number
- [x] `docs/STATUS.md` (what is real now) and `docs/architecture/2026-12-12-architecture-review.md` (decisions for the owner)
- [ ] Owner review; then plan 3 (Super Admin: businesses, people, invites)

### Workspace refresh · 13 December 2026
- Reused the existing type family, icon library and theme tokens. Added a building mark and decorative SVG elevations drawn for FMS.
- Refined sign-in, Home, shared navigation, cards and buttons. The selected pipeline stage has a visible edge and a pressed state. Empty bars now have zero width.
- Added tests for editing a demo email, zero counts and keyboard stage selection. The demo calling shortcut opens the existing simulated calling screen.
- Preview the [sign-in screen](design-preview/workspace/login-1440-light.png), [desktop](design-preview/workspace/home-1440-light.png), [dark theme](design-preview/workspace/home-1440-dark.png) and [phone](design-preview/workspace/home-360-light.png) with simulated data.

## Precision workspace • local implementation, 13 December 2026

The signed-in workspace uses a shared metric layout, compact tables, a scrolling sidebar and light and dark themes. Business admins can compare the four projects with the most leads. Executives start with their own queue. Project figures describe the whole project, while the mock lead list contains a sample. Reports link to the selected source across all dates.

The follow-up view uses the shared schedule. It introduces no additional sends, triggers or providers. The sign-in flow retains its existing validation and verification steps. No schema, API or role changes are required.

The project gallery uses four labelled [Unsplash illustrations](https://unsplash.com/license) for fictional records only. Sources are [Aaranya](https://images.unsplash.com/photo-1460317442991-0ec209397118), [Crest](https://images.unsplash.com/photo-1545324418-cc1a3fa10c00), [Greens](https://images.unsplash.com/photo-1600585154340-be6161a56a0c) and [Skyline](https://images.unsplash.com/photo-1486406146926-c627a92ad1ab).

Regression tests cover the assignment bar and drawer navigation after sorting. Before release, check actual permission profiles and representative data volumes in an authorised environment.

### Local verification

- TypeScript, lint, demo and API-mode builds and 155 unit tests passed. The API-mode login used local placeholder settings with no authenticated tenant.
- The initial browser sweep covered 28 routes, 212 screenshots, five shell checks and 20 workflows. No horizontal overflow or console errors were recorded. Eight of 112 axe checks flagged the same pipeline label on Home and Design system. After using the visible stage and count for the accessible name, all 24 checks in a focused rerun passed, including all eight affected cases.
- A separate check confirmed that the six personal and team queues opened matching records. Project and source links, sorted drawer navigation and all three follow-up phases worked in the demo.
- The API-mode sign-in form fit 11 tested sizes. At 1920 × 884 the top and bottom margins were both 276 px. At 1280 × 590 required-field errors stayed in view. Pages can still scroll when content exceeds the available height.

## Navy + electric-blue re-skin and motion pass · open PR, 15 December 2026

* Tokens re-skinned (D58); Home rebuilt around the reference sections: welcome banner, four KPIs (Total properties, New leads, Site visits, Bookings), Sales performance (bookings per period from Reports), Lead conversion (the pipeline), Needs your attention, Recent activities (latest leads), AI calling, Featured properties, then team queue and project performance. All from existing queries; no new data.
* Motion system in `src/styles/index.css` (`fms-enter`, `fms-stagger`, `fms-page`, `fms-lift`, `fms-zoom`, `fms-skeleton`, `fms-bell`, `fms-glass`) and `components/ui/count-up.tsx` (D59).
* "Active leads" from the reference is shown as **New leads**: there is no active-lead count in the data yet.
* Second pass (same PR): warm light theme and navy/royal-blue/cyan dark theme (D60), grouped sidebar (D61), KPI share bars (units sold, qualified share), sales chart highlights the latest period with a dashed average line, theme cross-fade via view transitions.

## Charts, diagrams and icons pass · open PR, 16 December 2026

* Chart parts (D62) and icon rules (D63). Home: units-sold ring, leads and bookings sparklines, attention ring, Property status donut. Pipeline: stage funnel above the board. Leads: status and stage bars. Site visits: week-ahead calendar strip, show-up and visit-to-booking rings, visits by status. Reports: lead-source donut, team comparison bars. Performance: follow-up rings and comparison bars per person. Lead sources: source donut. AI calling, project detail, website studio, system health and admin pages: icons, tones and rings on their existing cards.
* No new data, routes or calculations. Employees, Branches, Attendance, Meetings, Tasks and Transactions modules do not exist in this CRM, so nothing was drawn for them.

## Illustrated pictogram icons · open PR, 16 December 2026

* 29 custom SVG pictograms (D64) replace the Lucide feature icons in the sidebar, mobile tabs, command palette, top bar bell, metric cards (now 28 px), empty states (40 px), card headers, buttons and menus that carry a feature meaning. Utility glyphs and status-pill icons stay as simple line glyphs.
* No functionality, routes, layouts or data changed. Drawn from the written brief: the MakeMyTrip reference screenshot was not uploaded to the project.

## Platform row and Hot leads · open PR, 16 December 2026

* Platform row and Hot leads carousel at the top of Home (D65). No new data: hot leads are picked by the existing lead score.

## Navy and champagne-gold redesign · open PR, 16 December 2026

* New palette in `packages/design-tokens/tokens.css` (D66), both themes: every page, chart, badge, input and table follows it. Section titles get a short gold rule; the welcome banner, login artwork and pictogram accents move to navy and gold; chart series use a third distinct colour.
* No functionality, data, routes, permissions or calculations changed.

## Metallic gold pictograms · open PR, 16 December 2026

* All 29 pictograms restyled as champagne-gold 3D icons (D67): gold gradients, bronze outline, soft shadow, readable on light and dark. Every place that used a pictogram follows.
* No functionality, routes, layouts or data changed. Drawn from the written brief: the reference image was not uploaded to the project.

## Home order · open PR, 16 December 2026

* Welcome banner moved above Hot leads and the Platform row removed (D68). No data, routes or features changed.

## Ocean-blue and teal dashboard · open PR, 22 December 2026

* New palette in both themes (D71), a navy sidebar, a quiet animated page backdrop, Lucide outline icons (D72), and button, card and menu micro-interactions.
* Home: property-photo banner with a light sweep and pointer parallax (no figures or decorative line on it, at the owner's request, 23 Dec), minimal metric cards (D73), a line chart with axes for lead conversion, an icon timeline for recent activities, new section order (D74) and crisp trend lines (D75).
* Home, Sales performance: the average is named in a legend under the chart (with its value) instead of on the plot, at most six evenly spaced dates, a baseline, and a short note in place of an empty plot when a period has leads but no bookings.
* No change to data, calculations, routes, sign-in or the API. Public landing pages and project cover photos are untouched.

## Feature test before the client demo · open PR, 23 December 2026

* Notification bell: the unread number is readable, and each notification has room for its text.
* Real data only: the lead side panel has no simulated Call and WhatsApp buttons, Settings has no notification switches (nothing sends them yet), and Automations describes the follow-up cycle as it runs.

## Changing pictures in the Home banner · 23 December 2026

* The welcome banner shows one of 12 property renders, picked at random on each load and never the same one twice in a row (the last one is remembered in the browser as `fms-hero-photo`). It fades in; a picture that fails to load falls back to the first.
* Pictures: `apps/admin/src/assets/hero`, listed in `src/views/home/heroPhotos.ts`. Layout, text, buttons and data are unchanged.
* Sources: `ocean-villa` was generated with Gamma. The rest are from Pexels (free licence, no credit required), cropped, by photo number: glass-house 13203190, garden-pool 34378029, poolside-villa 34378030, contemporary-duplex 28681441, classic-mansion 14603131, palm-mansion 16573669, lakeside-mansion 31875838, garden-bungalow 36871546, garden-estate 38279917, courtyard-apartments 38289824, residential-complex 38565906 (`https://www.pexels.com/photo/<number>/`).

## Long links in messages · open PR, 23 December 2026

* A long link or word wraps inside its box on every screen (set once, on the page body). Before, the calendar link in a WhatsApp message ran over the Tasks card and made the page scroll sideways on a phone.
* Messages in a lead's activity keep their line breaks.
* Inbox: conversations and messages fit the width of a phone.
* Home: the last month on the Sales performance chart is no longer cut, and a task due today says "Today" instead of a raw date.

## Booking page and e-mail design · open PR, 23 December 2026

* New customer page `/visit/<code>`, outside the signed-in app: photo, project, the week's days, times and one button. Plain white and the brand's navy, so that it suits every project. States: loading, lost connection, unknown link, old link (the usual form), no free time, time just taken, visit already booked, booked.
* Customer e-mails: company name, project photo, message, button and the "Demo project, not for sale" line. The words are unchanged.
* Next: the photo on the first WhatsApp and the project cards, once Meta has approved the templates (`docs/designs/first_contact.md`).

## Resale properties and the visit clash warning · open PR, 29 December 2026

* New: the "What are you adding?" choice, the four-step resale form, the resale property page with Edit, Put on hold and Mark as sold. Changed: Projects (type filter, Sold, resale cards and rows), Home's featured properties, project pickers (resale in its own group), Schedule visit (clash warning).
* Looked at in the demo at 360, 390, 1440 and 1920 px, light and dark, with automated accessibility checks.

## Flats and bookings · open PR, 29 December 2026

* New: the "Flats & bookings" tab, now the first tab of a builder project: every flat by tower and floor, one flat with its hold, booking, payments and documents (a card beside the map, a side sheet on phones), the list of bookings, and the flat list upload. Changed: the empty hint of Booking value in Reports.
* Looked at in the demo at 360, 390, 768 and 1440 px, light and dark, and with real sign-ins (admin and salesperson) on the local database.

## Home scrolling lists · open PR, 29 December 2026

* Changed: Needs your attention scrolls inside a short card; Featured properties shows every project in a sideways row (D80).
* Looked at in the demo with 20 tasks and six projects at 390, 1024 and 1440 px in light, and 1440 px in dark.

## Project photos and videos · 29 December 2026

* New: the "Photos & videos" tab on a builder project and the same card on a resale property: add several files at once, open, play, remove.
* The first step of both New project forms has an optional Photos & videos field; the files are sent once the project is created.
* Looked at with real sign-ins (admin and salesperson) on the local database at 360, 1366 and 1440 px, in light. Not looked at: dark.

## Client onboarding · 30 December 2026

* New public page `/client-onboarding`: nine steps with what is left in each, "I don't have this yet", repeatable people, projects and flat types, file uploads, and answers that save by themselves.
* New Super Admin page "Client onboarding": every client's form with its progress, all answers or only the missing ones, a reminder text, and "Approve and create workspace".
* Looked at with a real sign-in on the local database: the form at 1280 px in light and 360 px in dark, the Super Admin page at 1280 and 360 px in light. No sideways scrolling on any step.

## Google Drive link next to uploads · 30 December 2026

* Both New project forms and the Photos & videos section also take a Google Drive link. Uploading stays.

## Leads: search by date and one scrolling list · open PR, 31 December 2026

* Changed: Leads has a date dropdown (sort, or show only the leads added on certain dates), an Added column, and a Scroll down button instead of page arrows (D85). Other tables keep their pages.
* Looked at in the demo with 45 made-up leads at 390, 800 and 1440 px in dark, and the scrolling list at 1440 px in light.
