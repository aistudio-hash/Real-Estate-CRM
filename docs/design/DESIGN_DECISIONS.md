# Design decisions log

| # | Decision | Rationale | Status |
|---|---|---|---|
| D1 | Sprint 1 concepts built on a live design canvas, not yet in the React/Vite app | Fast side-by-side comparison of three genuinely different directions before committing code; the repository was empty | Done |
| D2 | One shared demo dataset (Sahyadri Developers; Aaranya Residences, Seawoods Crest, Ulwe Greens, Panvel Skyline; 12 named leads; executives Kavya, Siddharth, Neha; AI agent Saanvi) | Screens must tell one consistent story; becomes the mock repository contract in Sprint 2 | Done |
| D3 | Funnel stage, qualification, automation and communication are separate status dimensions | Brief requires telling apart *why* a lead is stuck | Proposed |
| D4 | Extracted values carry provisional vs confirmed state | Spoken budgets/timelines are often hedged; trust requires showing certainty | Proposed |
| D5 | Single-hue sequential encoding for funnel and source charts; no multi-hue categorical palettes yet | Stages are ordered magnitude, not categories; avoids rainbow funnels | Proposed |
| D6 | Status never by colour alone — glyph (■ ◧ □ ✕ ✓ ◌) plus text | WCAG 1.4.1 | Proposed |
| D7 | Recommend Direction A, with B's dark surfaces for live calling | See DESIGN_DIRECTIONS.md | Superseded by D11 |
| D8 | Typeface changed to Plus Jakarta Sans (single family) | Client asked for a different font; one family simplifies the system | **Approved** |
| D9 | Home dashboard limited to four figures, pipeline and five attention items | Client asked for a simpler dashboard; secondary analytics move to Reports | **Approved** (client: "go with D") |
| D10 | Plain-language stage labels mapped 1:1 to brief stages | Easier for sales executives; reversible | Proposed |
| D11 | **Direction D approved** as the product direction | Client approval, Sprint 1 review round 2 | Approved |
| D12 | Hamburger in the top bar controls the sidebar: desktop toggles full ↔ rail (persisted), tablet opens an overlay drawer over a rail, mobile opens a drawer | Client asked for a hamburger to hide the side panel; keeps one control across all sizes | Built, verified |
| D13 | Mobile gets a bottom tab bar (Home, Leads, Inbox, AI calling, More) in addition to the drawer | Thumb reach on phones; the four daily destinations shouldn't need two taps | Built |
| D14 | Tables become card lists below 768 px; tasks move above the overview below 1024 px | No horizontal scrolling on phones; what needs the user comes first | Built |
| D15 | Components hand-built in the shadcn pattern (Radix + cva) instead of via the shadcn CLI | CLI registry unreachable from the build environment; outcome is the same owned code | Done |
| D16 | Code app is now the design source of truth; canvas boards are frozen as Sprint 1 history | Avoids two diverging sources | Done |
| D17 | Lead filters use a segmented radio group, not tabs | Tabs without panels are invalid ARIA (found by axe) | Done |
