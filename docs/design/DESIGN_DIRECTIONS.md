# Visual directions — Sprint 1

Live canvas (private until shared): https://claude.ai/artifact/KHQVEcvAz2tLe593C6Lred — page **Comparison gallery** switches between directions; pages **A**, **B**, **C** hold each direction's screens. Screenshots: `design-preview/sprint-1/`.

Every direction was built as working screens on the same demo dataset: Business Admin dashboard, Lead management, Live AI qualification (plays a simulated Hindi–English call). Direction A also has a 390 px mobile live-qualification screen.

## D — Simplified redesign (latest, recommended)
Added after the first review asked for a redesign, a different font and a simpler dashboard.
- **Palette:** page #F6F7F9 · surface #FFFFFF · border #E4E7EC · text #101828 · secondary #475467 · muted #667085 · accent evergreen #0E7C66 · AI #175CD3 · success #067647 · warning #B54708 · error #B42318
- **Type:** Plus Jakarta Sans for titles, UI and figures (tabular numerals on), replacing Newsreader + IBM Plex. Noto Sans Devanagari (Hindi, Marathi) and Noto Sans Gujarati fallbacks. Chosen from the brief's shortlist for its open, friendly shapes, clear numerals at 13–30 px, and because one family keeps the system simple.
- **Shape:** 12 px cards, 8 px controls and nav items, borders over shadows.
- **Simplified dashboard:** greeting with one line of what to do today → four figures (new leads, qualified, site visits, bookings with conversion) → Pipeline (seven plain-language stages; selecting one shows its leads inline) beside **Needs your attention** (five items, one action each, can be ticked off) → a single AI-calling summary link. Lead sources, follow-up automation, today's schedule and system activity moved off the home screen to Reports / their own pages.
- **Leads:** five columns (Customer, Looking for, Status, Next step, Score); status as a labelled tint with a glyph; source, owner and history in the preview panel.
- **Live call:** same three-panel structure as A, restyled in D's type and colour.
- **Plain-language stage names** shown to users: New, Contacted, Qualifying, In discussion, Site visit, Negotiation, Booked — mapped one-to-one to the brief's Acquisition → Booking stages. The original names can be restored if the client prefers them.

## A — Architectural Precision
- **Palette:** page #F5F3EE · surface #FFFFFF · rule #DDD8CD · text #1B1C1E · muted #63666B · accent #1F4E8C · AI #3B3F8F · success #2F6B3F · warning #8A5A00 · error #A3352B
- **Type:** Newsreader (display, titles) · IBM Plex Sans (UI) · IBM Plex Mono (figures) · IBM Plex Sans Devanagari (Hindi/Marathi) · Noto Sans Gujarati fallback
- **Navigation:** grouped left sidebar with business switcher; breadcrumb + search + project/date controls in the top bar
- **Signature moves:** briefing sentence instead of a KPI wall; KPI strip as one ruled band; funnel as a stepped section drawing with dimension lines carrying conversion; AI extraction as a numbered specification sheet (italic = provisional, ✓ = confirmed)
- **Strengths:** ownable, real-estate-native; calm for long table sessions; clean light/dark token story
- **Weaknesses:** serif titles need discipline at small sizes; hairline layouts demand precise QA; reads less instantly "AI" in a demo

## B — Intelligence Command Center
- **Palette:** page #0B111C · surface #111A28 · rule #24324A · text #E7ECF3 · muted #8F9BAE · live/AI teal #3CC6B5 · data blue #6EA8FF · success #5BD49A · warning #E8B04B · error #F2797C
- **Type:** Geist + Geist Mono · Noto Sans Devanagari fallback
- **Navigation:** icon rail + persistent live status bar (calls, WhatsApp queue, integrations, retries)
- **Signature moves:** funnel flow bands; "Live now" call list with mini waveforms; centred agent stage with a large speaker-coloured waveform; extraction cards that light up when a value is heard
- **Strengths:** strongest live-call demo; real-time state legible at a glance
- **Weaknesses:** dark tables tire long sessions; drift risk toward glow; light theme would be a rebuild

## C — Modern Enterprise Minimalism
- **Palette:** page #F7F7F8 · surface #FFFFFF · rule #E5E5E8 · text #111214 · muted #62666E · accent evergreen #24564A · AI #4A4F9C
- **Type:** Inter with tabular figures · Noto Sans Devanagari fallback
- **Navigation:** horizontal top navigation, saved views as tabs, compact 38 px rows
- **Signature moves:** inline KPI sentence; ranked stage table with conversion, median time and stuck columns plus split detail pane; working personal task queue; extraction as a form that fills with ticks
- **Strengths:** fastest for routine work; easiest to build and keep consistent
- **Weaknesses:** generic, could be any CRM; little pull for owners; AI moments feel like form filling

## Recommendation
Updated after review: **D** is the recommended base. Earlier recommendation, kept for reference: build on **A**, and reserve B's dark treatment for the live-calling surfaces (A's dark theme derives from B). Carry C's compact row density option and saved-view tabs into A's Lead management.
