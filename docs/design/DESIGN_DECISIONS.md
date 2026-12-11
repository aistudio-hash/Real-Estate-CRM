# Design decisions log

| # | Decision | Rationale | Status |
|---|---|---|---|
| D1 | Sprint 1 concepts built on a live design canvas, not yet in the React/Vite app | Fast side-by-side comparison of three genuinely different directions before committing code; the repository was empty | Done |
| D2 | One shared demo dataset (Sahyadri Developers; Aaranya Residences, Seawoods Crest, Ulwe Greens, Panvel Skyline; 12 named leads; executives Kavya, Siddharth, Neha; AI agent Saanvi) | Screens must tell one consistent story; becomes the mock repository contract in Sprint 2 | Done |
| D3 | Funnel stage, qualification, automation and communication are separate status dimensions | Brief requires telling apart *why* a lead is stuck | Proposed |
| D4 | Extracted values carry provisional vs confirmed state | Spoken budgets/timelines are often hedged; trust requires showing certainty | Proposed |
| D5 | Single-hue sequential encoding for funnel and source charts; no multi-hue categorical palettes yet | Stages are ordered magnitude, not categories; avoids rainbow funnels | Proposed |
| D6 | Status never by colour alone — glyph (■ ◧ □ ✕ ✓ ◌) plus text | WCAG 1.4.1 | Proposed |
| D7 | Recommend Direction A, with B's dark surfaces for live calling | See DESIGN_DIRECTIONS.md | Superseded by D9 |
| D8 | Typeface changed to Plus Jakarta Sans (single family) | Client asked for a different font; one family simplifies the system | Proposed |
| D9 | Home dashboard limited to four figures, pipeline and five attention items | Client asked for a simpler dashboard; secondary analytics move to Reports | **Awaiting approval** |
| D10 | Plain-language stage labels mapped 1:1 to brief stages | Easier for sales executives; reversible | Proposed |
