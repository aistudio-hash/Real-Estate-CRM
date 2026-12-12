# Visual QA report — Sprint 1

## How the boards were checked
Each board was rendered in the actual canvas viewer in a headless browser (1200 × 800 viewport; the 390 px mobile board rendered at its own size) and the screenshot inspected. Screenshots: `design-preview/sprint-1/`.

**Limitations, stated plainly**
- Only the viewer's initial state was captured. Clicking inside boards (playing the call, selecting stages, opening drawers) was not automated, because boards run inside a nested frame the checker cannot reach. Interaction logic was checked by reading the code, not by automated clicks.
- Widths checked: 1200 (desktop boards) and 390 (mobile board). The 1920 / 1440 / 1280 / 1024 / 768 / 360 matrix is Sprint 8 work.
- No automated accessibility scan (axe or similar) was run. Contrast pairs were chosen against 4.5:1 but not instrument-measured.
- Fonts loaded from Google Fonts did render in the checker.

## Review pass 1 — issues found and fixed
| Board | Issue | Fix |
|---|---|---|
| All | Boards in sub-folders would not load the runtime script reliably | Flattened file paths (A-Dashboard, A-Leads…) |
| A Dashboard | "New lead" button wrapped onto a second header row at 1200 px | Shorter date button label, smaller search basis — fits on one row |
| A/B/C Leads | Search input showed the browser's white field background (very visible on B's dark surface) | Transparent input background |
| B Leads | "Clear" link on the light bulk-action bar was low contrast | Darker link colour |
| B Live call | Extraction card labels wrapped beside their status | Status moved under the value |
| A Live call | "Next utterance" could double-advance while autoplay was ending | Separated manual and automatic advancing |

## Remaining known issues (to address in later sprints)
- At 1200 px, B Leads pushes the preview drawer below the table (fits at 1440). Needs a drawer-overlay mode below ~1280.
- Filter toolbars wrap to two rows at 1200 px on Leads (A, C) and on C's live call header.
- Placeholder render logs one SVG path warning while A Dashboard's and B's nav icons stream in (transient, harmless; remove by moving icons to a component in Sprint 2).
- Funnel bars in A use a square-root height scale so Booking stays visible; the subtitle should say so explicitly.

## Creative director / UX architect / Visual QA notes
- **Creative director:** A is the only direction with a point of view specific to property. B's waveform stage is the most memorable single moment — keep it for the live-call dark theme.
- **UX architect:** All three dashboards answer the four questions (sources, attention, AI effectiveness, progression). A and C put "needs attention" within one glance; B buries it below Live now.
- **Visual QA:** No clipping or overlapping found at 1200 px in the captured states; alignment consistent within each direction.

## Concept scorecard (/100, concept screens only — not a final rating)
| Criterion (max) | A | B | C |
|---|---|---|---|
| Visual identity (15) | 14 | 13 | 9 |
| Information hierarchy (15) | 14 | 13 | 13 |
| Typography & spacing (10) | 9 | 8 | 9 |
| Task efficiency (15) | 13 | 12 | 14 |
| Component consistency (10) | 9 | 9 | 9 |
| Interaction quality (10) | 8 | 9 | 8 |
| Responsive (10) | 7 | 6 | 7 |
| Accessibility (10) | 8 | 7 | 9 |
| Performance (5) | 5 | 4 | 5 |
| **Total** | **87** | **81** | **83** |
None reaches the 90 target yet; responsive verification and accessibility testing are the main gaps.

## Review round 2 — Direction D
Rendered all three D boards and the updated gallery in the real viewer (1200 px). No clipping or overlap in the captured states; all page errors absent except the same transient icon-placeholder warning on the dashboard. Contrast pairs chosen for 4.5:1 (status tints: green, blue, red text on their pale tints; badge text darkened to #0A5C4C). Not yet checked: other widths, automated accessibility scan, in-board interactions (verified by reading code). Concept score D: 89 (identity 12, hierarchy 15, type 9, task efficiency 15, consistency 9, interaction 8, responsive 7, accessibility 9, performance 5).

## Sprint 2 — Design system in code (Direction D)
**Tool:** `npm run test:visual` (Playwright + Chromium + axe-core) on the production build (`vite preview`). Results: `docs/design/design-preview/sprint-2/report.json`.

| Check | Result |
|---|---|
| Screenshots | 32: Home and Leads at 1920, 1440, 1280, 1024, 768, 390 and 360 in light and dark; Design system at 1440 and 390; plus shell states (`shell-1440-rail`, `shell-{1024,768,390,360}-drawer`) |
| Horizontal overflow | 0 at every width and theme |
| Hamburger / shell | 5/5. Desktop: full → rail → full, and the rail persists across reload. Tablet (1024, 768): in-flow rail; the drawer opens, takes focus, closes on Escape and on navigation. Mobile (390, 360): no in-flow sidebar; tab bar visible; same drawer behaviour |
| axe (WCAG 2.0/2.1/2.2 A + AA) | 12 runs (3 routes × 2 themes × 1440/390), 0 violations |
| Console errors | 0 |
| Typecheck · lint · build | Pass · pass · pass (main chunk 465 kB / 148 kB gzip; Leads and Design system split out) |

**Found and fixed in this round (first run failed):**
1. Leads overflowed by 76–106 px at 390/360. The filter row grew past the viewport; it now scrolls inside its own container.
2. Filter "tabs" pointed `aria-controls` at panels that don't exist. Replaced with a segmented radio group.
3. Muted text on selected backgrounds (pipeline %, sidebar count) was below 4.5:1. Switched to secondary or accent-subtle text.
4. The account button's accessible name didn't include its visible initials. Fixed.
5. Destructive button text failed contrast in dark mode (white on light red). It now uses the surface colour.
6. A disabled-checkbox caption used the disabled colour. Switched to muted.
7. Test bug: the init script cleared the stored sidebar preference on reload. Fixed so persistence is genuinely tested.

**Reviewed by eye:** Home at 1440 light, 768 dark and 390 light; Leads at 390 dark; tablet drawer; desktop rail; Design system at 1440; the Hindi, Marathi and Gujarati samples (Noto fonts confirmed loaded).
Polish applied after review:
- On tablet and phone, attention now comes before the pipeline.
- The AI-calling button goes full width on phones.
- The sidebar background now extends the full page height.
- The type-scale labels now match the tokens.

**Known limitations:**
- Full-page captures show fixed elements (the mobile tab bar) mid-page. This is a capture artifact; in the browser they stay pinned.
- No screen-reader or zoom testing yet.
- axe checks only part of WCAG.

**Score (Sprint 2 app, same rubric):** identity 12, hierarchy 15, type 9, task efficiency 15, consistency 10, interaction 9, responsive 9, accessibility 9, performance 5 = **93**.


## Sprint 3 — Platform, auth & projects
**Tools:** `npm run test` (Vitest) and `npm run test:visual` (Playwright + axe on the production build). Results: `docs/design/design-preview/sprint-3/report.json`.

| Check | Result |
|---|---|
| Unit and component tests | 20/20: zod schemas, Indian formatting, repository rules (MFA, single-use recovery codes, suspension blocks sign-in, duplicate names), and the sign-in form through MFA |
| Overflow | 0 across 17 routes × 7 widths |
| Screenshots | 108 + shell and flow captures |
| Shell / hamburger | 5/5 |
| End-to-end flows | 6/6: Super Admin MFA sign-in and sign-out; redirect to login and back; business admin blocked from Super Admin pages; workspace switcher; project wizard step validation and create; suspend needs a reason |
| axe (WCAG 2.0/2.1/2.2 A + AA) | 68/68 runs clean (17 routes × light/dark × 1440/390) |
| Console errors | 0 |
| Live preview | Checked once in the real viewer: loads, signs in to the verification step, no errors |

**Found and fixed in this round:**
1. Relative asset URLs broke every deep link (`/login/verify` loaded scripts from `/login/assets/`, giving blank pages and 888 console errors). Relative URLs are now used only for the hash-routed preview build.
2. On phones the unit-type table scrolled but couldn't be focused by keyboard (axe `scrollable-region-focusable`). It's now a focusable, labelled region; the chart's table view got the same fix.
3. The brand accent green failed the chroma check as a chart colour. Dedicated validated chart tokens were added.
4. Activity feed lowercased action names ("signed in (mfa)"). Now shown as written.
5. Test fixes: an ambiguous password-field selector, and waits for lazy-loaded pages.

**Reviewed by eye:** login at 1440 and 390; platform overview at 1440; projects at 1440 dark; the project wizard review step at 390; business detail at 390 dark.

**Not yet done:** screen-reader and zoom passes; real authentication (out of scope by brief).

## Sprint 4 — Customer 360° and live funnel workspace
**Tools:** `npm run test` (Vitest) and `npm run test:visual` (Playwright + axe on the production build). Results: `docs/design/design-preview/sprint-4/report.json`.

| Check | Result |
|---|---|
| Unit tests | 32/32: lead schema (budget order, Indian mobile with spaces or hyphens), duplicate detection, stage-move rule, bulk assignment, notes, tasks, edits confirming AI-heard values, IST time formatting |
| Overflow | 0 across 20 routes × 7 widths |
| Screenshots | 140 + flow captures |
| Shell / hamburger | 5/5 |
| End-to-end flows | 13/13; new: drag a card to the next column; a "Not a fit" lead dragged forward is moved back with a reason; phone move via menu; add lead (validation → duplicate warning → create); add a note; bulk assign; connect-a-source shows only a placeholder |
| axe (WCAG 2.0/2.1/2.2 A + AA) | 80/80 runs clean (20 routes × light/dark × 1440/390) |
| Console errors | 0 |

**Found and fixed in this round:**
1. The pipeline board stretched the page by up to 1,250 px: screen-reader-only text inside the cards is absolutely positioned and escaped the board's scroll clipping. The board is now a positioned container.
2. Dropping a card near the board's right edge auto-scrolled it and landed the lead in "Booked". Drops now follow the pointer, and the auto-scroll edge is narrower.
3. Success toasts never appeared for menu moves: the card unmounts when it changes column, which skips per-call callbacks. Feedback now runs at the mutation level.
4. Phone numbers typed with a space ("98765 43210") were rejected. The schema now accepts spaces and hyphens.
5. axe: draggable cards wrapped links and buttons (`nested-interactive`), card name links were under 24 px (`target-size`), a column total had low contrast, the Move stage button's label didn't contain its visible text, and phone selection checkboxes were 18 px. All fixed: grip handle for keyboard drag, 24 px targets, stronger text colour, visible-label naming.
6. Customer 360° overflowed at 360 px because the single grid column grew to its widest item. It's now `minmax(0, 1fr)`.
7. Data table selection notified the parent from inside a state updater, which React warns about. It now notifies after commit.

**Reviewed by eye:** Customer 360° at 1440 and 390; pipeline at 1440, 768 and 390 (after a menu move); lead sources at 1440; the duplicate warning at 390.

**Not yet done:** screen-reader and zoom passes; a keyboard drag test in the automated flows (the Move menu is the tested keyboard path).

## Sprint 5 — AI calling, automation and unified inbox
**Tools:** `npm run test` (Vitest) and `npm run test:visual` (Playwright + axe on the production build). Results: `docs/design/design-preview/sprint-5/report.json`.

| Check | Result |
|---|---|
| Unit tests | 40/40; new: replies inside and outside the WhatsApp window, unapproved templates refused, inbox filters, agent rules (AI disclosure, calling hours, default language), automation rules, switching on with an unapproved template refused, language tagging |
| Overflow | 0 across 28 routes × 7 widths |
| Screenshots | 212 + flow captures |
| Shell / hamburger | 5/5 |
| End-to-end flows | 20/20; new: suggested reply sent and marked simulated; closed window allows only approved templates; phone list → thread → back; live call advances, pauses and is taken over; agent settings refuse a missing AI disclosure, then save; studio refuses two AI calls in a row, saves and test-runs; unapproved template blocks switching on |
| axe (WCAG 2.0/2.1/2.2 A + AA) | 112/112 runs clean (28 routes × light/dark × 1440/390) |
| Console errors | 0 |

**Found and fixed in this round:**
1. The scrolling message log couldn't be reached by keyboard (axe `scrollable-region-focusable`). It's now a focusable log region.
2. Timestamps and read-message previews were too faint on the selected conversation's background. They now use the stronger secondary text colour.
3. In the three-pane layout the conversation header crushed the name ("Rohan …") and wrapped the reply-window text word by word. The controls now sit on their own row.
4. On phones the reply box sat under the bottom tab bar until you scrolled to the end. It now sticks just above the bar.
5. Disabled ghost buttons (for example "move up" on the first step) had a grey fill that looked selected. They're now transparent.
6. Test fix: a "Message" label selector also matched the "Messages" log.

**Reviewed by eye:** inbox thread at 1440 (before and after the header fix) and 390; live call at 1440; AI calling at 768; automation studio after a test run at 1440; agent settings at 390.

**Not yet done:** screen-reader and zoom passes; real messaging, calling, speech and translation (out of scope by brief — all simulated).
