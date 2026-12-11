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
